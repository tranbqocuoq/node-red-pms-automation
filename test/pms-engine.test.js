'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('../lib/tfg-catalog');
const { TfgPmsSourceEngine } = require('../lib/pms-engine');

test('Single Source of Truth invariants: 71 energy meters + 19 control devices = 90 Modbus nodes, 74 cap steps (7,410 kVAr), 16,060 kVA', () => {
  assert.equal(catalog.PLANT_META.installedKw, 14831.4);
  assert.equal(catalog.PLANT_META.totalTransformerKva, 16060);
  assert.equal(catalog.PLANT_META.totalCapacitorKvar, 7410);
  assert.equal(catalog.PLANT_META.totalCapacitorSteps, 74);
  assert.equal(catalog.PLANT_META.totalEnergyMeters, 71);
  assert.equal(catalog.PLANT_META.totalControlDevices, 19);
  assert.equal(catalog.PLANT_META.totalModbusNodes, 90);

  assert.equal(catalog.TRANSFORMERS.length, 6);
  assert.equal(catalog.TRANSFORMERS.reduce((s, t) => s + t.kva, 0), 16060);
  assert.equal(catalog.TRANSFORMERS.reduce((s, t) => s + t.capSteps.length, 0), 74);
  assert.equal(catalog.TRANSFORMERS.reduce((s, t) => s + t.capSteps.reduce((a, b) => a + b, 0), 0), 7410);
  assert.deepEqual(catalog.TRANSFORMERS.map((t) => t.capSteps.length), [16, 13, 12, 13, 12, 8]);

  assert.equal(catalog.METERS.length, 71);
  assert.equal(catalog.CONTROL_DEVICES.length, 19);
  assert.equal(catalog.GATEWAYS.reduce((s, g) => s + g.nodes, 0), 90);

  const byType = {};
  for (const m of catalog.METERS) byType[m.type] = (byType[m.type] || 0) + 1;
  assert.deepEqual(byType, { MSB: 6, MSB_BRANCH: 36, MDB: 5, HEAVY: 14, TW2_HEAVY: 10 });

  const brCounts = {};
  for (const m of catalog.METERS.filter((x) => x.type === 'MSB_BRANCH')) {
    brCounts[m.parentMsb] = (brCounts[m.parentMsb] || 0) + 1;
  }
  assert.deepEqual(brCounts, {
    'MSB-01': 14,
    'MSB-02': 2,
    'MSB-03': 2,
    'MSB-04': 2,
    'MSB-05': 10,
    'MSB-06': 6
  });

  // Unconfirmed MSB-01 branch nameplate kW must stay null (not fabricated)
  assert.equal(catalog.METERS.find((m) => m.id === 'PMS-MSB01-F02').ratedKw, null);
  assert.equal(catalog.METERS.find((m) => m.id === 'PMS-MSB01-F08').ratedKw, null);
  assert.equal(catalog.METERS.find((m) => m.id === 'PMS-MSB01-F08').defectCode, '#37');
});

test('All 71 TFG meters start UNLINKED with strictly null telemetry (zero fabricated values)', () => {
  const engine = new TfgPmsSourceEngine({});
  const snap = engine.getSnapshot();

  assert.equal(snap.mode, 'SOURCE_LIVE');
  assert.equal(snap.transformers.length, 6);
  assert.equal(snap.meters.length, 71);
  assert.equal(snap.controlDevices.length, 19);
  assert.equal(snap.gateways.length, 5);
  assert.equal(snap.totals.onlineMeters, 0);
  assert.equal(snap.totals.linkedMeters, 0);
  assert.equal(snap.totals.totalModbusNodes, 90);
  assert.equal(snap.totals.kw, null);
  assert.equal(snap.totals.kva, null);
  assert.equal(snap.totals.pf, null);
  assert.equal(snap.demand.avgKw, null);
  assert.equal(snap.demand.predKw, null);

  for (const m of snap.meters) {
    const t = snap.tel[m.id];
    assert.equal(t.linked, false, `${m.id} must start unlinked`);
    assert.equal(t.status, 'UNLINKED');
    assert.equal(t.kw, null, `${m.id}.kw must be null`);
    assert.equal(t.pf, null, `${m.id}.pf must be null`);
    assert.equal(t.ia, null, `${m.id}.ia must be null`);
    assert.equal(t.kwh, null, `${m.id}.kwh must be null`);
  }

  // No false active alarms when unlinked
  assert.equal(snap.alarms.filter((a) => a.active).length, 0);
});

