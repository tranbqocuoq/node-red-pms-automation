'use strict';

/**
 * TFG Vietnam PMS Source Engine — Zero Fabricated Telemetry
 *
 * Design rule:
 * - Every meter starts UNLINKED with all electrical measurements = null.
 * - No random numbers, no simulated loads, no synthetic values are ever assigned to meters.
 * - Telemetry updates ONLY via real field ingestion:
 *     1) Modbus TCP polling from configured gateways (GW-PMS-01..05)
 *     2) MQTT field topics (tfg/pms/v1/meters/<ASSET_ID>)
 *     3) REST API ingestion (POST /api/pms/ingest)
 * - Derived metrics (transformer load %, 15-min Demand, EVN 3-band energy, ΔP, SEC, ISA-18.2 alarms)
 *   are computed strictly from real linked measurements; unlinked items cleanly remain null.
 */

const catalog = require('./tfg-catalog');

const HIST_MAX = 120;
const HISTORIAN_MAX = 3000;
const DEMAND_WINDOW_MS = 15 * 60 * 1000;
const TELEMETRY_FIELDS = ['kw', 'kvar', 'kva', 'ia', 'ib', 'ic', 'iavg', 'vab', 'vbc', 'vca', 'pf', 'hz', 'thdv', 'thdi', 'kwh'];

function shiftOf(ms) {
  const h = new Date(ms).getHours();
  if (h >= 6 && h < 14) return 'CA1';
  if (h >= 14 && h < 22) return 'CA2';
  return 'CA3';
}

function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+@\t\r]/.test(s) || /^-[^\dDXTF]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function msbMeterId(msbId) {
  return 'PMS-' + msbId.replace('-', '') + '-M00';
}

function createEmptyReading() {
  return {
    linked: false,
    status: 'UNLINKED', // UNLINKED | ONLINE | STALE | ERROR
    comm: false,
    source: null,
    lastUpdated: null,
    lastError: null,
    kw: null,
    kvar: null,
    kva: null,
    ia: null,
    ib: null,
    ic: null,
    iavg: null,
    vab: null,
    vbc: null,
    vca: null,
    pf: null,
    hz: null,
    thdv: null,
    thdi: null,
    kwh: null
  };
}

function tariffBand(ms) {
  const d = new Date(ms);
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 6) return 'low';
  if (d.getDay() !== 0 && h >= 17.5 && h < 22.5) return 'high';
  return 'norm';
}

class TfgPmsSourceEngine {
  constructor(env = process.env, options = {}) {
    this.env = env;
    this.buildVersion = options.buildVersion || 'dev';
    this.staleTimeoutMs = Number(env.PMS_STALE_TIMEOUT_MS) || 15000;
    this.resetAll();
  }

  resetAll() {
    this.bootTime = new Date().toISOString();
    this.lastUpdated = this.bootTime;
    this.alarmSeq = 1;
    this.alarmRev = 0;

    // Clone catalog definitions so runtime binding/SAT overrides never mutate base constants
    this.transformers = catalog.TRANSFORMERS.map((t) => ({ ...t }));
    this.originalMeters = Object.fromEntries(
      catalog.METERS.map((m) => [m.id, { ct: m.ct, ratedKw: m.ratedKw, integrity: m.integrity }])
    );
    this.meters = catalog.METERS.map((m) => ({
      ...m,
      binding: {
        enabled: false,
        protocol: 'modbus-tcp', // modbus-tcp | mqtt | rest
        gw: m.gw,
        bus: m.bus,
        slave: m.slave,
        mqttTopic: `tfg/pms/v1/meters/${m.id}`,
        registerOffset: 0,
        scaleKw: 1
      }
    }));
    this.meterById = Object.fromEntries(this.meters.map((m) => [m.id, m]));

    this.gateways = catalog.GATEWAYS.map((g) => ({
      ...g,
      enabled: false,
      status: 'UNLINKED', // UNLINKED | ONLINE | OFFLINE | ERROR
      lastPollAt: null,
      lastError: null,
      onlineMeters: 0
    }));
    this.gwById = Object.fromEntries(this.gateways.map((g) => [g.id, g]));

    this.config = {
      demandLimitKw: Number(this.env.PMS_DEMAND_LIMIT_KW) || 11500,
      staleTimeoutMs: this.staleTimeoutMs,
      tariff: { preset: 'qd2892', ...catalog.TARIFFS.qd2892 },
      tph: null, // Real plant throughput (ton/hour) from SCALE 1-7 / PCCB1; null until provided
      areaTph: { grind: null, pellet: null, ext: null, tw1: null, tw2: null }
    };

    // Breaker states start null (unknown/unlinked) until real DI/Modbus or operator SBO updates them
    this.breakers = Object.fromEntries(
      this.transformers.map((t) => [t.msbId, { state: null, source: 'UNLINKED', updatedAt: null }])
    );

    // Optional real capacitor bank telemetry (PFR120 per MSB) — null until linked
    this.pfr = Object.fromEntries(
      this.transformers.map((t) => [
        t.msbId,
        { linked: false, stepsOn: null, kvarOn: null, mode: null, lastUpdated: null }
      ])
    );

    // Optional real GEN 110 kVA & ATS state — null until linked
    this.gen = {
      linked: false,
      atsPosition: null, // GRID | GEN | null
      active: false,
      kw: null,
      kva: null,
      pct: null,
      a: null,
      hz: null,
      lastUpdated: null
    };

    // Planned load shedding switches for TR-5 / MSB-05 engineering analysis
    this.shedPlan = Object.fromEntries(catalog.SHEDS.map((s) => [s.id, false]));
    this.pfPlanTarget = 0.85;

    // Live readings & historian per meter (ALL start empty/null)
    this.tel = {};
    this.hist = {};
    for (const m of this.meters) {
      this.tel[m.id] = createEmptyReading();
      this.hist[m.id] = [];
    }
    this.times = [];
    this.historian = []; // Real timestamped per-meter records for Historian Query & Shift Analytics
    this.peakSnapshot = null; // Top load contributors captured at real peak Demand
    this.idleTrack = {}; // Tracks continuous low-load running (3%..25% ratedKw) on heavy motors

    // Real 15-min demand & energy accumulators (only advance on real power samples)
    this.demand = {
      samples: [], // { ts, kw }
      avgKw: null,
      predKw: null,
      peakKw: null,
      blockId: null,
      blockSumKw: 0,
      blockCount: 0,
      progressPct: 0
    };
    this.energy = { low: 0, norm: 0, high: 0, q: 0, lastIntegrateTs: null };

    // SAT field verifications & FAT/SAT checklist
    this.sat = {};
    this.checklist = {};

    // Branch breaker states for MSB branch feeders (default closed for M&E simulation/tracking; null in live until linked)
    this.branchBreakers = Object.fromEntries(
      this.meters.filter((m) => m.type === 'MSB_BRANCH').map((m) => [m.id, { state: !m.isSpare, source: 'CATALOG', updatedAt: null }])
    );

    // ISA-18.2 alarms & events
    this.alarms = [];
    this.addEvent('PMS SOURCE', `Khởi tạo bản nguồn TFG Vietnam PMS (${this.meters.length} đồng hồ Master + ${catalog.CONTROL_DEVICES.length} ĐK/BV = ${catalog.PLANT_META.totalModbusNodes} nút Modbus) — toàn bộ ở trạng thái CHỜ LIÊN KẾT.`);
    return this.getSnapshot();
  }

