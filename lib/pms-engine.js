'use strict';

/**
 * Industrial Power Management System (PMS) Core Engine
 * - 3-Phase Distribution Telemetry (Utility Grid TR-01, Backup GEN-01, MDB1/MDB2/MDB3, Cap Bank)
 * - Open-Transition ATS & Backup Generator State Machine with Hardware Interlock Simulation
 * - 3-Stage Priority Load Shedding with Hysteresis & Auto-Restore
 * - 6-Step Automatic Power Factor (Capacitor Bank) Controller
 * - Deduplicated Alarm Engine & CSV Report Generator
 */

const SQRT3 = Math.sqrt(3);

function round(value, digits = 2) {
  const factor = Math.pow(10, digits);
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function jitter(amplitude) {
  return (Math.random() * 2 - 1) * amplitude;
}

function createInitialConfig(env = process.env) {
  return {
    sourceMode: (env.PMS_SOURCE_MODE || 'SIMULATION').toUpperCase(), // SIMULATION | MODBUS_TCP | MQTT_LIVE
    controlMode: 'AUTO', // AUTO | MANUAL
    demandLimitKw: Number(env.PMS_DEMAND_LIMIT_KW) || 1200,
    genCapacityKw: Number(env.PMS_GEN_CAPACITY_KW) || 1100,
    pfTarget: Number(env.PMS_PF_TARGET) || 0.92,
    loadSheddingEnabled: String(env.PMS_LOAD_SHEDDING_ENABLED ?? 'true') !== 'false',
    autoPfEnabled: true,
    modbusHost: env.MODBUS_HOST || '127.0.0.1',
    modbusPort: Number(env.MODBUS_PORT) || 1502,
    modbusUnitId: Number(env.MODBUS_UNIT_ID) || 1,
    mqttEnabled: String(env.MQTT_ENABLED || 'false') === 'true',
    alertWebhookUrl: env.ALERT_WEBHOOK_URL || ''
  };
}

class PmsEngine {
  constructor(env = process.env, options = {}) {
    this.deterministic = Boolean(options.deterministic);
    this.config = createInitialConfig(env);
    this.reset();
  }

  _noise(amplitude) {
    return this.deterministic ? 0 : jitter(amplitude);
  }

  reset() {
    const now = new Date().toISOString();
    this.tickCount = 0;
    this.scenario = 'normal';
    this.alarmSeq = 1;
    this.activeAlarms = new Map();
    this.eventHistory = [];
    this.telemetryHistory = [];

    this._overloadTicks = 0;
    this._restoreTicks = 0;
    this._gridFailTicks = 0;
    this._gridReturnTicks = 0;
    this._genPhaseTicks = 0;
    this._pfAdjustTicks = 0;

    this.grid = {
      available: true,
      breaker: 'CLOSED', // CLOSED | OPEN | TRIPPED
      vL1: 400.2,
      vL2: 399.8,
      vL3: 400.5,
      freq: 50.0,
      kw: 0,
      kvar: 0,
      kva: 0,
      pf: 0.95,
      transformerTempC: 54.0,
      ratedKva: 2000,
      kwh: 124850.0
    };

    this.generator = {
      id: 'GEN-01',
      ratedKva: 1500,
      ratedKw: this.config.genCapacityKw,
      state: 'STANDBY', // STANDBY | CRANKING | WARMUP | RUNNING | COOLDOWN | FAULT
      breaker: 'OPEN', // OPEN | CLOSED | TRIPPED
      rpm: 0,
      vLL: 0,
      freq: 0,
      kw: 0,
      kvar: 0,
      kva: 0,
      pf: 1.0,
      fuelPct: 86.5,
      coolantTempC: 32.0,
      oilPressureBar: 0,
      runtimeHours: 412.4,
      kwh: 18420.0
    };

    this.ats = {
      state: 'GRID_NORMAL', // GRID_NORMAL | GRID_FAIL_DELAY | GEN_STARTING | GEN_ONLINE | GRID_RETURN_STABILIZING | GEN_COOLDOWN
      activeSource: 'GRID', // GRID | GEN | NONE
      interlockOk: true,
      lastTransferAt: null,
      transferCount: 0
    };

    this.capBank = {
      totalSteps: 6,
      stepKvar: 50,
      activeSteps: 3,
      compensatedKvar: 150
    };

    this.loadShedding = {
      stage: 0, // 0..3
      shedPanels: [],
      lastActionAt: null,
      activeLimitKw: this.config.demandLimitKw
    };

    this.panels = [
      {
        id: 'MDB1',
        name: 'MDB1 - Mill & Pellet Line 1',
        priority: 1,
        shedStage: 3,
        ratedKw: 700,
        baseKw: 430,
        basePf: 0.84,
        breaker: 'CLOSED', // CLOSED | OPEN | SHED | TRIPPED
        kw: 430,
        kvar: 277,
        kva: 511,
        pf: 0.84,
        vL1: 400.0,
        vL2: 399.8,
        vL3: 400.2,
        iL1: 738,
        iL2: 739,
        iL3: 737,
        thd: 3.1,
        kwh: 62400.0
      },
      {
        id: 'MDB2',
        name: 'MDB2 - Conveyors & Packaging',
        priority: 2,
        shedStage: 2,
        ratedKw: 550,
        baseKw: 305,
        basePf: 0.86,
        breaker: 'CLOSED',
        kw: 305,
        kvar: 181,
        kva: 355,
        pf: 0.86,
        vL1: 399.6,
        vL2: 399.9,
        vL3: 400.1,
        iL1: 512,
        iL2: 511,
        iL3: 513,
        thd: 2.8,
        kwh: 41200.0
      },
      {
        id: 'MDB3',
        name: 'MDB3 - Auxiliary, HVAC & Lighting',
        priority: 3,
        shedStage: 1,
        ratedKw: 350,
        baseKw: 185,
        basePf: 0.88,
        breaker: 'CLOSED',
        kw: 185,
        kvar: 100,
        kva: 210,
        pf: 0.88,
        vL1: 400.1,
        vL2: 400.0,
        vL3: 399.7,
        iL1: 303,
        iL2: 304,
        iL3: 302,
        thd: 2.4,
        kwh: 21250.0
      }
    ];

    this.lastUpdated = now;
    this.lastExternalUpdate = null;
    this._recordEvent('INFO', 'SYSTEM', 'PMS_RESET', 'PMS engine initialized in normal grid mode');
    this._recalculateTotals();
    return this.getSnapshot();
  }

  setScenario(scenario) {
    const allowed = ['normal', 'peak_overload', 'grid_failure', 'low_pf', 'voltage_sag'];
    if (!allowed.includes(scenario)) {
      return { ok: false, error: `Unsupported scenario '${scenario}'. Allowed: ${allowed.join(', ')}` };
    }
    this.scenario = scenario;
    this._recordEvent('INFO', 'SIMULATOR', 'SCENARIO_CHANGED', `Active simulation scenario switched to '${scenario}'`);
    return { ok: true, scenario: this.scenario };
  }

  updateConfig(patch = {}) {
    const updated = {};
    if (patch.sourceMode !== undefined) {
      const m = String(patch.sourceMode).toUpperCase();
      if (['SIMULATION', 'MODBUS_TCP', 'MQTT_LIVE'].includes(m)) {
        this.config.sourceMode = m;
        updated.sourceMode = m;
      }
    }
    if (patch.controlMode !== undefined) {
      const cm = String(patch.controlMode).toUpperCase();
      if (['AUTO', 'MANUAL'].includes(cm)) {
        this.config.controlMode = cm;
        updated.controlMode = cm;
      }
    }
    if (patch.demandLimitKw !== undefined && Number.isFinite(Number(patch.demandLimitKw))) {
      this.config.demandLimitKw = clamp(Number(patch.demandLimitKw), 300, 2000);
      updated.demandLimitKw = this.config.demandLimitKw;
    }
    if (patch.genCapacityKw !== undefined && Number.isFinite(Number(patch.genCapacityKw))) {
      this.config.genCapacityKw = clamp(Number(patch.genCapacityKw), 300, 1500);
      this.generator.ratedKw = this.config.genCapacityKw;
      updated.genCapacityKw = this.config.genCapacityKw;
    }
    if (patch.pfTarget !== undefined && Number.isFinite(Number(patch.pfTarget))) {
      this.config.pfTarget = round(clamp(Number(patch.pfTarget), 0.8, 0.99), 2);
      updated.pfTarget = this.config.pfTarget;
    }
    if (patch.loadSheddingEnabled !== undefined) {
      this.config.loadSheddingEnabled = Boolean(patch.loadSheddingEnabled);
      updated.loadSheddingEnabled = this.config.loadSheddingEnabled;
    }
    if (patch.autoPfEnabled !== undefined) {
      this.config.autoPfEnabled = Boolean(patch.autoPfEnabled);
      updated.autoPfEnabled = this.config.autoPfEnabled;
    }
    if (patch.modbusHost !== undefined) {
      this.config.modbusHost = String(patch.modbusHost).trim();
      updated.modbusHost = this.config.modbusHost;
    }
    if (patch.modbusPort !== undefined && Number.isFinite(Number(patch.modbusPort))) {
      this.config.modbusPort = clamp(Number(patch.modbusPort), 1, 65535);
      updated.modbusPort = this.config.modbusPort;
    }
    if (Object.keys(updated).length > 0) {
      this._recordEvent('INFO', 'CONFIG', 'CONFIG_UPDATED', `Configuration updated: ${JSON.stringify(updated)}`);
    }
    return { ok: true, config: { ...this.config } };
  }

  controlBreaker(target, action) {
    const id = String(target || '').toUpperCase();
    const cmd = String(action || '').toUpperCase();
    if (!['OPEN', 'CLOSE'].includes(cmd)) {
      return { ok: false, error: `Invalid breaker action '${action}'. Use OPEN or CLOSE.` };
    }

    // Main Incomer Grid ACB
    if (id === 'GRID' || id === 'ACB-GRID') {
      if (cmd === 'CLOSE') {
        if (this.generator.breaker === 'CLOSED') {
          this._raiseAlarm('INTERLOCK_BLOCKED', 'WARNING', 'ATS', 'Interlock blocked: cannot close ACB-GRID while ACB-GEN is CLOSED');
          return { ok: false, interlockBlocked: true, error: 'Safety interlock active: open ACB-GEN before closing ACB-GRID' };
        }
        if (!this.grid.available) {
          return { ok: false, error: 'Cannot close ACB-GRID: utility grid voltage unavailable' };
        }
        this.grid.breaker = 'CLOSED';
        this.ats.activeSource = 'GRID';
        this._recordEvent('INFO', 'ATS', 'BREAKER_CMD', 'ACB-GRID closed manually');
      } else {
        this.grid.breaker = 'OPEN';
        this.ats.activeSource = this.generator.breaker === 'CLOSED' ? 'GEN' : 'NONE';
        this._recordEvent('WARNING', 'ATS', 'BREAKER_CMD', 'ACB-GRID opened manually');
      }
      this._recalculateTotals();
      return { ok: true, target: 'ACB-GRID', state: this.grid.breaker };
    }

    // Backup Generator ACB
    if (id === 'GEN' || id === 'GEN-01' || id === 'ACB-GEN') {
      if (cmd === 'CLOSE') {
        if (this.grid.breaker === 'CLOSED') {
          this._raiseAlarm('INTERLOCK_BLOCKED', 'WARNING', 'ATS', 'Interlock blocked: cannot close ACB-GEN while ACB-GRID is CLOSED');
          return { ok: false, interlockBlocked: true, error: 'Safety interlock active: open ACB-GRID before closing ACB-GEN' };
        }
        if (this.generator.state !== 'RUNNING') {
          this.generator.state = 'RUNNING';
          this.generator.rpm = 1500;
          this.generator.vLL = 400;
          this.generator.freq = 50.0;
          this.generator.oilPressureBar = 4.6;
        }
        this.generator.breaker = 'CLOSED';
        this.ats.activeSource = 'GEN';
        this._recordEvent('INFO', 'GEN-01', 'BREAKER_CMD', 'ACB-GEN closed manually');
      } else {
        this.generator.breaker = 'OPEN';
        this.ats.activeSource = this.grid.breaker === 'CLOSED' ? 'GRID' : 'NONE';
        this._recordEvent('INFO', 'GEN-01', 'BREAKER_CMD', 'ACB-GEN opened manually');
      }
      this._recalculateTotals();
      return { ok: true, target: 'ACB-GEN', state: this.generator.breaker };
    }

    // Distribution Panels MDB1..MDB3
    const panel = this.panels.find((p) => p.id === id);
    if (!panel) {
      return { ok: false, error: `Unknown breaker target '${target}'` };
    }

    panel.breaker = cmd === 'CLOSE' ? 'CLOSED' : 'OPEN';
    this.loadShedding.shedPanels = this.panels.filter((p) => p.breaker === 'SHED').map((p) => p.id);
    this.loadShedding.stage = this.loadShedding.shedPanels.length;
    this._recordEvent('INFO', panel.id, 'BREAKER_CMD', `${panel.id} breaker set to ${panel.breaker}`);
    this._recalculateTotals();
    return { ok: true, target: panel.id, state: panel.breaker };
  }

  ingestExternalTelemetry(payload = {}) {
    this.lastExternalUpdate = new Date().toISOString();
    if (payload.grid) {
      Object.assign(this.grid, {
        available: payload.grid.vL1 > 300,
        vL1: Number(payload.grid.vL1 ?? this.grid.vL1),
        vL2: Number(payload.grid.vL2 ?? this.grid.vL2),
        vL3: Number(payload.grid.vL3 ?? this.grid.vL3),
        freq: Number(payload.grid.freq ?? this.grid.freq),
        transformerTempC: Number(payload.grid.transformerTempC ?? this.grid.transformerTempC)
      });
    }
    if (Array.isArray(payload.panels)) {
      for (const incoming of payload.panels) {
        const panel = this.panels.find((p) => p.id === incoming.id);
        if (!panel) continue;
        if (incoming.kw !== undefined) panel.kw = Number(incoming.kw);
        if (incoming.kvar !== undefined) panel.kvar = Number(incoming.kvar);
        if (incoming.pf !== undefined) panel.pf = Number(incoming.pf);
        if (incoming.vL1 !== undefined) panel.vL1 = Number(incoming.vL1);
        if (incoming.vL2 !== undefined) panel.vL2 = Number(incoming.vL2);
        if (incoming.vL3 !== undefined) panel.vL3 = Number(incoming.vL3);
        if (incoming.iL1 !== undefined) panel.iL1 = Number(incoming.iL1);
        if (incoming.iL2 !== undefined) panel.iL2 = Number(incoming.iL2);
        if (incoming.iL3 !== undefined) panel.iL3 = Number(incoming.iL3);
        if (incoming.kwh !== undefined) panel.kwh = Number(incoming.kwh);
      }
    }
    this._recalculateTotals();
    this._runAutomation();
    this._evaluateAlarms();
    return this.getSnapshot();
  }

  step(dtSeconds = 1) {
    this.tickCount += 1;
    const now = new Date().toISOString();

    if (this.config.sourceMode === 'SIMULATION') {
      this._simulateFieldSignals(dtSeconds);
    }

    if (this.config.controlMode === 'AUTO') {
      this._runAutomation(dtSeconds);
    }

    this._recalculateTotals(dtSeconds);
    this._evaluateAlarms();

    this.lastUpdated = now;
    const snapshot = this.getSnapshot();

    // Keep ring buffer of 300 telemetry points (~5 mins @ 1s)
    this.telemetryHistory.push({
      ts: now,
      source: snapshot.ats.activeSource,
      totalKw: snapshot.summary.totalKw,
      totalKvar: snapshot.summary.totalKvar,
      totalKva: snapshot.summary.totalKva,
      demandLimitKw: snapshot.loadShedding.activeLimitKw,
      pf: snapshot.summary.systemPf,
      freq: snapshot.summary.systemFreq,
      vAvg: snapshot.summary.avgVoltage,
      mdb1Kw: snapshot.panels[0].kw,
      mdb2Kw: snapshot.panels[1].kw,
      mdb3Kw: snapshot.panels[2].kw,
      shedStage: snapshot.loadShedding.stage,
      capSteps: snapshot.capBank.activeSteps,
      activeAlarms: snapshot.summary.activeAlarmCount
    });
    if (this.telemetryHistory.length > 300) {
      this.telemetryHistory.shift();
    }

    return snapshot;
  }

  _simulateFieldSignals(dtSeconds) {
    const wave = Math.sin(this.tickCount * 0.15);

    // 1. Utility Grid conditions based on scenario
    if (this.scenario === 'grid_failure') {
      this.grid.available = false;
      this.grid.vL1 = 0;
      this.grid.vL2 = 0;
      this.grid.vL3 = 0;
      this.grid.freq = 0;
    } else if (this.scenario === 'voltage_sag') {
      this.grid.available = true;
      this.grid.vL1 = round(358 + this._noise(2.0), 1);
      this.grid.vL2 = round(366 + this._noise(2.0), 1);
      this.grid.vL3 = round(361 + this._noise(2.0), 1);
      this.grid.freq = round(49.72 + this._noise(0.05), 2);
    } else {
      this.grid.available = true;
      this.grid.vL1 = round(400.2 + wave * 1.4 + this._noise(0.8), 1);
      this.grid.vL2 = round(399.8 - wave * 1.1 + this._noise(0.8), 1);
      this.grid.vL3 = round(400.5 + wave * 0.9 + this._noise(0.8), 1);
      this.grid.freq = round(50.0 + this._noise(0.03), 2);
    }

    // 2. Generator mechanical telemetry
    if (this.generator.state === 'RUNNING') {
      this.generator.rpm = round(1500 + this._noise(3), 0);
      this.generator.vLL = round(400.0 + this._noise(1.0), 1);
      this.generator.freq = round(50.0 + this._noise(0.04), 2);
      this.generator.oilPressureBar = round(4.6 + this._noise(0.1), 2);
      this.generator.coolantTempC = round(clamp(this.generator.coolantTempC + 0.35 * dtSeconds, 40, 84), 1);
      this.generator.fuelPct = round(clamp(this.generator.fuelPct - 0.015 * dtSeconds, 5, 100), 2);
      this.generator.runtimeHours = round(this.generator.runtimeHours + dtSeconds / 3600, 4);
    } else if (this.generator.state === 'CRANKING') {
      this.generator.rpm = 480;
      this.generator.vLL = 120;
      this.generator.freq = 16.0;
      this.generator.oilPressureBar = 2.1;
    } else if (this.generator.state === 'WARMUP') {
      this.generator.rpm = 1480;
      this.generator.vLL = 396;
      this.generator.freq = 49.6;
      this.generator.oilPressureBar = 4.2;
      this.generator.coolantTempC = round(clamp(this.generator.coolantTempC + 1.2 * dtSeconds, 35, 72), 1);
    } else if (this.generator.state === 'COOLDOWN') {
      this.generator.rpm = 1200;
      this.generator.vLL = 320;
      this.generator.freq = 40.0;
      this.generator.oilPressureBar = 3.5;
      this.generator.coolantTempC = round(clamp(this.generator.coolantTempC - 0.8 * dtSeconds, 38, 85), 1);
    } else {
      this.generator.rpm = 0;
      this.generator.vLL = 0;
      this.generator.freq = 0;
      this.generator.oilPressureBar = 0;
      this.generator.coolantTempC = round(clamp(this.generator.coolantTempC - 0.2 * dtSeconds, 31, 85), 1);
    }

    // 3. Determine active bus voltage
    const busEnergized =
      (this.grid.breaker === 'CLOSED' && this.grid.available) ||
      (this.generator.breaker === 'CLOSED' && this.generator.state === 'RUNNING');

    const busVL1 = this.ats.activeSource === 'GEN' ? this.generator.vLL : this.grid.vL1;
    const busVL2 = this.ats.activeSource === 'GEN' ? round(this.generator.vLL - 0.3, 1) : this.grid.vL2;
    const busVL3 = this.ats.activeSource === 'GEN' ? round(this.generator.vLL + 0.4, 1) : this.grid.vL3;

    // 4. Panel loads by scenario
    const loadMultiplier = this.scenario === 'peak_overload' ? 1.52 : 1.0;
    const pfPenalty = this.scenario === 'low_pf' ? 0.14 : 0.0;
    const imbalanceFactor = this.scenario === 'voltage_sag' ? 0.22 : 0.015;

    for (const panel of this.panels) {
      if (!busEnergized || panel.breaker !== 'CLOSED') {
        panel.kw = 0;
        panel.kvar = 0;
        panel.kva = 0;
        panel.pf = 1.0;
        panel.vL1 = busEnergized ? busVL1 : 0;
        panel.vL2 = busEnergized ? busVL2 : 0;
        panel.vL3 = busEnergized ? busVL3 : 0;
        panel.iL1 = 0;
        panel.iL2 = 0;
        panel.iL3 = 0;
        panel.thd = 0;
        continue;
      }

      const rawKw = clamp(
        panel.baseKw * loadMultiplier + wave * (panel.baseKw * 0.03) + this._noise(panel.baseKw * 0.015),
        10,
        panel.ratedKw * 1.18
      );
      const rawPf = clamp(panel.basePf - pfPenalty + this._noise(0.01), 0.62, 0.98);
      const kva = rawKw / rawPf;
      const kvar = Math.sqrt(Math.max(0, kva * kva - rawKw * rawKw));

      panel.kw = round(rawKw, 1);
      panel.pf = round(rawPf, 3);
      panel.kva = round(kva, 1);
      panel.kvar = round(kvar, 1);
      panel.vL1 = round(busVL1 - 0.5, 1);
      panel.vL2 = round(busVL2 - 0.4, 1);
      panel.vL3 = round(busVL3 - 0.6, 1);

      const vAvg = Math.max(100, (panel.vL1 + panel.vL2 + panel.vL3) / 3);
      const iNominal = (kva * 1000) / (SQRT3 * vAvg);
      panel.iL1 = round(iNominal * (1 + imbalanceFactor), 1);
      panel.iL2 = round(iNominal * (1 - imbalanceFactor * 0.5), 1);
      panel.iL3 = round(iNominal * (1 - imbalanceFactor * 0.5), 1);
      panel.thd = round(2.5 + (loadMultiplier > 1 ? 1.4 : 0) + Math.abs(this._noise(0.4)), 2);
      panel.kwh = round(panel.kwh + (panel.kw * dtSeconds) / 3600, 3);
    }

    // Transformer temperature tracks load
    const totalKw = this.panels.reduce((sum, p) => sum + p.kw, 0);
    const targetTemp = this.ats.activeSource === 'GRID' ? 42 + (totalKw / this.grid.ratedKva) * 48 : 34;
    this.grid.transformerTempC = round(this.grid.transformerTempC + (targetTemp - this.grid.transformerTempC) * 0.08, 1);
  }

  _runAutomation() {
    this._runAtsStateMachine();
    this._runLoadShedding();
    this._runCapacitorBank();
  }

  _runAtsStateMachine() {
    const gridHealthy = this.grid.available && this.grid.vL1 >= 340 && this.grid.vL2 >= 340 && this.grid.vL3 >= 340;

    switch (this.ats.state) {
      case 'GRID_NORMAL':
        if (!gridHealthy) {
          this._gridFailTicks += 1;
          if (this._gridFailTicks >= 2) {
            this.ats.state = 'GRID_FAIL_DELAY';
            this.grid.breaker = 'OPEN';
            this.ats.activeSource = 'NONE';
            this._genPhaseTicks = 0;
            this._recordEvent('CRITICAL', 'ATS', 'GRID_FAIL_DETECTED', 'Utility grid outage detected; ACB-GRID opened, initiating GEN-01 auto-start');
          }
        } else {
          this._gridFailTicks = 0;
          if (this.grid.breaker !== 'CLOSED' && this.generator.breaker === 'OPEN') {
            this.grid.breaker = 'CLOSED';
            this.ats.activeSource = 'GRID';
          }
        }
        break;

      case 'GRID_FAIL_DELAY':
        if (gridHealthy) {
          this.grid.breaker = 'CLOSED';
          this.ats.activeSource = 'GRID';
          this.ats.state = 'GRID_NORMAL';
          this._gridFailTicks = 0;
          this._recordEvent('INFO', 'ATS', 'GRID_RECOVERED_EARLY', 'Utility grid recovered prior to generator crank; ACB-GRID reclosed');
          break;
        }
        this._genPhaseTicks += 1;
        if (this._genPhaseTicks >= 1) {
          this.ats.state = 'GEN_STARTING';
          this.generator.state = 'CRANKING';
          this._genPhaseTicks = 0;
          this._recordEvent('INFO', 'GEN-01', 'GEN_CRANKING', 'Backup diesel generator GEN-01 cranking');
        }
        break;

      case 'GEN_STARTING':
        this._genPhaseTicks += 1;
        if (this._genPhaseTicks === 2) {
          this.generator.state = 'WARMUP';
          this._recordEvent('INFO', 'GEN-01', 'GEN_WARMUP', 'GEN-01 running at nominal speed; stabilizing voltage & frequency');
        } else if (this._genPhaseTicks >= 4) {
          this.generator.state = 'RUNNING';
          this.generator.rpm = 1500;
          this.generator.vLL = 400.0;
          this.generator.freq = 50.0;
          // Open-transition safety interlock check before closing ACB-GEN
          this.grid.breaker = 'OPEN';
          this.generator.breaker = 'CLOSED';
          this.ats.activeSource = 'GEN';
          this.ats.state = 'GEN_ONLINE';
          this.ats.lastTransferAt = new Date().toISOString();
          this.ats.transferCount += 1;
          this._gridReturnTicks = 0;
          this._recordEvent('WARNING', 'ATS', 'TRANSFER_TO_GEN', 'ATS transferred main busbar to backup generator GEN-01');
        }
        break;

      case 'GEN_ONLINE':
        if (gridHealthy) {
          this._gridReturnTicks += 1;
          if (this._gridReturnTicks >= 3) {
            this.ats.state = 'GRID_RETURN_STABILIZING';
            this._genPhaseTicks = 0;
            this._recordEvent('INFO', 'ATS', 'GRID_RETURN_STABILIZING', 'Utility grid stable; preparing open-transition return to GRID');
          }
        } else {
          this._gridReturnTicks = 0;
        }
        break;

      case 'GRID_RETURN_STABILIZING':
        if (!gridHealthy) {
          this.ats.state = 'GEN_ONLINE';
          this._gridReturnTicks = 0;
          break;
        }
        this._genPhaseTicks += 1;
        if (this._genPhaseTicks >= 2) {
          // Break-before-make back to Utility Grid
          this.generator.breaker = 'OPEN';
          this.grid.breaker = 'CLOSED';
          this.ats.activeSource = 'GRID';
          this.ats.state = 'GEN_COOLDOWN';
          this.ats.lastTransferAt = new Date().toISOString();
          this.ats.transferCount += 1;
          this.generator.state = 'COOLDOWN';
          this._genPhaseTicks = 0;
          this._recordEvent('INFO', 'ATS', 'TRANSFER_TO_GRID', 'ATS transferred main busbar back to Utility Grid; GEN-01 entering cooldown');
        }
        break;

      case 'GEN_COOLDOWN':
        if (!gridHealthy) {
          this.grid.breaker = 'OPEN';
          this.generator.state = 'RUNNING';
          this.generator.breaker = 'CLOSED';
          this.ats.activeSource = 'GEN';
          this.ats.state = 'GEN_ONLINE';
          this._recordEvent('WARNING', 'ATS', 'GRID_LOST_IN_COOLDOWN', 'Grid failed during cooldown; re-transferring immediately to GEN-01');
          break;
        }
        this._genPhaseTicks += 1;
        if (this._genPhaseTicks >= 4) {
          this.generator.state = 'STANDBY';
          this.ats.state = 'GRID_NORMAL';
          this._genPhaseTicks = 0;
          this._recordEvent('INFO', 'GEN-01', 'GEN_STANDBY', 'GEN-01 cooldown complete; returned to AUTO STANDBY');
        }
        break;

      default:
        this.ats.state = 'GRID_NORMAL';
    }

    this.ats.interlockOk = !(this.grid.breaker === 'CLOSED' && this.generator.breaker === 'CLOSED');
  }

  _runLoadShedding() {
    const activeLimit = this.ats.activeSource === 'GEN' ? this.config.genCapacityKw : this.config.demandLimitKw;
    this.loadShedding.activeLimitKw = activeLimit;

    if (!this.config.loadSheddingEnabled) {
      this._overloadTicks = 0;
      this._restoreTicks = 0;
      return;
    }

    if (this.ats.activeSource === 'NONE') {
      return;
    }

    const totalKw = this.panels.reduce((sum, p) => sum + p.kw, 0);

    // Check Overload -> Progressive 3-Stage Shedding (MDB3 -> MDB2 -> MDB1)
    if (totalKw > activeLimit) {
      this._overloadTicks += 1;
      this._restoreTicks = 0;

      if (this._overloadTicks >= 2) {
        const nextToShed = [...this.panels]
          .sort((a, b) => a.shedStage - b.shedStage)
          .find((p) => p.breaker === 'CLOSED');

        if (nextToShed) {
          nextToShed.breaker = 'SHED';
          nextToShed.kw = 0;
          nextToShed.kvar = 0;
          nextToShed.kva = 0;
          this._overloadTicks = 0;
          this.loadShedding.lastActionAt = new Date().toISOString();
          this._recordEvent(
            nextToShed.shedStage >= 3 ? 'CRITICAL' : 'WARNING',
            'LOAD_SHEDDING',
            `SHED_STAGE_${nextToShed.shedStage}`,
            `Auto Load Shedding Stage ${nextToShed.shedStage}: disconnected ${nextToShed.id} (Total ${round(totalKw, 1)} kW > limit ${activeLimit} kW)`
          );
        }
      }
    } else {
      this._overloadTicks = 0;

      // Auto-Restore highest priority shed panel first (MDB1 -> MDB2 -> MDB3) with 85% hysteresis margin
      const shedPanels = this.panels
        .filter((p) => p.breaker === 'SHED')
        .sort((a, b) => a.priority - b.priority);

      if (shedPanels.length > 0) {
        const candidate = shedPanels[0];
        const estimatedRestoreKw = this.scenario === 'peak_overload' ? candidate.baseKw * 1.52 : candidate.baseKw;
        if (totalKw + estimatedRestoreKw <= activeLimit * 0.88) {
          this._restoreTicks += 1;
          if (this._restoreTicks >= 3) {
            candidate.breaker = 'CLOSED';
            this._restoreTicks = 0;
            this.loadShedding.lastActionAt = new Date().toISOString();
            this._recordEvent(
              'INFO',
              'LOAD_SHEDDING',
              `RESTORE_${candidate.id}`,
              `Auto Load Restore: reclosed ${candidate.id} (safe margin under ${activeLimit} kW limit)`
            );
          }
        } else {
          this._restoreTicks = 0;
        }
      }
    }

    this.loadShedding.shedPanels = this.panels.filter((p) => p.breaker === 'SHED').map((p) => p.id);
    this.loadShedding.stage = this.loadShedding.shedPanels.length;
  }

  _runCapacitorBank() {
    if (!this.config.autoPfEnabled) return;
    if (this.ats.activeSource === 'NONE') {
      this.capBank.activeSteps = 0;
      this.capBank.compensatedKvar = 0;
      return;
    }

    this._pfAdjustTicks += 1;
    if (this._pfAdjustTicks < 2) return;
    this._pfAdjustTicks = 0;

    const totalKw = this.panels.reduce((sum, p) => sum + p.kw, 0);
    const grossKvar = this.panels.reduce((sum, p) => sum + p.kvar, 0);
    if (totalKw < 20) {
      this.capBank.activeSteps = 0;
      this.capBank.compensatedKvar = 0;
      return;
    }

    const netKvar = Math.max(0, grossKvar - this.capBank.activeSteps * this.capBank.stepKvar);
    const currentPf = totalKw / Math.sqrt(totalKw * totalKw + netKvar * netKvar);

    if (currentPf < this.config.pfTarget && this.capBank.activeSteps < this.capBank.totalSteps) {
      this.capBank.activeSteps += 1;
      this._recordEvent(
        'INFO',
        'CAP-BANK',
        'CAP_STEP_UP',
        `Capacitor Bank switched UP to ${this.capBank.activeSteps}/${this.capBank.totalSteps} steps (${this.capBank.activeSteps * this.capBank.stepKvar} kVAR) for PF ${round(currentPf, 3)}`
      );
    } else if (netKvar < this.capBank.stepKvar * 0.4 && this.capBank.activeSteps > 0) {
      this.capBank.activeSteps -= 1;
      this._recordEvent(
        'INFO',
        'CAP-BANK',
        'CAP_STEP_DOWN',
        `Capacitor Bank switched DOWN to ${this.capBank.activeSteps}/${this.capBank.totalSteps} steps to prevent over-compensation`
      );
    }

    this.capBank.compensatedKvar = this.capBank.activeSteps * this.capBank.stepKvar;
  }

  _recalculateTotals(dtSeconds = 0) {
    this.capBank.compensatedKvar = this.capBank.activeSteps * this.capBank.stepKvar;
    const totalKw = round(this.panels.reduce((sum, p) => sum + p.kw, 0), 1);
    const grossKvar = round(this.panels.reduce((sum, p) => sum + p.kvar, 0), 1);
    const netKvar = round(Math.max(0, grossKvar - this.capBank.compensatedKvar), 1);
    const totalKva = round(Math.sqrt(totalKw * totalKw + netKvar * netKvar), 1);
    const systemPf = totalKva > 0.1 ? round(clamp(totalKw / totalKva, 0, 1), 3) : 1.0;

    if (this.ats.activeSource === 'GRID') {
      this.grid.kw = totalKw;
      this.grid.kvar = netKvar;
      this.grid.kva = totalKva;
      this.grid.pf = systemPf;
      if (dtSeconds > 0) {
        this.grid.kwh = round(this.grid.kwh + (totalKw * dtSeconds) / 3600, 3);
      }
      this.generator.kw = 0;
      this.generator.kvar = 0;
      this.generator.kva = 0;
    } else if (this.ats.activeSource === 'GEN') {
      this.generator.kw = totalKw;
      this.generator.kvar = netKvar;
      this.generator.kva = totalKva;
      this.generator.pf = systemPf;
      if (dtSeconds > 0) {
        this.generator.kwh = round(this.generator.kwh + (totalKw * dtSeconds) / 3600, 3);
      }
      this.grid.kw = 0;
      this.grid.kvar = 0;
      this.grid.kva = 0;
    } else {
      this.grid.kw = 0;
      this.grid.kvar = 0;
      this.grid.kva = 0;
      this.generator.kw = 0;
      this.generator.kvar = 0;
      this.generator.kva = 0;
    }

    this._summary = {
      totalKw,
      grossKvar,
      netKvar,
      totalKva,
      systemPf,
      systemFreq: this.ats.activeSource === 'GEN' ? this.generator.freq : this.grid.freq,
      avgVoltage:
        this.ats.activeSource === 'GEN'
          ? this.generator.vLL
          : round((this.grid.vL1 + this.grid.vL2 + this.grid.vL3) / 3, 1),
      loadUtilizationPct: round((totalKw / Math.max(1, this.loadShedding.activeLimitKw)) * 100, 1),
      totalKwh: round(this.grid.kwh + this.generator.kwh, 2)
    };
  }

  _evaluateAlarms() {
    const s = this._summary;

    // 1. Utility Grid Loss
    if (!this.grid.available) {
      this._raiseAlarm('GRID_LOSS', 'CRITICAL', 'GRID', 'Utility grid power loss detected (0 V)');
    } else {
      this._clearAlarm('GRID_LOSS');
    }

    // 2. Peak Demand Overload
    if (s.totalKw > this.loadShedding.activeLimitKw) {
      this._raiseAlarm(
        'OVERLOAD_DEMAND',
        'CRITICAL',
        'PMS',
        `Total load ${s.totalKw} kW exceeds active demand limit ${this.loadShedding.activeLimitKw} kW`
      );
    } else {
      this._clearAlarm('OVERLOAD_DEMAND');
    }

    // 3. Load Shedding Active
    if (this.loadShedding.stage > 0) {
      this._raiseAlarm(
        'LOAD_SHED_ACTIVE',
        'WARNING',
        'LOAD_SHEDDING',
        `Load shedding Stage ${this.loadShedding.stage} active (${this.loadShedding.shedPanels.join(', ')} disconnected)`
      );
    } else {
      this._clearAlarm('LOAD_SHED_ACTIVE');
    }

    // 4. Low Power Factor
    if (s.totalKw > 50 && s.systemPf < 0.85) {
      this._raiseAlarm('LOW_PF', 'WARNING', 'CAP-BANK', `System Power Factor low (${s.systemPf} < 0.85)`);
    } else {
      this._clearAlarm('LOW_PF');
    }

    // 5. Voltage Sag / Swell
    if (this.ats.activeSource === 'GRID' && this.grid.available) {
      if (s.avgVoltage < 375) {
        this._raiseAlarm('VOLTAGE_SAG', 'WARNING', 'GRID', `Utility under-voltage detected (${s.avgVoltage} V < 375 V)`);
      } else {
        this._clearAlarm('VOLTAGE_SAG');
      }
      if (s.avgVoltage > 425) {
        this._raiseAlarm('VOLTAGE_SWELL', 'WARNING', 'GRID', `Utility over-voltage detected (${s.avgVoltage} V > 425 V)`);
      } else {
        this._clearAlarm('VOLTAGE_SWELL');
      }
    } else {
      this._clearAlarm('VOLTAGE_SAG');
      this._clearAlarm('VOLTAGE_SWELL');
    }

    // 6. Phase Current Imbalance
    const imbalancedPanel = this.panels.find((p) => {
      if (p.breaker !== 'CLOSED' || p.iL1 <= 10) return false;
      const avg = (p.iL1 + p.iL2 + p.iL3) / 3;
      const maxDev = Math.max(Math.abs(p.iL1 - avg), Math.abs(p.iL2 - avg), Math.abs(p.iL3 - avg)) / avg;
      return maxDev > 0.15;
    });
    if (imbalancedPanel) {
      this._raiseAlarm(
        'PHASE_IMBALANCE',
        'WARNING',
        imbalancedPanel.id,
        `3-phase current imbalance > 15% on ${imbalancedPanel.id} (L1:${imbalancedPanel.iL1}A L2:${imbalancedPanel.iL2}A L3:${imbalancedPanel.iL3}A)`
      );
    } else {
      this._clearAlarm('PHASE_IMBALANCE');
    }

    // 7. Transformer Temperature
    if (this.grid.transformerTempC > 82) {
      this._raiseAlarm(
        'TR_OVERTEMP',
        this.grid.transformerTempC > 95 ? 'CRITICAL' : 'WARNING',
        'TR-01',
        `Main transformer TR-01 oil temperature high (${this.grid.transformerTempC} °C)`
      );
    } else {
      this._clearAlarm('TR_OVERTEMP');
    }

    // 8. Generator Low Fuel
    if (this.generator.fuelPct < 25) {
      this._raiseAlarm('GEN_LOW_FUEL', 'WARNING', 'GEN-01', `Generator GEN-01 diesel fuel low (${this.generator.fuelPct}%)`);
    } else {
      this._clearAlarm('GEN_LOW_FUEL');
    }
  }

  _raiseAlarm(code, severity, source, message) {
    const existing = this.activeAlarms.get(code);
    if (existing) {
      existing.message = message;
      existing.severity = severity;
      existing.lastSeenAt = new Date().toISOString();
      return existing;
    }
    const alarm = {
      id: `ALM-${String(this.alarmSeq++).padStart(4, '0')}`,
      code,
      severity,
      source,
      message,
      active: true,
      acknowledged: false,
      raisedAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      acknowledgedAt: null
    };
    this.activeAlarms.set(code, alarm);
    this._recordEvent(severity, source, code, message);
    return alarm;
  }

  _clearAlarm(code) {
    const existing = this.activeAlarms.get(code);
    if (existing) {
      this.activeAlarms.delete(code);
      this._recordEvent('INFO', existing.source, `${code}_CLEARED`, `Cleared: ${existing.message}`);
    }
  }

  acknowledgeAlarms(id = null) {
    const now = new Date().toISOString();
    let count = 0;
    for (const alarm of this.activeAlarms.values()) {
      if (!id || alarm.id === id || alarm.code === id) {
        if (!alarm.acknowledged) {
          alarm.acknowledged = true;
          alarm.acknowledgedAt = now;
          count += 1;
        }
      }
    }
    if (count > 0) {
      this._recordEvent('INFO', 'OPERATOR', 'ALARM_ACK', `Operator acknowledged ${count} active alarm(s)`);
    }
    return { ok: true, acknowledgedCount: count };
  }

  _recordEvent(severity, source, code, message) {
    this.eventHistory.unshift({
      ts: new Date().toISOString(),
      severity,
      source,
      code,
      message
    });
    if (this.eventHistory.length > 200) {
      this.eventHistory.length = 200;
    }
  }

  getAlarms() {
    return {
      active: Array.from(this.activeAlarms.values()),
      history: this.eventHistory.slice(0, 100)
    };
  }

  exportCsv() {
    const header = [
      'timestamp',
      'active_source',
      'total_kw',
      'total_kvar',
      'total_kva',
      'demand_limit_kw',
      'power_factor',
      'frequency_hz',
      'avg_voltage_v',
      'mdb1_kw',
      'mdb2_kw',
      'mdb3_kw',
      'load_shed_stage',
      'cap_bank_steps',
      'active_alarms'
    ].join(',');

    const rows = this.telemetryHistory.map((r) =>
      [
        r.ts,
        r.source,
        r.totalKw,
        r.totalKvar,
        r.totalKva,
        r.demandLimitKw,
        r.pf,
        r.freq,
        r.vAvg,
        r.mdb1Kw,
        r.mdb2Kw,
        r.mdb3Kw,
        r.shedStage,
        r.capSteps,
        r.activeAlarms
      ].join(',')
    );

    return [header, ...rows].join('\n') + '\n';
  }

  getSnapshot() {
    const activeAlarms = Array.from(this.activeAlarms.values());
    return {
      timestamp: this.lastUpdated,
      tick: this.tickCount,
      scenario: this.scenario,
      config: { ...this.config },
      summary: {
        ...this._summary,
        activeAlarmCount: activeAlarms.length,
        unackedAlarmCount: activeAlarms.filter((a) => !a.acknowledged).length
      },
      grid: { ...this.grid },
      generator: { ...this.generator },
      ats: { ...this.ats },
      capBank: { ...this.capBank },
      loadShedding: {
        ...this.loadShedding,
        shedPanels: [...this.loadShedding.shedPanels]
      },
      panels: this.panels.map((p) => ({ ...p })),
      alarms: activeAlarms,
      recentEvents: this.eventHistory.slice(0, 25)
    };
  }
}

module.exports = {
  PmsEngine,
  createInitialConfig
};
