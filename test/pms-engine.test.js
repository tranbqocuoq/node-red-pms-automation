'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PmsEngine } = require('../lib/pms-engine');

test('PmsEngine initializes in GRID_NORMAL with all 3 MDB panels energized', () => {
  const engine = new PmsEngine({}, { deterministic: true });
  const snap = engine.step(1);

  assert.equal(snap.ats.state, 'GRID_NORMAL');
  assert.equal(snap.ats.activeSource, 'GRID');
  assert.equal(snap.grid.breaker, 'CLOSED');
  assert.equal(snap.generator.breaker, 'OPEN');
  assert.equal(snap.panels.length, 3);
  assert.ok(snap.summary.totalKw > 800 && snap.summary.totalKw < 1050);
  assert.equal(snap.loadShedding.stage, 0);
  assert.equal(snap.summary.activeAlarmCount, 0);
});

test('Peak overload triggers 3-stage priority load shedding (MDB3 first) and auto-restores when normal', () => {
  const engine = new PmsEngine({ PMS_DEMAND_LIMIT_KW: '1200' }, { deterministic: true });
  engine.step(1);

  engine.setScenario('peak_overload');
  let snap;
  for (let i = 0; i < 6; i++) {
    snap = engine.step(1);
  }

  assert.ok(snap.loadShedding.stage >= 1, 'Expected at least Stage 1 load shedding during peak overload');
  assert.ok(snap.loadShedding.shedPanels.includes('MDB3'), 'MDB3 (Priority 3) must shed first');
  assert.equal(snap.panels.find((p) => p.id === 'MDB3').breaker, 'SHED');
  assert.ok(snap.summary.totalKw <= 1200, `Total load ${snap.summary.totalKw} kW should drop under 1200 kW limit`);

  // Return to normal -> auto-restore after hysteresis ticks
  engine.setScenario('normal');
  for (let i = 0; i < 12; i++) {
    snap = engine.step(1);
  }

  assert.equal(snap.loadShedding.stage, 0, 'All shed panels should auto-restore when demand returns to normal');
  assert.equal(snap.panels.find((p) => p.id === 'MDB3').breaker, 'CLOSED');
});

test('Utility grid failure triggers open-transition ATS -> GEN-01 auto-start -> transfer -> return to grid', () => {
  const engine = new PmsEngine({}, { deterministic: true });
  engine.step(1);

  engine.setScenario('grid_failure');
  let snap;
  for (let i = 0; i < 10; i++) {
    snap = engine.step(1);
    // Hard safety interlock must hold on every single tick!
    assert.ok(
      !(snap.grid.breaker === 'CLOSED' && snap.generator.breaker === 'CLOSED'),
      'Safety interlock violated: GRID and GEN breakers closed simultaneously'
    );
  }

  assert.equal(snap.ats.state, 'GEN_ONLINE');
  assert.equal(snap.ats.activeSource, 'GEN');
  assert.equal(snap.grid.breaker, 'OPEN');
  assert.equal(snap.generator.breaker, 'CLOSED');
  assert.equal(snap.generator.state, 'RUNNING');
  assert.ok(snap.alarms.some((a) => a.code === 'GRID_LOSS'));

  // Grid returns -> ATS transfers back to GRID and GEN-01 cools down to STANDBY
  engine.setScenario('normal');
  for (let i = 0; i < 12; i++) {
    snap = engine.step(1);
    assert.ok(!(snap.grid.breaker === 'CLOSED' && snap.generator.breaker === 'CLOSED'));
  }

  assert.equal(snap.ats.state, 'GRID_NORMAL');
  assert.equal(snap.ats.activeSource, 'GRID');
  assert.equal(snap.grid.breaker, 'CLOSED');
  assert.equal(snap.generator.breaker, 'OPEN');
  assert.equal(snap.generator.state, 'STANDBY');
});

test('Hardware interlock rejects closing ACB-GEN while ACB-GRID is closed', () => {
  const engine = new PmsEngine({}, { deterministic: true });
  engine.step(1);

  const res = engine.controlBreaker('GEN', 'CLOSE');
  assert.equal(res.ok, false);
  assert.equal(res.interlockBlocked, true);
  assert.equal(engine.generator.breaker, 'OPEN');
  assert.ok(engine.getSnapshot().alarms.some((a) => a.code === 'INTERLOCK_BLOCKED'));
});

test('Low Power Factor scenario drives Capacitor Bank to step up and recover PF', () => {
  const engine = new PmsEngine({ PMS_PF_TARGET: '0.92' }, { deterministic: true });
  engine.step(1);
  const initialSteps = engine.capBank.activeSteps;

  engine.setScenario('low_pf');
  let snap;
  for (let i = 0; i < 10; i++) {
    snap = engine.step(1);
  }

  assert.ok(snap.capBank.activeSteps > initialSteps, 'Capacitor bank should step up under low PF');
  assert.equal(snap.capBank.compensatedKvar, snap.capBank.activeSteps * 50);
});

test('Alarm acknowledgement and CSV export work accurately', () => {
  const engine = new PmsEngine({}, { deterministic: true });
  engine.setScenario('voltage_sag');
  engine.step(1);

  const beforeAck = engine.getAlarms();
  assert.ok(beforeAck.active.some((a) => a.code === 'VOLTAGE_SAG'));
  assert.ok(beforeAck.active.some((a) => a.code === 'PHASE_IMBALANCE'));

  const ackRes = engine.acknowledgeAlarms();
  assert.ok(ackRes.acknowledgedCount >= 2);
  assert.equal(engine.getSnapshot().summary.unackedAlarmCount, 0);

  const csv = engine.exportCsv();
  assert.ok(csv.startsWith('timestamp,active_source,total_kw,'));
  assert.ok(csv.trim().split('\n').length >= 2);
});
