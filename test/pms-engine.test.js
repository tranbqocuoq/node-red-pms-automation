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

test('Historian query, BM-TV-DT-01 export, and Real-Data Analytics stay empty when unlinked and compute accurately on real data', () => {
  const engine = new TfgPmsSourceEngine({});

  // Unlinked baseline must be completely empty/null
  const emptyQ = engine.queryHistorian({});
  assert.equal(emptyQ.stats.matchCount, 0);
  assert.equal(emptyQ.stats.kwAvg, null);
  const emptyAn = engine.getAnalytics();
  assert.equal(emptyAn.historianSamples, 0);
  assert.equal(emptyAn.towerComparison.tw1.kw, null);
  assert.equal(emptyAn.idleMotors.length, 0);

  // Ingest real samples across two timestamps (including 1 idle heavy motor & 1 high TR-5 load)
  const t1 = new Date('2026-12-31T08:00:00Z').toISOString();
  const t2 = new Date('2026-12-31T08:20:00Z').toISOString();
  engine.ingestTelemetry({
    timestamp: t1,
    source: 'gw-test',
    meters: {
      'PMS-MSB05-M00': { kw: 1650, pf: 0.90, kwh: 1000, thdv: 3.0 },
      'PMS-TW1-MDB2-F01': { kw: 45, pf: 0.68, kwh: 500 } // 45/315 = 14.3% -> idle motor!
    }
  });
  engine.ingestTelemetry({
    timestamp: t2,
    source: 'gw-test',
    meters: {
      'PMS-MSB05-M00': { kw: 1850, pf: 0.88, kwh: 1580, thdv: 5.8 }, // >95% TR-5 & THD>5%
      'PMS-TW1-MDB2-F01': { kw: 48, pf: 0.69, kwh: 515 }
    }
  });

  // Query TR-5 overload >= 95%
  const qOver = engine.queryHistorian({ meterId: 'PMS-MSB05-M00', anomaly: 'TR_OVER_95' });
  assert.equal(qOver.stats.matchCount, 1);
  assert.equal(qOver.stats.kwMax, 1850);
  assert.equal(qOver.stats.thdvMax, 5.8);

  // Query full MSB-05 series -> kWh delta 1580 - 1000 = 580
  const qAll5 = engine.queryHistorian({ meterId: 'PMS-MSB05-M00' });
  assert.equal(qAll5.stats.matchCount, 2);
  assert.equal(qAll5.stats.kwMin, 1650);
  assert.equal(qAll5.stats.kwMax, 1850);
  assert.equal(qAll5.stats.estKwh, 580);

  // CSV & BM-TV-DT-01 17-column export
  const hCsv = engine.exportHistorianCsv({ meterId: 'PMS-MSB05-M00' });
  assert.ok(hCsv.startsWith('\uFEFF"Timestamp"'));
  assert.equal(hCsv.trim().split('\n').length, 3);

  const dtCsv = engine.exportDowntimeBm01Csv({});
  assert.ok(dtCsv.startsWith('\uFEFF"Ma_Phieu"'));
  assert.equal(dtCsv.split('\n')[0].split(',').length, 17);

  // Analytics: idle heavy motor tracked (20 minutes!) & peak attribution captured
  const an = engine.getAnalytics();
  assert.equal(an.idleMotors.length, 1);
  assert.equal(an.idleMotors[0].tag, 'GH1110');
  assert.equal(an.idleMotors[0].idleMinutes, 20);
  assert.ok(an.peakAttribution && an.peakAttribution.totalKw >= 1650);
});

test('1-click bulkGatewayBinding toggles gateway & meters cleanly with zero fabricated values', () => {
  const engine = new TfgPmsSourceEngine({});
  const res = engine.bulkGatewayBinding('GW-PMS-02', true);
  assert.equal(res.ok, true);
  assert.equal(res.gatewayCount, 1);
  assert.ok(res.meterCount >= 10);
  assert.equal(engine.gwById['GW-PMS-02'].enabled, true);
  for (const m of engine.meters.filter((x) => x.gw === 'GW-PMS-02')) {
    assert.equal(m.binding.enabled, true);
    assert.equal(engine.tel[m.id].kw, null); // Still strictly null until real Modbus reply!
  }
  const offAll = engine.bulkGatewayBinding('ALL', false);
  assert.equal(offAll.ok, true);
  assert.equal(offAll.gatewayCount, 5);
  assert.equal(offAll.meterCount, 35);
  assert.ok(engine.gateways.every((g) => !g.enabled && g.status === 'UNLINKED'));
});