  clearTelemetry() {
    for (const m of this.meters) {
      this.tel[m.id] = createEmptyReading();
      this.hist[m.id] = [];
    }
    this.times = [];
    this.historian = [];
    this.peakSnapshot = null;
    this.idleTrack = {};
    for (const t of this.transformers) {
      this.breakers[t.msbId] = { state: null, source: 'UNLINKED', updatedAt: null };
      this.pfr[t.msbId] = { linked: false, stepsOn: null, kvarOn: null, mode: null, lastUpdated: null };
    }
    this.gen = { linked: false, atsPosition: null, active: false, kw: null, kva: null, pct: null, a: null, hz: null, lastUpdated: null };
    this.demand = { samples: [], avgKw: null, predKw: null, peakKw: null, blockId: null, blockSumKw: 0, blockCount: 0, progressPct: 0 };
    this.energy = { low: 0, norm: 0, high: 0, q: 0, lastIntegrateTs: null };
    for (const g of this.gateways) {
      g.status = g.enabled ? 'ONLINE' : 'UNLINKED';
      g.onlineMeters = 0;
      g.lastError = null;
    }
    // Clear condition alarms tied to stale readings
    for (const a of this.alarms) {
      if (a.active) {
        a.active = false;
        a.rtn = new Date().toLocaleTimeString('vi-VN', { hour12: false });
      }
    }
    this.alarmRev += 1;
    this.addEvent('PMS SOURCE', `Đã xóa dữ liệu đo tạm — tất cả ${this.meters.length} đồng hồ trở về trạng thái CHƯA LIÊN KẾT (null).`);
    return { ok: true, timestamp: new Date().toISOString() };
  }

  addEvent(source, message) {
    this.alarms.unshift({
      id: this.alarmSeq++,
      time: new Date().toLocaleTimeString('vi-VN', { hour12: false }),
      ts: new Date().toISOString(),
      sev: 'INTERLOCK',
      pri: 'EVT',
      source,
      message,
      ack: true,
      active: false
    });
    this._trimAlarms();
    this.alarmRev += 1;
  }

  _alarmCond(key, on, sev, pri, source, message, sop) {
    const existing = this.alarms.find((x) => x.key === key && x.active);
    if (on && !existing) {
      this.alarms.unshift({
        id: this.alarmSeq++,
        key,
        time: new Date().toLocaleTimeString('vi-VN', { hour12: false }),
        ts: new Date().toISOString(),
        sev,
        pri,
        source,
        message,
        sop,
        ack: false,
        active: true
      });
      this._trimAlarms();
      this.alarmRev += 1;
    } else if (on && existing) {
      existing.message = message;
    } else if (!on && existing) {
      existing.active = false;
      existing.rtn = new Date().toLocaleTimeString('vi-VN', { hour12: false });
      this.alarmRev += 1;
    }
  }

  _hyst(key, value, on, off) {
    return this.alarms.some((a) => a.key === key && a.active) ? value > off : value >= on;
  }

  _trimAlarms() {
    for (let i = this.alarms.length - 1; i >= 0 && this.alarms.length > 150; i--) {
      if (!this.alarms[i].active) this.alarms.splice(i, 1);
    }
  }

  acknowledgeAlarm(id = null) {
    let count = 0;
    for (const a of this.alarms) {
      if (id === null || id === undefined || a.id === Number(id)) {
        if (!a.ack) {
          a.ack = true;
          count += 1;
        }
      }
    }
    if (count > 0) this.alarmRev += 1;
    return { ok: true, acknowledgedCount: count };
  }

  clearEndedAlarms() {
    const before = this.alarms.length;
    this.alarms = this.alarms.filter((a) => a.active || !a.ack);
    this.alarmRev += 1;
    return { ok: true, removed: before - this.alarms.length };
  }

  /**
   * Ingest real field telemetry from Modbus TCP, MQTT, or REST API.
   * ONLY meters explicitly present in payload are updated; unmentioned meters remain untouched (null if unlinked).
   */
  ingestTelemetry(payload = {}) {
    const nowMs = payload.timestamp ? Date.parse(payload.timestamp) || Date.now() : Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const source = payload.source || 'field-api';
    const updatedMeters = [];

    // Support either { meters: { "PMS-...": { kw, ... } } } or { meterId: "PMS-...", data: { ... } }
    const meterMap = {};
    if (payload.meterId && (payload.data || payload.kw !== undefined)) {
      meterMap[payload.meterId] = payload.data || payload;
    }
    if (payload.meters && typeof payload.meters === 'object') {
      if (Array.isArray(payload.meters)) {
        for (const entry of payload.meters) {
          if (entry && entry.id) meterMap[entry.id] = entry;
        }
      } else {
        Object.assign(meterMap, payload.meters);
      }
    }

    for (const [rawId, rawVals] of Object.entries(meterMap)) {
      const m = this.meterById[rawId] || this.meters.find((x) => x.tag === rawId);
      if (!m || !rawVals || typeof rawVals !== 'object') continue;

      const cur = this.tel[m.id];
      if (rawVals.error) {
        cur.linked = true;
        cur.comm = false;
        cur.status = 'ERROR';
        cur.lastError = String(rawVals.error);
        cur.source = source;
        continue;
      }

      for (const f of TELEMETRY_FIELDS) {
        if (rawVals[f] !== undefined) {
          cur[f] = numOrNull(rawVals[f]);
        }
      }

      // Compute strictly physical identities when constituent real measurements arrive and derived field wasn't sent
      if (rawVals.iavg === undefined && cur.ia !== null && cur.ib !== null && cur.ic !== null) {
        cur.iavg = (cur.ia + cur.ib + cur.ic) / 3;
      }
      if (rawVals.kva === undefined) {
        if (rawVals.kvar !== undefined && cur.kw !== null && cur.kvar !== null) {
          cur.kva = Math.hypot(cur.kw, cur.kvar);
        } else if (cur.kw !== null && cur.pf !== null && cur.pf > 0.05) {
          cur.kva = cur.kw / cur.pf;
        } else if (cur.kw !== null && cur.kvar !== null) {
          cur.kva = Math.hypot(cur.kw, cur.kvar);
        }
      }
      if (rawVals.kvar === undefined && cur.kva !== null && cur.kw !== null) {
        cur.kvar = Math.sqrt(Math.max(0, cur.kva * cur.kva - cur.kw * cur.kw));
      }
      if (rawVals.pf === undefined && cur.kw !== null && cur.kva !== null && cur.kva > 0.01) {
        cur.pf = Math.min(1, Math.max(0, cur.kw / cur.kva));
      }

      cur.linked = true;
      cur.comm = true;
      cur.status = 'ONLINE';
      cur.source = source;
      cur.lastUpdated = nowIso;
      cur.lastError = null;
      updatedMeters.push(m.id);
    }

    // Optional real breaker states from field DI / Modbus
    if (payload.breakers && typeof payload.breakers === 'object') {
      for (const [msbId, val] of Object.entries(payload.breakers)) {
        if (this.breakers[msbId]) {
          this.breakers[msbId] = {
            state: val === null ? null : Boolean(val),
            source,
            updatedAt: nowIso
          };
        }
      }
    }

    // Optional real PFR120 capacitor steps per MSB (exact 74-step bank ratings)
    if (payload.pfr && typeof payload.pfr === 'object') {
      for (const [msbId, p] of Object.entries(payload.pfr)) {
        if (this.pfr[msbId] && p && typeof p === 'object') {
          const tr = this.transformers.find((t) => t.msbId === msbId);
          const stepsOn = numOrNull(p.stepsOn);
          const kvarOn = numOrNull(p.kvarOn) ?? (stepsOn !== null && tr ? catalog.kvarFromSteps(tr.capSteps, stepsOn) : null);
          this.pfr[msbId] = {
            linked: true,
            stepsOn,
            kvarOn,
            mode: p.mode || 'AUTO',
            lastUpdated: nowIso
          };
        }
      }
    }

    // Optional real GEN 110 kVA / ATS telemetry
    if (payload.gen && typeof payload.gen === 'object') {
      const g = payload.gen;
      const kw = numOrNull(g.kw);
      const kva = numOrNull(g.kva);
      const pct = numOrNull(g.pct) ?? (kva !== null ? (kva / catalog.PLANT_META.genKva) * 100 : null);
      this.gen = {
        linked: true,
        atsPosition: g.atsPosition || (g.active ? 'GEN' : 'GRID'),
        active: Boolean(g.active),
        kw,
        kva,
        pct,
        a: numOrNull(g.a),
        hz: numOrNull(g.hz),
        lastUpdated: nowIso
      };
    }

    // Optional real scale throughput (tph) from SCALE 1-7 / PCCB1
    if (payload.tph !== undefined) {
      this.config.tph = numOrNull(payload.tph);
    }
    if (payload.areaTph && typeof payload.areaTph === 'object') {
      for (const k of ['grind', 'pellet', 'ext', 'tw1', 'tw2']) {
        if (payload.areaTph[k] !== undefined) this.config.areaTph[k] = numOrNull(payload.areaTph[k]);
      }
    }

    if (updatedMeters.length > 0) {
      this._recordSample(nowMs, updatedMeters);
    }

    this.evaluateHealth(nowMs);
    this.lastUpdated = nowIso;

    return {
      ok: true,
      updatedCount: updatedMeters.length,
      updatedMeters,
      timestamp: nowIso
    };
  }