test('Ingesting real data for 1 meter updates ONLY that meter and triggers ISA-18.2 P1 overload alarm on TR-5', () => {
  const engine = new TfgPmsSourceEngine({});
  const res = engine.ingestTelemetry({
    source: 'gw-pms-04-modbus',
    meters: {
      'PMS-MSB05-M00': {
        kw: 1860,
        pf: 0.92,
        ia: 2910,
        ib: 2920,
        ic: 2905,
        vab: 398.5,
        vbc: 399.0,
        vca: 398.2,
        hz: 50.01,
        thdv: 3.1,
        thdi: 6.8,
        kwh: 51200.4
      }
    }
  });

  assert.equal(res.ok, true);
  assert.equal(res.updatedCount, 1);

  const snap = engine.getSnapshot();
  assert.equal(snap.totals.onlineMeters, 1);
  assert.equal(snap.totals.linkedMsbCount, 1);
  assert.equal(snap.totals.kw, 1860);

  // TR-5 (2000 kVA): 1860 / 0.92 = 2021.74 kVA -> 101.09% -> P1 overload alarm!
  assert.ok(snap.trStates['TR-5'].pct > 100);
  assert.ok(snap.alarms.some((a) => a.active && a.pri === 'P1' && a.key === 'ol1-TR-5'));

  // Other 70 meters MUST remain strictly null / UNLINKED
  assert.equal(snap.tel['PMS-MSB01-M00'].status, 'UNLINKED');
  assert.equal(snap.tel['PMS-MSB01-M00'].kw, null);
  assert.equal(snap.trStates['TR.1'].pct, null);
});

test('Regression rules: GEN 110 kVA stays GEN RUN when MSB-01 ACB opens; Bottom-Up MSB-05/06 balance; COMM LOSS retains last reading and pushes null gap', () => {
  const engine = new TfgPmsSourceEngine({ PMS_STALE_TIMEOUT_MS: '5000' });

  // 1. GEN 110 kVA stays GEN RUN even when MSB-01 Grid ACB is OPEN
  engine.operateBreakerSbo('MSB-01', false, 'Cat luoi bao tri');
  engine.ingestTelemetry({
    source: 'ats-gen',
    gen: { active: true, atsPosition: 'GEN', kw: 75, kva: 88.2, a: 127.3, hz: 50.0 }
  });
  let snap = engine.getSnapshot();
  assert.equal(snap.trStates['TR.1'].breakerState, false);
  assert.equal(snap.trStates['TR.1'].genRun, true);
  assert.equal(snap.trStates['TR.1'].status, 'GEN RUN');
  assert.equal(snap.trStates['TR.1'].online, true);

  // 2. Bottom-Up MSB-06 rollup when only branch meters are linked
  const t0 = Date.now();
  engine.ingestTelemetry({
    timestamp: new Date(t0).toISOString(),
    source: 'gw-pms-05',
    meters: {
      'PMS-MSB06-F01': { kw: 120, pf: 0.95 },
      'PMS-MSB06-F02': { kw: 50, pf: 0.95 }
    }
  });
  snap = engine.getSnapshot();
  assert.equal(snap.trStates['TR-6'].derivedBottomUp, true);
  assert.equal(snap.trStates['TR-6'].kw, 170);

  // 3. COMM LOSS retains last measured value AND pushes null (NEVER 0) to hist
  engine.evaluateHealth(t0 + 10000);
  snap = engine.getSnapshot();
  assert.equal(snap.tel['PMS-MSB06-F01'].comm, false);
  assert.equal(snap.tel['PMS-MSB06-F01'].status, 'STALE');
  assert.equal(snap.tel['PMS-MSB06-F01'].kw, 120); // Retained last value!
  const lastHist = snap.hist['PMS-MSB06-F01'][snap.hist['PMS-MSB06-F01'].length - 1];
  assert.equal(lastHist.kw, null); // Strictly null gap, NOT 0!
});

