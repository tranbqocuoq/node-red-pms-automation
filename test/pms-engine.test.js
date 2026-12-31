'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TfgPmsSourceEngine } = require('../lib/pms-engine');

test('All 35 TFG meters start UNLINKED with strictly null telemetry (zero fabricated values)', () => {
  const engine = new TfgPmsSourceEngine({});
  const snap = engine.getSnapshot();

  assert.equal(snap.mode, 'SOURCE_LIVE');
  assert.equal(snap.transformers.length, 6);
  assert.equal(snap.meters.length, 35);
  assert.equal(snap.gateways.length, 5);
  assert.equal(snap.totals.onlineMeters, 0);
  assert.equal(snap.totals.linkedMeters, 0);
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

  // Other 34 meters MUST remain strictly null / UNLINKED
  assert.equal(snap.tel['PMS-MSB01-M00'].status, 'UNLINKED');
  assert.equal(snap.tel['PMS-MSB01-M00'].kw, null);
  assert.equal(snap.trStates['TR.1'].pct, null);
});

test('SAT field verification, meter binding, gateway config, SBO breaker and clearTelemetry work cleanly', () => {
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

  // SAT verification converts integrity D -> A and reverts cleanly
  const satRes = engine.setSatVerification('PMS-TW1-MDB3-F01', { ct: '800/5A (Cl 1.0)', ratedKw: 450, by: 'KS Tran', note: 'Verified nameplate' });
  assert.equal(satRes.ok, true);
  assert.equal(engine.meterById['PMS-TW1-MDB3-F01'].integrity, 'A');
  assert.equal(engine.meterById['PMS-TW1-MDB3-F01'].ratedKw, 450);

  engine.setSatVerification('PMS-TW1-MDB3-F01', null);
  assert.equal(engine.meterById['PMS-TW1-MDB3-F01'].integrity, 'D');
  assert.equal(engine.meterById['PMS-TW1-MDB3-F01'].ratedKw, 350);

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

  // CSV exports contain UTF-8 BOM and blank fields for unlinked measurements
  const masterCsv = engine.exportMasterCsv();
  assert.ok(masterCsv.startsWith('\uFEFF"PMS_Asset_ID"'));
  assert.equal(masterCsv.trim().split('\n').length, 36); // header + 35 meters

  const satCsv = engine.exportSatCsv();
  assert.ok(satCsv.startsWith('\uFEFF"PMS_Asset_ID"'));
});