  _recordSample(nowMs, updatedMeters = []) {
    this.times.push(nowMs);
    if (this.times.length > HIST_MAX) this.times.shift();

    const tsIso = new Date(nowMs).toISOString();
    const shift = shiftOf(nowMs);
    const trByMsb = Object.fromEntries(this.transformers.map((tr) => [tr.msbId, tr]));

    for (const m of this.meters) {
      const t = this.tel[m.id];
      const h = this.hist[m.id];
      h.push(
        t.comm
          ? { kw: t.kw, kva: t.kva, iavg: t.iavg, pf: t.pf, thdv: t.thdv }
          : { kw: null, kva: null, iavg: null, pf: null, thdv: null }
      );
      if (h.length > HIST_MAX) h.shift();

      // Append strictly real updated meters to Historian
      if (updatedMeters.includes(m.id) && t.comm) {
        const tr = m.type === 'MSB' ? trByMsb[m.parentMsb] : null;
        const loadPct = t.kw !== null && m.ratedKw && m.ratedKw > 0 ? Math.round((t.kw / m.ratedKw) * 1000) / 10 : null;
        const trLoadPct = tr && t.kva !== null ? Math.round((t.kva / tr.kva) * 1000) / 10 : null;
        this.historian.push({
          ts: tsIso,
          tsMs: nowMs,
          shift,
          meterId: m.id,
          tag: m.tag,
          panel: m.panel,
          gw: m.gw,
          type: m.type,
          kw: t.kw,
          kva: t.kva,
          kvar: t.kvar,
          iavg: t.iavg,
          pf: t.pf,
          thdv: t.thdv,
          kwh: t.kwh,
          loadPct,
          trLoadPct
        });
        if (this.historian.length > HISTORIAN_MAX) this.historian.shift();

        // Track idle / low-load running on heavy motors (3%..25% ratedKw or very low PF while energized)
        if (/HEAVY/.test(m.type) && t.kw !== null && m.ratedKw && m.ratedKw > 0) {
          const pct = (t.kw / m.ratedKw) * 100;
          const isIdle = (pct >= 3 && pct <= 25) || (t.kw >= 1 && t.pf !== null && t.pf < 0.72);
          if (isIdle) {
            const prev = this.idleTrack[m.id];
            const sinceMs = prev ? prev.sinceMs : nowMs;
            this.idleTrack[m.id] = {
              meterId: m.id,
              tag: m.tag,
              panel: m.panel,
              name: m.name,
              sinceMs,
              lastMs: nowMs,
              idleMinutes: Math.round(((nowMs - sinceMs) / 60000) * 10) / 10,
              kw: t.kw,
              ratedKw: m.ratedKw,
              pct: Math.round(pct * 10) / 10,
              pf: t.pf
            };
          } else {
            delete this.idleTrack[m.id];
          }
        }
      }
    }

    // Real 15-min Demand & Energy accumulation ONLY when at least 1 MSB meter has real kW
    const totals = this._computeTotals();
    if (totals.linkedMsbCount > 0 && totals.kw !== null) {
      const gridKw = this.gen.active ? 0 : totals.kw;
      const gridKvar = this.gen.active ? 0 : (totals.kvar || 0);

      if (this.energy.lastIntegrateTs !== null) {
        const dtH = Math.min(0.25, Math.max(0, (nowMs - this.energy.lastIntegrateTs) / 3600000));
        this.energy[tariffBand(nowMs)] += gridKw * dtH;
        this.energy.q += gridKvar * dtH;
      }
      this.energy.lastIntegrateTs = nowMs;

      const d = this.demand;
      d.samples.push({ ts: nowMs, kw: gridKw });
      const cutoff = nowMs - DEMAND_WINDOW_MS;
      while (d.samples.length && d.samples[0].ts < cutoff) d.samples.shift();

      d.avgKw = d.samples.reduce((s, x) => s + x.kw, 0) / d.samples.length;
      const blockId = Math.floor(nowMs / DEMAND_WINDOW_MS);
      if (blockId !== d.blockId) {
        d.blockId = blockId;
        d.blockSumKw = 0;
        d.blockCount = 0;
      }
      d.blockSumKw += gridKw;
      d.blockCount += 1;

      const elapsedFraction = Math.max(0.01, Math.min(1, (nowMs % DEMAND_WINDOW_MS) / DEMAND_WINDOW_MS));
      const avgSoFar = d.blockSumKw / d.blockCount;
      d.predKw = avgSoFar * elapsedFraction + gridKw * (1 - elapsedFraction);
      d.progressPct = Math.round(elapsedFraction * 100);
      if (d.peakKw === null || d.avgKw >= d.peakKw) {
        d.peakKw = d.avgKw;
        this._capturePeakAttribution(tsIso, gridKw);
      }
    }
  }

  _capturePeakAttribution(tsIso, totalKw) {
    const contributors = this.meters
      .filter((m) => /HEAVY|MDB|MSB/.test(m.type) && m.type !== 'MSB_BRANCH' && this.tel[m.id].comm && this.tel[m.id].kw !== null && this.tel[m.id].kw > 0.5)
      .map((m) => {
        const t = this.tel[m.id];
        return {
          meterId: m.id,
          tag: m.tag,
          panel: m.panel,
          type: m.type,
          name: m.name,
          kw: Math.round(t.kw * 10) / 10,
          ratedKw: m.ratedKw,
          pct: m.ratedKw && m.ratedKw > 0 ? Math.round((t.kw / m.ratedKw) * 1000) / 10 : null,
          pf: t.pf
        };
      })
      .sort((a, b) => b.kw - a.kw);

    this.peakSnapshot = {
      capturedAt: tsIso,
      totalKw: Math.round(totalKw * 10) / 10,
      heavyTop: contributors.filter((c) => /HEAVY/.test(c.type)).slice(0, 10),
      msbTop: contributors.filter((c) => c.type === 'MSB').slice(0, 6)
    };
  }