test('SAT field verification, meter binding, gateway config, SBO breaker and CSV exports (71 meters + Asset Code & PLC)', () => {
  const engine = new TfgPmsSourceEngine({});

  // Gateway config
  const gwRes = engine.updateGatewayConfig('GW-PMS-02', { ip: '10.20.10.22', port: 502, enabled: true });
  assert.equal(gwRes.ok, true);
  assert.equal(gwRes.gateway.ip, '10.20.10.22');
  assert.equal(gwRes.gateway.enabled, true);

  // Meter binding
  const bRes = engine.updateMeterBinding('PMS-TW1-MDB3-F01', { enabled: true, slave: 12, protocol: 'mqtt' });
  assert.equal(bRes.ok, true);
  assert.equal(bRes.meter.binding.protocol, 'mqtt');

  // SAT verification converts integrity D -> A and reverts cleanly (including originally null ratedKw on MSB-01 F-8)
  const satRes = engine.setSatVerification('PMS-MSB01-F08', { ct: '250/5A', ratedKw: 32, by: 'KS Tran', note: 'Verified 250AF/160AT' });
  assert.equal(satRes.ok, true);
  assert.equal(engine.meterById['PMS-MSB01-F08'].integrity, 'A');
  assert.equal(engine.meterById['PMS-MSB01-F08'].ratedKw, 32);

  engine.setSatVerification('PMS-MSB01-F08', null);
  assert.equal(engine.meterById['PMS-MSB01-F08'].integrity, 'D');
  assert.equal(engine.meterById['PMS-MSB01-F08'].ratedKw, null);

  // SBO breaker requires non-empty reason
  assert.equal(engine.operateBreakerSbo('MSB-05', false, '').ok, false);
  const sboOk = engine.operateBreakerSbo('MSB-05', false, 'Bao tri dinh ky');
  assert.equal(sboOk.ok, true);
  assert.equal(engine.breakers['MSB-05'].state, false);

  // Clear telemetry resets readings back to null
  engine.ingestTelemetry({ meters: { 'PMS-TW1-MDB2-F01': { kw: 220 } } });
  assert.equal(engine.tel['PMS-TW1-MDB2-F01'].kw, 220);
  engine.clearTelemetry();
  assert.equal(engine.tel['PMS-TW1-MDB2-F01'].kw, null);
  assert.equal(engine.tel['PMS-TW1-MDB2-F01'].status, 'UNLINKED');

  // CSV exports contain UTF-8 BOM, Asset_Code, PLC_System, and all 71 meters
  const masterCsv = engine.exportMasterCsv();
  assert.ok(masterCsv.startsWith('\uFEFF"PMS_Asset_ID","Asset_Code","PLC_System"'));
  assert.equal(masterCsv.trim().split('\n').length, 72); // header + 71 meters

  const satCsv = engine.exportSatCsv();
  assert.ok(satCsv.startsWith('\uFEFF"PMS_Asset_ID","Asset_Code"'));
});

test('Historian query, BM-TV-DT-01 export, and Direct MSB F-1 vs MDB Main reconciliation work accurately', () => {
  const engine = new TfgPmsSourceEngine({});

  const t1 = new Date('2026-12-31T08:00:00Z').toISOString();
  const t2 = new Date('2026-12-31T08:20:00Z').toISOString();
  engine.ingestTelemetry({
    timestamp: t1,
    source: 'gw-test',
    meters: {
      'PMS-MSB05-M00': { kw: 1650, pf: 0.90, kwh: 1000, thdv: 3.0 },
      'PMS-MSB05-F01': { kw: 1320, pf: 0.93, kwh: 2000 },
      'PMS-TW1-MDB1-M00': { kw: 1295, pf: 0.93, kwh: 1960 },
      'PMS-TW1-MDB2-F01': { kw: 45, pf: 0.68, kwh: 500 } // 45/315 = 14.3% -> idle motor!
    }
  });
  engine.ingestTelemetry({
    timestamp: t2,
    source: 'gw-test',
    meters: {
      'PMS-MSB05-M00': { kw: 1850, pf: 0.88, kwh: 1580, thdv: 5.8 },
      'PMS-MSB05-F01': { kw: 1320, pf: 0.93, kwh: 2000 },
      'PMS-TW1-MDB1-M00': { kw: 1295, pf: 0.93, kwh: 1960 },
      'PMS-TW1-MDB2-F01': { kw: 48, pf: 0.69, kwh: 515 }
    }
  });

  const qOver = engine.queryHistorian({ meterId: 'PMS-MSB05-M00', anomaly: 'TR_OVER_95' });
  assert.equal(qOver.stats.matchCount, 1);
  assert.equal(qOver.stats.kwMax, 1850);

  const an = engine.getAnalytics();
  assert.equal(an.idleMotors.length, 1);
  assert.equal(an.idleMotors[0].tag, 'GH1110');
  const m5Rec = an.kwhReconciliation.find((r) => r.route === 'MSB-05 F-1 → MDB1 Main');
  assert.ok(m5Rec);
  assert.equal(m5Rec.diffKwh, 40);
  assert.equal(m5Rec.status, 'OK'); // 40/2000 = 2.0% < 3%
});

test('1-click bulkGatewayBinding toggles all 5 Gateways & 71 meters cleanly with zero fabricated values', () => {
  const engine = new TfgPmsSourceEngine({});
  const res = engine.bulkGatewayBinding('GW-PMS-01', true);
  assert.equal(res.ok, true);
  assert.equal(res.gatewayCount, 1);
  assert.equal(res.meterCount, 24); // 4 MSB Main + 14 + 2 + 2 + 2 branches
  assert.equal(engine.gwById['GW-PMS-01'].enabled, true);

  const offAll = engine.bulkGatewayBinding('ALL', false);
  assert.equal(offAll.ok, true);
  assert.equal(offAll.gatewayCount, 5);
  assert.equal(offAll.meterCount, 71);
  assert.ok(engine.gateways.every((g) => !g.enabled && g.status === 'UNLINKED'));
});