  /**
   * Periodic maintenance tick (e.g. every 2s): checks staleness of LINKED meters ONLY,
   * retains last reading on COMM LOSS (never pushes 0 into hist), updates gateway summaries,
   * and evaluates ISA-18.2 alarms on real data.
   */
  evaluateHealth(nowMs = Date.now()) {
    const staleMs = this.config.staleTimeoutMs;
    let newlyStale = false;

    for (const m of this.meters) {
      const t = this.tel[m.id];
      if (t.linked && t.comm && t.lastUpdated) {
        const age = nowMs - Date.parse(t.lastUpdated);
        if (age > staleMs) {
          t.comm = false;
          t.status = 'STALE';
          t.lastError = `No update for ${Math.round(age / 1000)}s`;
          newlyStale = true;
        }
      }
    }

    // Push explicit null gap into hist (never 0) so sparklines/Trend break cleanly on COMM LOSS
    if (newlyStale && this.times.length > 0) {
      this.times.push(nowMs);
      if (this.times.length > HIST_MAX) this.times.shift();
      for (const m of this.meters) {
        const t = this.tel[m.id];
        const h = this.hist[m.id];
        h.push(t.comm ? { kw: t.kw, kva: t.kva, iavg: t.iavg, pf: t.pf, thdv: t.thdv } : { kw: null, kva: null, iavg: null, pf: null, thdv: null });
        if (h.length > HIST_MAX) h.shift();
      }
    }

    for (const g of this.gateways) {
      const gwMeters = this.meters.filter((m) => m.gw === g.id);
      const onlineCount = gwMeters.filter((m) => this.tel[m.id].comm).length;
      const linkedCount = gwMeters.filter((m) => this.tel[m.id].linked).length;
      g.onlineMeters = onlineCount;

      if (!g.enabled && linkedCount === 0) {
        g.status = 'UNLINKED';
      } else if (onlineCount > 0) {
        g.status = 'ONLINE';
      } else if (g.enabled && g.lastError) {
        g.status = 'OFFLINE';
      } else if (linkedCount > 0) {
        g.status = 'OFFLINE';
      }

      this._alarmCond(
        'gw-' + g.id,
        g.enabled && g.status === 'OFFLINE',
        'ALARM',
        'P1',
        g.id,
        `Mất kết nối gateway ${g.ip}:${g.port} — ${g.lastError || 'TCP timeout'}`,
        'gateway'
      );
    }

    // Evaluate electrical alarms ONLY on meters with live real data (t.comm === true)
    const trStates = this._computeTransformers();
    for (const tr of this.transformers) {
      const s = trStates[tr.id];
      const src = `${tr.id} / ${tr.msbId}`;
      if (!s.comm) continue;

      if (s.pct !== null) {
        const p1 = this._hyst('ol1-' + tr.id, s.pct, 95, 93);
        this._alarmCond(
          'ol1-' + tr.id,
          p1,
          'ALARM',
          'P1',
          src,
          `QUÁ TẢI NGHIÊM TRỌNG ${s.pct.toFixed(1)}% (${s.kva.toFixed(0)}/${tr.kva} kVA) — cần sa thải tải ưu tiên`,
          'overload'
        );
        this._alarmCond(
          'ol2-' + tr.id,
          !p1 && this._hyst('ol2-' + tr.id, s.pct, 85, 83),
          'WARN',
          'P2',
          src,
          `Tải cao ${s.pct.toFixed(1)}% (${s.kva.toFixed(0)}/${tr.kva} kVA)`,
          'overload'
        );
      }
      if (s.thdv !== null) {
        this._alarmCond(
          'thd-' + tr.id,
          s.thdv > 5,
          'ALARM',
          'P2',
          `PFR120 (${tr.msbId})`,
          `THD_V = ${s.thdv.toFixed(1)}% (>5.0%) — nguy cơ cộng hưởng dàn tụ ${tr.kvarMax} kVAr`,
          'harmonic'
        );
      }
      if (s.pf !== null && s.kw !== null && s.kw > 5) {
        this._alarmCond(
          'pf-' + tr.id,
          this._hyst('pf-' + tr.id, -s.pf, -0.895, -0.905),
          'WARN',
          'P3',
          src,
          `Cos φ thấp ${s.pf.toFixed(2)} (<0.90)`,
          'pf'
        );
      }
    }

    // Individual linked meter timeout alarms (only for meters that were linked or have binding enabled)
    for (const m of this.meters) {
      const t = this.tel[m.id];
      const gw = this.gwById[m.gw];
      const meterTimedOut = (t.linked || m.binding.enabled) && !t.comm && gw.status !== 'OFFLINE';
      this._alarmCond(
        'to-' + m.id,
        meterTimedOut,
        'WARN',
        'P3',
        m.id,
        `Mất tín hiệu / Timeout ${m.bus} ID ${m.slave} (${m.tag})${t.lastError ? ' — ' + t.lastError : ''}`,
        'comm'
      );
    }

    if (this.gen.linked && this.gen.active && this.gen.pct !== null) {
      this._alarmCond(
        'gen',
        this.gen.pct >= 75,
        'ALARM',
        'P1',
        'GEN 110 kVA / ATS',
        `Tải Bus Ưu tiên ${this.gen.pct.toFixed(1)}% — vượt ngưỡng 75%`,
        'gen'
      );
    } else {
      this._alarmCond('gen', false, 'ALARM', 'P1', 'GEN 110 kVA / ATS', '', 'gen');
    }

    if (this.demand.predKw !== null) {
      this._alarmCond(
        'md',
        this.demand.predKw > this.config.demandLimitKw * 0.97,
        'WARN',
        'P2',
        "DEMAND 15'",
        `Dự báo ${this.demand.predKw.toFixed(0)} kW so với ngưỡng ${this.config.demandLimitKw} kW`,
        'demand'
      );
    }
  }

  _computeTransformers() {
    const out = {};
    for (const tr of this.transformers) {
      const mId = msbMeterId(tr.msbId);
      const t = this.tel[mId];
      const brk = this.breakers[tr.msbId];
      const pfr = this.pfr[tr.msbId];

      let linked = t.linked;
      let comm = t.comm;
      let status = t.status;
      let kw = t.kw;
      let kva = t.kva;
      let kvar = t.kvar;
      let pf = t.pf;
      let thdv = t.thdv;
      let thdi = t.thdi;
      let derivedBottomUp = false;

      // Bottom-Up aggregation: if MSB Main is unlinked but child MSB_BRANCH meters are live, sum them cleanly
      if (!linked) {
        const branches = this.meters.filter((m) => m.type === 'MSB_BRANCH' && m.parentMsb === tr.msbId);
        const liveBranches = branches.filter((m) => this.tel[m.id].comm && this.tel[m.id].kw !== null);
        if (liveBranches.length > 0) {
          let bKw = 0;
          let bKvar = 0;
          let maxThdv = null;
          let maxThdi = null;
          for (const b of liveBranches) {
            const bt = this.tel[b.id];
            bKw += bt.kw || 0;
            bKvar += bt.kvar || 0;
            if (bt.thdv !== null) maxThdv = maxThdv === null ? bt.thdv : Math.max(maxThdv, bt.thdv);
            if (bt.thdi !== null) maxThdi = maxThdi === null ? bt.thdi : Math.max(maxThdi, bt.thdi);
          }
          const bKva = Math.hypot(bKw, bKvar);
          linked = true;
          comm = true;
          status = 'ONLINE';
          kw = Math.round(bKw * 100) / 100;
          kvar = Math.round(bKvar * 100) / 100;
          kva = Math.round(bKva * 100) / 100;
          pf = bKva > 0.01 ? Math.min(1, Math.max(0, bKw / bKva)) : null;
          thdv = maxThdv;
          thdi = maxThdi;
          derivedBottomUp = true;
        }
      }

      // GEN 110 kVA feeds Priority Bus 320A on MSB-01 independently of MSB-01 Grid ACB
      const genRun = Boolean(tr.hasGen && this.gen.linked && this.gen.active);
      const pct = comm && kva !== null ? (kva / tr.kva) * 100 : (genRun && this.gen.pct !== null ? this.gen.pct : null);
      const online = genRun ? true : (brk.state !== null ? brk.state : (comm && kw !== null ? kw > 0.1 : null));

      out[tr.id] = {
        linked: linked || genRun,
        comm: comm || genRun,
        status: genRun ? 'GEN RUN' : status,
        genRun,
        derivedBottomUp,
        online,
        breakerState: brk.state,
        kw: genRun && kw === null ? this.gen.kw : kw,
        kva: genRun && kva === null ? this.gen.kva : kva,
        kvar,
        pct,
        pf,
        thdv,
        thdi,
        stepsOn: pfr.stepsOn,
        kvarOn: pfr.kvarOn,
        pfrLinked: pfr.linked,
        pfrMode: pfr.mode,
        lastUpdated: t.lastUpdated || (genRun ? this.gen.lastUpdated : null)
      };
    }
    return out;
  }

  _computeTotals() {
    const trStates = this._computeTransformers();
    let kwSum = 0;
    let kvaSum = 0;
    let kvarSum = 0;
    let linkedMsbCount = 0;
    let kvarCompSum = 0;
    let linkedPfrCount = 0;
    let peakTr = { id: null, pct: null };

    for (const tr of this.transformers) {
      const s = trStates[tr.id];
      if (s.comm && s.kw !== null) {
        kwSum += s.kw;
        linkedMsbCount += 1;
      }
      if (s.comm && s.kva !== null) kvaSum += s.kva;
      if (s.comm && s.kvar !== null) kvarSum += s.kvar;
      if (s.pfrLinked && s.kvarOn !== null) {
        kvarCompSum += s.kvarOn;
        linkedPfrCount += 1;
      }
      if (s.comm && s.pct !== null && (peakTr.pct === null || s.pct > peakTr.pct)) {
        peakTr = { id: s.genRun ? 'GEN 110kVA' : tr.id, pct: s.pct };
      }
    }

    const onlineMeters = this.meters.filter((m) => this.tel[m.id].comm).length;
    const linkedMeters = this.meters.filter((m) => this.tel[m.id].linked).length;
    const totalKw = linkedMsbCount > 0 ? kwSum : null;
    const totalKva = linkedMsbCount > 0 ? kvaSum : null;
    const totalKvar = linkedMsbCount > 0 ? kvarSum : null;
    const totalPf = totalKw !== null && totalKva !== null && totalKva > 0.01 ? totalKw / totalKva : null;
    const totalLoadPct = totalKva !== null ? (totalKva / catalog.PLANT_META.totalTransformerKva) * 100 : null;

    return {
      kw: totalKw,
      kva: totalKva,
      kvar: totalKvar,
      pf: totalPf,
      loadPct: totalLoadPct,
      peakTr,
      kvarCompOn: linkedPfrCount > 0 ? kvarCompSum : null,
      linkedMsbCount,
      linkedMeters,
      onlineMeters,
      totalMeters: this.meters.length,
      totalControlDevices: catalog.CONTROL_DEVICES.length,
      totalModbusNodes: catalog.PLANT_META.totalModbusNodes
    };
  }

  // ---- Configuration & Operator Actions ----

  updateGatewayConfig(gwId, patch = {}) {
    const g = this.gwById[gwId];
    if (!g) return { ok: false, error: `Unknown gateway '${gwId}'` };
    if (patch.ip !== undefined) g.ip = String(patch.ip).trim();
    if (patch.port !== undefined && Number.isFinite(Number(patch.port))) g.port = Number(patch.port);
    if (patch.pollMs !== undefined && Number.isFinite(Number(patch.pollMs))) g.pollMs = Math.max(500, Number(patch.pollMs));
    if (patch.enabled !== undefined) {
      g.enabled = Boolean(patch.enabled);
      g.status = g.enabled ? (g.onlineMeters > 0 ? 'ONLINE' : 'OFFLINE') : 'UNLINKED';
      if (!g.enabled) g.lastError = null;
    }
    this.addEvent(g.id, `Cập nhật cấu hình Gateway: ${g.ip}:${g.port} (${g.enabled ? 'BẬT Polling' : 'TẮT Polling'})`);
    this.evaluateHealth();
    return { ok: true, gateway: { ...g } };
  }

  recordGatewayPollResult(gwId, ok, errorMsg = null) {
    const g = this.gwById[gwId];
    if (!g) return;
    g.lastPollAt = new Date().toISOString();
    if (ok) {
      g.lastError = null;
      g.status = 'ONLINE';
    } else {
      g.lastError = errorMsg || 'Modbus TCP poll error';
      g.status = 'OFFLINE';
    }
    this.evaluateHealth();
  }

  updateMeterBinding(meterId, patch = {}) {
    const m = this.meterById[meterId];
    if (!m) return { ok: false, error: `Unknown meter '${meterId}'` };
    if (patch.enabled !== undefined) m.binding.enabled = Boolean(patch.enabled);
    if (patch.protocol && ['modbus-tcp', 'mqtt', 'rest'].includes(patch.protocol)) m.binding.protocol = patch.protocol;
    if (patch.gw && this.gwById[patch.gw]) { m.binding.gw = patch.gw; m.gw = patch.gw; }
    if (patch.bus !== undefined) { m.binding.bus = String(patch.bus).trim(); m.bus = m.binding.bus; }
    if (patch.slave !== undefined && Number.isFinite(Number(patch.slave))) { m.binding.slave = Number(patch.slave); m.slave = m.binding.slave; }
    if (patch.mqttTopic !== undefined) m.binding.mqttTopic = String(patch.mqttTopic).trim();
    if (patch.registerOffset !== undefined && Number.isFinite(Number(patch.registerOffset))) m.binding.registerOffset = Number(patch.registerOffset);
    if (patch.scaleKw !== undefined && Number.isFinite(Number(patch.scaleKw))) m.binding.scaleKw = Number(patch.scaleKw);

    this.addEvent(m.id, `Cập nhật liên kết nguồn (${m.binding.protocol}, ${m.gw}/${m.bus} #${m.slave}, ${m.binding.enabled ? 'ENABLED' : 'DISABLED'})`);
    return { ok: true, meter: { id: m.id, binding: { ...m.binding } } };
  }

  bulkGatewayBinding(gwId, enabled) {
    const en = Boolean(enabled);
    const targets = gwId === 'ALL' ? this.gateways : [this.gwById[gwId]].filter(Boolean);
    if (targets.length === 0) return { ok: false, error: `Unknown gateway '${gwId}'` };
    let meterCount = 0;
    for (const g of targets) {
      g.enabled = en;
      g.status = en ? (g.onlineMeters > 0 ? 'ONLINE' : 'OFFLINE') : 'UNLINKED';
      if (!en) g.lastError = null;
      for (const m of this.meters) {
        if (m.gw === g.id) {
          m.binding.enabled = en;
          meterCount += 1;
        }
      }
    }
    this.addEvent(
      gwId === 'ALL' ? 'ALL GATEWAYS' : gwId,
      `${en ? 'BẬT' : 'TẮT'} đồng loạt Polling Modbus cho ${targets.length} Gateway & ${meterCount} đồng hồ`
    );
    this.evaluateHealth();
    return { ok: true, gwId, enabled: en, gatewayCount: targets.length, meterCount };
  }

  setSatVerification(meterId, data) {
    const m = this.meterById[meterId];
    if (!m) return { ok: false, error: `Unknown meter '${meterId}'` };
    if (!data) {
      delete this.sat[meterId];
      Object.assign(m, this.originalMeters[meterId]);
      this.addEvent(meterId, 'Hủy chốt SAT, trở về dữ liệu hồ sơ gốc');
      return { ok: true, meterId, sat: null };
    }
    const ct = String(data.ct || '').trim();
    const ratedKw = Number(data.ratedKw);
    const by = String(data.by || '').trim();
    if (!ct || !Number.isFinite(ratedKw) || ratedKw < 0 || (!m.isSpare && ratedKw <= 0) || !by) {
      return { ok: false, error: 'Cần nhập đủ tỷ số CT, công suất (>0) và người xác minh.' };
    }
    const rec = {
      ct,
      ratedKw,
      by,
      note: String(data.note || '').trim(),
      date: new Date().toLocaleString('vi-VN')
    };
    this.sat[meterId] = rec;
    m.ct = ct;
    m.ratedKw = ratedKw;
    m.integrity = 'A';
    this.addEvent(meterId, `Chốt SAT thực địa: CT ${ct}, ${ratedKw} kW — ${by}`);
    return { ok: true, meterId, sat: rec };
  }

  operateBreakerSbo(msbId, targetState, reason, operator = 'Kỹ sư') {
    if (!this.breakers[msbId]) return { ok: false, error: `Unknown MSB '${msbId}'` };
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) return { ok: false, error: 'Lý do thao tác SBO là bắt buộc.' };
    const next = Boolean(targetState);
    this.breakers[msbId] = { state: next, source: 'SBO_OPERATOR', updatedAt: new Date().toISOString() };
    this.addEvent(msbId, `${operator} thao tác ${next ? 'ĐÓNG' : 'CẮT'} ACB (SBO). Lý do: ${cleanReason}`);
    return { ok: true, msbId, state: next };
  }

  updateShedPlan(patch = {}) {
    if (patch.reset) {
      for (const s of catalog.SHEDS) this.shedPlan[s.id] = false;
      this.pfPlanTarget = 0.85;
      this.addEvent('MSB-05', 'Đặt lại kế hoạch sa thải tải & mục tiêu cos φ');
      return { ok: true, shedPlan: { ...this.shedPlan }, pfPlanTarget: this.pfPlanTarget };
    }
    if (patch.shedId && Object.prototype.hasOwnProperty.call(this.shedPlan, patch.shedId)) {
      this.shedPlan[patch.shedId] = Boolean(patch.shed);
      this.addEvent('MSB-05 / ' + patch.shedId, this.shedPlan[patch.shedId] ? 'Đánh dấu sa thải trong kế hoạch' : 'Bỏ sa thải trong kế hoạch');
    }
    if (patch.pfPlanTarget !== undefined && Number.isFinite(Number(patch.pfPlanTarget))) {
      this.pfPlanTarget = Math.min(0.98, Math.max(0.85, Number(patch.pfPlanTarget)));
    }
    return { ok: true, shedPlan: { ...this.shedPlan }, pfPlanTarget: this.pfPlanTarget };
  }

  updateConfig(patch = {}) {
    if (patch.demandLimitKw !== undefined && Number(patch.demandLimitKw) > 0) {
      this.config.demandLimitKw = Number(patch.demandLimitKw);
    }
    if (patch.staleTimeoutMs !== undefined && Number(patch.staleTimeoutMs) >= 2000) {
      this.config.staleTimeoutMs = Number(patch.staleTimeoutMs);
    }
    if (patch.tph !== undefined) {
      this.config.tph = numOrNull(patch.tph);
    }
    if (patch.tariff && typeof patch.tariff === 'object') {
      const preset = patch.tariff.preset || this.config.tariff.preset;
      if (catalog.TARIFFS[preset]) {
        this.config.tariff = { preset, ...catalog.TARIFFS[preset] };
      } else {
        this.config.tariff = {
          preset: 'custom',
          low: Number(patch.tariff.low ?? this.config.tariff.low),
          norm: Number(patch.tariff.norm ?? this.config.tariff.norm),
          high: Number(patch.tariff.high ?? this.config.tariff.high)
        };
      }
    }
    this.addEvent('CONFIG', 'Cập nhật cấu hình Demand / Biểu giá / Sản lượng');
    return { ok: true, config: this.config };
  }

  updateChecklist(patch = {}) {
    if (patch.reset) {
      this.checklist = {};
      return { ok: true, checklist: {} };
    }
    if (patch.id) {
      this.checklist[patch.id] = Boolean(patch.done);
    }
    return { ok: true, checklist: { ...this.checklist } };
  }

  exportMasterCsv() {
    const head = [
      'PMS_Asset_ID', 'Asset_Code', 'PLC_System', 'Cap_Do', 'Tu_Dien', 'Lo_Feeder', 'Tag_Thiet_Bi', 'Ten_Thiet_Bi', 'Model',
      'Muc_Du_Lieu', 'Cong_Suat_Dat_kW', 'kW_Thuc', 'Dong_A', 'PF', 'THD_V_%',
      'Ty_So_CT', 'Cau_Dau_RS485', 'Gateway', 'Bus', 'Slave_ID', 'Protocol',
      'Trang_Thai_Nguon', 'Ghi_Chu_Mau_Thuan', 'Da_Xac_Minh_SAT'
    ];
    const rows = this.meters.map((m) => {
      const t = this.tel[m.id];
      return [
        m.id, m.assetCode || '', m.plc || '', m.type, m.panel, m.feeder, m.tag, m.name, m.model,
        m.integrity, m.ratedKw !== null && m.ratedKw !== undefined ? m.ratedKw : 'SAT',
        t.kw !== null ? t.kw.toFixed(1) : '',
        t.ia !== null ? t.ia.toFixed(1) : '',
        t.pf !== null ? t.pf.toFixed(2) : '',
        t.thdv !== null ? t.thdv.toFixed(1) : '',
        m.ct, m.terminal, m.gw, m.bus, m.slave, m.binding.protocol,
        t.status, m.conflict, this.sat[m.id] ? 'YES' : ''
      ];
    });
    return '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  exportSatCsv() {
    const head = ['PMS_Asset_ID', 'Asset_Code', 'Tag', 'Tu_Dien', 'CT_Ho_So', 'kW_Ho_So', 'CT_Thuc_Dia', 'kW_Thuc_Dia', 'Nguoi_Xac_Minh', 'Thoi_Gian', 'Ghi_Chu', 'Trang_Thai', 'Mau_Thuan_Goc'];
    const rows = this.meters
      .filter((m) => this.originalMeters[m.id].integrity === 'D')
      .map((m) => {
        const s = this.sat[m.id] || {};
        const o = this.originalMeters[m.id];
        return [
          m.id, m.assetCode || '', m.tag, m.panel, o.ct, o.ratedKw !== null && o.ratedKw !== undefined ? o.ratedKw : 'SAT',
          s.ct || '', s.ratedKw !== undefined ? s.ratedKw : '', s.by || '', s.date || '', s.note || '',
          s.ct ? '[A] Đã xác minh SAT' : '[D] Cần chốt', m.conflict
        ];
      });
    return '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  queryHistorian(params = {}) {
    const fromMs = params.from ? Date.parse(params.from) : null;
    const toMs = params.to ? Date.parse(params.to) : null;
    const shift = params.shift && params.shift !== 'ALL' ? String(params.shift).toUpperCase() : null;
    const panel = params.panel && params.panel !== 'ALL' ? String(params.panel) : null;
    const meterId = params.meterId && params.meterId !== 'ALL' ? String(params.meterId) : null;
    const anomaly = params.anomaly && params.anomaly !== 'NONE' ? String(params.anomaly).toUpperCase() : null;
    const limit = Math.min(500, Math.max(10, Number(params.limit) || 200));

    const matchAnomaly = (r) => {
      if (!anomaly) return true;
      if (anomaly === 'TR_OVER_85') return r.trLoadPct !== null && r.trLoadPct >= 85;
      if (anomaly === 'TR_OVER_95') return r.trLoadPct !== null && r.trLoadPct >= 95;
      if (anomaly === 'THD_OVER_5') return r.thdv !== null && r.thdv > 5;
      if (anomaly === 'PF_UNDER_90') return r.pf !== null && r.kw !== null && r.kw > 1 && r.pf < 0.9;
      if (anomaly === 'LOAD_OVER_90') return r.loadPct !== null && r.loadPct >= 90;
      return true;
    };

    const flagRow = (r) => {
      const flags = [];
      if (r.trLoadPct !== null && r.trLoadPct >= 95) flags.push('TR>=95%');
      else if (r.trLoadPct !== null && r.trLoadPct >= 85) flags.push('TR>=85%');
      if (r.thdv !== null && r.thdv > 5) flags.push('THD>5%');
      if (r.pf !== null && r.kw !== null && r.kw > 1 && r.pf < 0.9) flags.push('PF<0.90');
      if (r.loadPct !== null && r.loadPct >= 90 && r.type !== 'MSB') flags.push('LOAD>=90%');
      return flags.join(', ');
    };

    const matched = this.historian.filter((r) => {
      if (fromMs && Number.isFinite(fromMs) && r.tsMs < fromMs) return false;
      if (toMs && Number.isFinite(toMs) && r.tsMs > toMs) return false;
      if (shift && r.shift !== shift) return false;
      if (panel === 'MSB' && !r.panel.startsWith('MSB')) return false;
      if (panel && panel !== 'MSB' && r.panel !== panel) return false;
      if (meterId && r.meterId !== meterId) return false;
      return matchAnomaly(r);
    });

    const kws = matched.map((r) => r.kw).filter((v) => v !== null).sort((a, b) => a - b);
    const kvas = matched.map((r) => r.kva).filter((v) => v !== null);
    const pfs = matched.map((r) => r.pf).filter((v) => v !== null);
    const thds = matched.map((r) => r.thdv).filter((v) => v !== null);

    // Estimate kWh from sequential timestamps per meter (strictly from real records)
    let estKwh = null;
    let exceedanceMs = 0;
    const byMeter = {};
    for (const r of matched) {
      if (!byMeter[r.meterId]) byMeter[r.meterId] = [];
      byMeter[r.meterId].push(r);
    }
    let kwhSum = 0;
    let hasDelta = false;
    for (const rows of Object.values(byMeter)) {
      if (rows.length >= 2) {
        const firstKwh = rows.find((x) => x.kwh !== null)?.kwh;
        const lastKwh = [...rows].reverse().find((x) => x.kwh !== null)?.kwh;
        if (firstKwh !== undefined && lastKwh !== undefined && lastKwh >= firstKwh) {
          kwhSum += lastKwh - firstKwh;
          hasDelta = true;
        } else {
          for (let i = 1; i < rows.length; i++) {
            const dtMs = Math.min(900000, Math.max(0, rows[i].tsMs - rows[i - 1].tsMs));
            if (rows[i].kw !== null && dtMs > 0) {
              kwhSum += (rows[i].kw * dtMs) / 3600000;
              hasDelta = true;
            }
          }
        }
        for (let i = 1; i < rows.length; i++) {
          if (flagRow(rows[i])) {
            exceedanceMs += Math.min(900000, Math.max(0, rows[i].tsMs - rows[i - 1].tsMs));
          }
        }
      }
    }
    if (hasDelta) estKwh = Math.round(kwhSum * 100) / 100;

    const p95Idx = kws.length ? Math.min(kws.length - 1, Math.floor(kws.length * 0.95)) : -1;
    const stats = {
      totalStored: this.historian.length,
      matchCount: matched.length,
      kwMin: kws.length ? Math.round(kws[0] * 10) / 10 : null,
      kwAvg: kws.length ? Math.round((kws.reduce((s, v) => s + v, 0) / kws.length) * 10) / 10 : null,
      kwMax: kws.length ? Math.round(kws[kws.length - 1] * 10) / 10 : null,
      kwP95: p95Idx >= 0 ? Math.round(kws[p95Idx] * 10) / 10 : null,
      kvaMax: kvas.length ? Math.round(Math.max(...kvas) * 10) / 10 : null,
      pfAvg: pfs.length ? Math.round((pfs.reduce((s, v) => s + v, 0) / pfs.length) * 1000) / 1000 : null,
      thdvMax: thds.length ? Math.round(Math.max(...thds) * 100) / 100 : null,
      estKwh,
      exceedanceMinutes: Math.round((exceedanceMs / 60000) * 10) / 10
    };

    const events = this.alarms
      .filter((a) => {
        const aMs = a.ts ? Date.parse(a.ts) : null;
        if (fromMs && Number.isFinite(fromMs) && aMs && aMs < fromMs) return false;
        if (toMs && Number.isFinite(toMs) && aMs && aMs > toMs) return false;
        if (meterId && !String(a.source || '').includes(meterId) && !String(a.message || '').includes(meterId)) return false;
        if (panel && panel !== 'ALL' && panel !== 'MSB' && !String(a.source || '').includes(panel) && !String(a.message || '').includes(panel)) return false;
        return true;
      })
      .slice(0, 80);

    return {
      query: { from: params.from || null, to: params.to || null, shift: shift || 'ALL', panel: panel || 'ALL', meterId: meterId || 'ALL', anomaly: anomaly || 'NONE' },
      stats,
      rows: matched.slice(-limit).reverse().map((r) => ({ ...r, flag: flagRow(r) })),
      chartSeries: matched.slice(-240).map((r) => ({ ts: r.ts, tag: r.tag, kw: r.kw, pf: r.pf, thdv: r.thdv, loadPct: r.trLoadPct ?? r.loadPct })),
      events
    };
  }

  exportHistorianCsv(params = {}) {
    const res = this.queryHistorian({ ...params, limit: HISTORIAN_MAX });
    const head = ['Timestamp', 'Ca_Truc', 'PMS_Asset_ID', 'Tag', 'Tu_Dien', 'Gateway', 'kW', 'kVA', 'I_Avg_A', 'PF', 'THD_V_%', 'kWh', 'Tai_%', 'MBA_%', 'Co_Bat_Thuong'];
    const rows = res.rows.map((r) => [
      r.ts, r.shift, r.meterId, r.tag, r.panel, r.gw,
      r.kw !== null ? r.kw.toFixed(2) : '',
      r.kva !== null ? r.kva.toFixed(2) : '',
      r.iavg !== null ? r.iavg.toFixed(1) : '',
      r.pf !== null ? r.pf.toFixed(3) : '',
      r.thdv !== null ? r.thdv.toFixed(2) : '',
      r.kwh !== null ? r.kwh.toFixed(2) : '',
      r.loadPct !== null ? r.loadPct.toFixed(1) : '',
      r.trLoadPct !== null ? r.trLoadPct.toFixed(1) : '',
      r.flag || ''
    ]);
    return '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  exportDowntimeBm01Csv(params = {}) {
    const fromMs = params.from ? Date.parse(params.from) : null;
    const toMs = params.to ? Date.parse(params.to) : null;
    const head = [
      'Ma_Phieu', 'Ngay', 'Gio_Bat_Dau', 'Gio_Ket_Thuc', 'Thoi_Luong_Phut', 'Ca_Truc',
      'Khu_Vuc_Tu', 'Ma_Thiet_Bi', 'Muc_Do', 'Phan_Loai', 'Mo_Ta_Su_Co',
      'Nguyen_Nhan_Goc', 'Hanh_Dong_Khac_Phuc', 'Nguoi_Ghi_Nhan',
      'Trang_Thai_XN', 'Ghi_Chu_SOP', 'Nguon_He_Thong'
    ];
    const items = this.alarms.filter((a) => {
      const ms = a.ts ? Date.parse(a.ts) : null;
      if (fromMs && Number.isFinite(fromMs) && ms && ms < fromMs) return false;
      if (toMs && Number.isFinite(toMs) && ms && ms > toMs) return false;
      return true;
    });
    const rows = items.map((a) => {
      const dt = a.ts ? new Date(a.ts) : new Date();
      const dateStr = dt.toISOString().slice(0, 10);
      const sopText = a.sop && catalog.SOP[a.sop] ? catalog.SOP[a.sop].join(' | ') : '';
      return [
        `BM-TV-DT-01-${String(a.id).padStart(4, '0')}`,
        dateStr,
        a.time || '',
        a.rtn || (a.active ? 'Đang diễn ra' : a.time || ''),
        '',
        shiftOf(dt.getTime()),
        a.source || '',
        a.key || a.source || '',
        a.pri || 'EVT',
        a.sev || 'INTERLOCK',
        a.message || '',
        '',
        '',
        'TFG PMS SCADA',
        a.ack ? 'Đã xác nhận' : 'Chưa xác nhận',
        sopText,
        'Node-RED PMS Source'
      ];
    });
    return '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  getAnalytics() {
    // 1. Shift comparison from real MSB historian samples
    const shiftComparison = ['CA1', 'CA2', 'CA3'].map((sh) => {
      const msbRows = this.historian.filter((r) => r.shift === sh && r.type === 'MSB' && r.kw !== null);
      if (msbRows.length === 0) {
        return { shift: sh, label: sh === 'CA1' ? 'Ca 1 (06:00–14:00)' : sh === 'CA2' ? 'Ca 2 (14:00–22:00)' : 'Ca 3 (22:00–06:00)', samples: 0, avgKw: null, maxKw: null, loadFactor: null };
      }
      // Group by timestamp to compute total plant kW per tick
      const byTs = {};
      for (const r of msbRows) byTs[r.ts] = (byTs[r.ts] || 0) + r.kw;
      const vals = Object.values(byTs);
      const avgKw = vals.reduce((s, v) => s + v, 0) / vals.length;
      const maxKw = Math.max(...vals);
      return {
        shift: sh,
        label: sh === 'CA1' ? 'Ca 1 (06:00–14:00)' : sh === 'CA2' ? 'Ca 2 (14:00–22:00)' : 'Ca 3 (22:00–06:00)',
        samples: vals.length,
        avgKw: Math.round(avgKw * 10) / 10,
        maxKw: Math.round(maxKw * 10) / 10,
        loadFactor: maxKw > 0 ? Math.round((avgKw / maxKw) * 1000) / 10 : null
      };
    });

    // 2. Tower 1 (TR.1 + TR.2) vs Tower 2 (TR.3 + TR.4) live comparison
    const tr = this._computeTransformers();
    const sumPair = (ids) => {
      const live = ids.map((id) => tr[id]).filter((s) => s && s.comm && s.kw !== null);
      if (live.length === 0) return { linkedCount: 0, kw: null, kva: null, avgPf: null };
      const kw = live.reduce((a, b) => a + b.kw, 0);
      const kva = live.reduce((a, b) => a + (b.kva || b.kw), 0);
      return {
        linkedCount: live.length,
        kw: Math.round(kw * 10) / 10,
        kva: Math.round(kva * 10) / 10,
        avgPf: kva > 0 ? Math.round((kw / kva) * 1000) / 1000 : null
      };
    };
    const towerComparison = {
      tw1: sumPair(['TR.1', 'TR.2']),
      tw2: sumPair(['TR.3', 'TR.4']),
      siloAndKiosk: sumPair(['TR-5', 'TR-6'])
    };

    // 3. Peak Demand Attribution (from peakSnapshot or current live heavy contributors)
    const liveHeavy = this.meters
      .filter((m) => /HEAVY/.test(m.type) && this.tel[m.id].comm && this.tel[m.id].kw !== null)
      .map((m) => ({
        meterId: m.id, tag: m.tag, panel: m.panel, name: m.name,
        kw: Math.round(this.tel[m.id].kw * 10) / 10,
        ratedKw: m.ratedKw,
        pct: m.ratedKw && m.ratedKw > 0 ? Math.round((this.tel[m.id].kw / m.ratedKw) * 1000) / 10 : null,
        pf: this.tel[m.id].pf
      }))
      .sort((a, b) => b.kw - a.kw);

    // 4. Idle heavy motor waste candidates
    const idleMotors = Object.values(this.idleTrack).sort((a, b) => b.idleMinutes - a.idleMinutes);

    // 5. Real kWh & ΔP reconciliation directly from MSB-xx F-1 branch meter vs MDB Main meter
    const pairs = [
      ['MSB-01 F-1 → MDB3 Main', 'PMS-MSB01-F01', 'PMS-TW1-MDB3-M00'],
      ['MSB-02 F-1 → MDB2 Main', 'PMS-MSB02-F01', 'PMS-TW1-MDB2-M00'],
      ['MSB-03 F-1 → MDB2-TW2 Main', 'PMS-MSB03-F01', 'PMS-TW2-MDB2-M00'],
      ['MSB-04 F-1 → MDB3-TW2 Main', 'PMS-MSB04-F01', 'PMS-TW2-MDB3-M00'],
      ['MSB-05 F-1 → MDB1 Main', 'PMS-MSB05-F01', 'PMS-TW1-MDB1-M00']
    ];
    const kwhReconciliation = pairs.map(([route, aId, bId]) => {
      const a = this.tel[aId], b = this.tel[bId];
      if (!a.comm || !b.comm || a.kwh === null || b.kwh === null) {
        return { route, msbKwh: a.kwh, mdbKwh: b.kwh, diffKwh: null, diffPct: null, status: 'WAITING' };
      }
      const diff = a.kwh - b.kwh;
      const pct = a.kwh > 0 ? Math.abs(diff) / a.kwh * 100 : 0;
      return {
        route,
        msbKwh: Math.round(a.kwh * 10) / 10,
        mdbKwh: Math.round(b.kwh * 10) / 10,
        diffKwh: Math.round(diff * 10) / 10,
        diffPct: Math.round(pct * 100) / 100,
        status: pct > 3 ? 'CHECK' : 'OK'
      };
    });

    return {
      timestamp: new Date().toISOString(),
      historianSamples: this.historian.length,
      shiftComparison,
      towerComparison,
      peakAttribution: this.peakSnapshot,
      liveTopHeavy: liveHeavy.slice(0, 10),
      idleMotors,
      kwhReconciliation
    };
  }

  getSnapshot() {
    const trStates = this._computeTransformers();
    const totals = this._computeTotals();
    return {
      mode: 'SOURCE_LIVE',
      buildVersion: this.buildVersion,
      timestamp: new Date().toISOString(),
      lastIngestAt: this.lastUpdated,
      historianCount: this.historian.length,
      plant: catalog.PLANT_META,
      config: this.config,
      totals,
      transformers: this.transformers,
      sldDefects: catalog.SLD_DEFECTS,
      originalMeters: this.originalMeters,
      meters: this.meters,
      controlDevices: catalog.CONTROL_DEVICES,
      gateways: this.gateways,
      sheds: catalog.SHEDS,
      shedPlan: { ...this.shedPlan },
      pfPlanTarget: this.pfPlanTarget,
      sop: catalog.SOP,
      checklistData: catalog.CHECKLIST_DATA,
      checklist: { ...this.checklist },
      sat: { ...this.sat },
      registers: catalog.PM2230_REGISTERS,
      trStates,
      tel: this.tel,
      hist: this.hist,
      times: this.times,
      breakers: this.breakers,
      branchBreakers: this.branchBreakers,
      pfr: this.pfr,
      gen: this.gen,
      demand: {
        limitKw: this.config.demandLimitKw,
        avgKw: this.demand.avgKw,
        predKw: this.demand.predKw,
        peakKw: this.demand.peakKw,
        progressPct: this.demand.progressPct
      },
      energy: { ...this.energy },
      alarms: this.alarms,
      alarmRev: this.alarmRev
    };
  }
}

module.exports = {
  TfgPmsSourceEngine,
  PmsEngine: TfgPmsSourceEngine, // Backward-compatible alias
  msbMeterId
};
