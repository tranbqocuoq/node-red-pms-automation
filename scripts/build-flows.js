'use strict';

/**
 * Compiles BOTH:
 *   1. flows.json            — Full Node-RED 5 project (Modbus TCP Poller, MQTT, Historian, REST API, SCADA)
 *   2. flows_standalone.json — 100% self-contained single-file flow (core nodes only, zero plugins)
 *
 * Single source of truth: reads lib/tfg-catalog.js, lib/pms-engine.js, and public/tfg-pms-scada.html.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BUILD_VERSION = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const rawScadaHtml = fs.readFileSync(path.join(ROOT, 'public', 'tfg-pms-scada.html'), 'utf8');
const scadaHtml = rawScadaHtml.replace(/__PMS_BUILD_VERSION__/g, BUILD_VERSION);
const catalogCode = fs.readFileSync(path.join(ROOT, 'lib', 'tfg-catalog.js'), 'utf8');
const engineCode = fs.readFileSync(path.join(ROOT, 'lib', 'pms-engine.js'), 'utf8');

fs.writeFileSync(path.join(ROOT, 'lib', 'build-version.json'), JSON.stringify({ buildVersion: BUILD_VERSION }, null, 2) + '\n', 'utf8');

// ============================================================================
// 1. Build Full Project flows.json
// ============================================================================

function apiPair(tabId, idPrefix, method, url, y, funcBody, outRespId = 'api-resp-json', extraWire = null) {
  const inId = `${idPrefix}-in`;
  const fnId = `${idPrefix}-fn`;
  const wires = extraWire ? [[outRespId], [extraWire]] : [[outRespId]];
  return [
    { id: inId, type: 'http in', z: tabId, name: `${method.toUpperCase()} ${url}`, url, method, upload: false, x: 175, y, wires: [[fnId]] },
    { id: fnId, type: 'function', z: tabId, name: `Handle ${url}`, func: funcBody, outputs: extraWire ? 2 : 1, x: 460, y, wires }
  ];
}

const fullFlows = [
  // Tabs
  { id: 'tab-tfg-core', type: 'tab', label: '1. TFG Source & Modbus Poller', disabled: false, info: 'TFG Vietnam PMS Source health tick & real Modbus TCP Gateway poller (GW-PMS-01..05)' },
  { id: 'tab-tfg-mqtt', type: 'tab', label: '2. Field MQTT Bridge (tfg/pms/v1)', disabled: false, info: 'Real MQTT field meter ingestion & summary publisher' },
  { id: 'tab-tfg-auto', type: 'tab', label: '3. ISA-18.2 Alarms & Historian', disabled: false, info: 'Live status monitors, optional P1/P2 webhook alerter & JSONL historian' },
  { id: 'tab-tfg-api', type: 'tab', label: '4. REST API & SCADA Server', disabled: false, info: 'Serves /pms SCADA HMI and /api/pms/* source APIs' },
  { id: 'tab-tfg-dash', type: 'tab', label: '5. Dashboard 2.0 Portal', disabled: false, info: 'Mounts TFG Vietnam SCADA Source inside /dashboard' },

  // Global Config Nodes
  {
    id: 'pms-mqtt-broker',
    type: 'mqtt-broker',
    name: 'TFG PMS MQTT Broker',
    broker: '${MQTT_HOST}',
    port: '${MQTT_PORT}',
    clientid: 'tfg-pms-source-nodered',
    autoConnect: false,
    usetls: false,
    protocolVersion: '4',
    keepalive: '60',
    cleansession: true,
    autoUnsubscribe: true
  },
  {
    id: 'pms-ui-base',
    type: 'ui-base',
    name: 'TFG Vietnam PMS SCADA',
    path: '/dashboard',
    appIcon: '',
    includeClientData: true,
    acceptsClientConfig: ['ui-notification', 'ui-control'],
    showPathInSidebar: false,
    headerContent: 'page',
    navigationStyle: 'none',
    titleBarStyle: 'hidden',
    showReconnectNotification: true,
    notificationDisplayTime: 1,
    showDisconnectNotification: true,
    allowInstall: false,
    allowDebugView: false
  },
  {
    id: 'pms-ui-theme',
    type: 'ui-theme',
    name: 'TFG ABB Clean',
    colors: { surface: '#ffffff', primary: '#004c97', bgPage: '#ebebeb', groupBg: '#ffffff', groupOutline: '#dbdbdb' },
    sizes: { density: 'compact', pagePadding: '0px', groupGap: '0px', groupBorderRadius: '0px', widgetGap: '0px' }
  },
  {
    id: 'pms-page-scada',
    type: 'ui-page',
    name: 'TFG Vietnam PMS SCADA',
    ui: 'pms-ui-base',
    path: '/overview',
    icon: 'mdi-lightning-bolt',
    layout: 'grid',
    theme: 'pms-ui-theme',
    breakpoints: [
      { name: 'Default', px: 0, cols: 3 },
      { name: 'Tablet', px: 576, cols: 6 },
      { name: 'Small Desktop', px: 768, cols: 9 },
      { name: 'Desktop', px: 1024, cols: 12 }
    ],
    order: 1,
    className: '',
    visible: true,
    disabled: false
  },
  { id: 'pms-grp-frame', type: 'ui-group', name: 'SCADA Frame', page: 'pms-page-scada', width: 12, height: 1, order: 1, showTitle: false, className: '', visible: true, disabled: false, groupType: 'default' },

  // TAB 1: Core Health & Real Modbus TCP Poller
  { id: 'c1-h', type: 'comment', z: 'tab-tfg-core', name: 'TFG Source Health Monitor (2s) — ZERO fake values; monitors staleness of linked meters only', info: '', x: 310, y: 40, wires: [] },
  {
    id: 'core-health-tick', type: 'inject', z: 'tab-tfg-core', name: 'Health Check (2s)',
    props: [{ p: 'payload' }], repeat: '2', crontab: '', once: true, onceDelay: '0.5',
    topic: 'pms/health', payload: '', payloadType: 'date', x: 145, y: 95, wires: [['core-health-fn']]
  },
  {
    id: 'core-health-fn', type: 'function', z: 'tab-tfg-core', name: 'Evaluate Linked Meters Health',
    func: [
      'const pms = global.get("pms");',
      'pms.evaluateHealth(Date.now());',
      'const snap = pms.getSnapshot();',
      'const on = snap.totals.onlineMeters;',
      'const act = snap.alarms.filter((a) => a.active).length;',
      'const fill = act > 0 ? "red" : (on > 0 ? "green" : "blue");',
      'node.status({ fill, shape: "dot", text: `SOURCE | ${on}/${snap.totals.totalMeters} linked | Alarms: ${act}` });',
      'return { topic: "pms/state", payload: snap };'
    ].join('\n'),
    outputs: 1, x: 400, y: 95, wires: [['link-out-state']]
  },
  { id: 'link-out-state', type: 'link out', z: 'tab-tfg-core', name: 'State Bus Out', mode: 'link', links: ['link-in-auto', 'link-in-mqtt-pub', 'link-in-hist'], x: 635, y: 95, wires: [] },

  { id: 'c1-mb', type: 'comment', z: 'tab-tfg-core', name: 'Real Modbus TCP Gateway Poller (Disabled per gateway by default — enable in SCADA tab Mạng & RS-485)', info: '', x: 350, y: 185, wires: [] },
  {
    id: 'core-mb-tick', type: 'inject', z: 'tab-tfg-core', name: 'Modbus Poll (2s)',
    props: [{ p: 'payload' }], repeat: '2', crontab: '', once: false,
    topic: 'modbus/poll', payload: '', payloadType: 'date', x: 145, y: 240, wires: [['core-mb-poll']]
  },
  {
    id: 'core-mb-poll', type: 'function', z: 'tab-tfg-core', name: 'Poll Enabled Gateways (Schneider PM2230)',
    func: [
      'const pms = global.get("pms");',
      'const modbusTcp = global.get("modbusTcp");',
      'const activeGws = pms.gateways.filter((g) => g.enabled);',
      'if (activeGws.length === 0) {',
      '  node.status({ fill: "grey", shape: "ring", text: "Idle — 0/5 gateways enabled" });',
      '  return null;',
      '}',
      'if (context.get("busy")) return null;',
      'context.set("busy", true);',
      '(async () => {',
      '  let okCount = 0;',
      '  for (const gw of activeGws) {',
      '    const gwMeters = pms.meters.filter((m) => m.gw === gw.id && m.binding.enabled && m.binding.protocol === "modbus-tcp");',
      '    let gwOk = false;',
      '    let lastErr = null;',
      '    for (const m of gwMeters) {',
      '      try {',
      '        const data = await modbusTcp.readSchneiderPm2230({ host: gw.ip, port: gw.port || 502, unitId: m.binding.slave, registerOffset: (m.binding.registerOffset || 0) - 1, scaleKw: m.binding.scaleKw || 1, timeoutMs: 1500 });',
      '        pms.ingestTelemetry({ source: gw.id, meterId: m.id, data });',
      '        gwOk = true; okCount++;',
      '      } catch (err) {',
      '        lastErr = err.message;',
      '        pms.ingestTelemetry({ source: gw.id, meterId: m.id, data: { error: err.message } });',
      '      }',
      '    }',
      '    pms.recordGatewayPollResult(gw.id, gwOk || gwMeters.length === 0, lastErr);',
      '  }',
      '  node.status({ fill: okCount > 0 ? "green" : "yellow", shape: "dot", text: `Polled ${activeGws.length} GW(s) | ${okCount} meter(s) OK` });',
      '})().catch((err) => {',
      '  node.status({ fill: "red", shape: "ring", text: err.message });',
      '}).finally(() => context.set("busy", false));',
      'return null;'
    ].join('\n'),
    outputs: 0, x: 430, y: 240, wires: []
  },

  // TAB 2: MQTT Field Ingestion & Publisher
  { id: 'c2-h', type: 'comment', z: 'tab-tfg-mqtt', name: 'MQTT Field Ingestion (tfg/pms/v1/meters/<ASSET_ID> & tfg/pms/v1/ingest) + Summary Publisher', info: '', x: 320, y: 40, wires: [] },
  {
    id: 'mqtt-boot', type: 'inject', z: 'tab-tfg-mqtt', name: 'Startup MQTT Guard',
    props: [{ p: 'payload' }], once: true, onceDelay: '1.5', payload: 'check', payloadType: 'str', x: 155, y: 95, wires: [['mqtt-guard']]
  },
  {
    id: 'mqtt-guard', type: 'function', z: 'tab-tfg-mqtt', name: 'Connect MQTT if Enabled',
    func: 'const env=global.get("pmsEnv")||{}; if(!env.mqttEnabled){node.status({fill:"grey",shape:"ring",text:"MQTT disabled (MQTT_ENABLED=false)"}); return null;} node.status({fill:"green",shape:"dot",text:`Connecting ${env.mqttHost}:${env.mqttPort}`}); return {action:"connect"};',
    outputs: 1, x: 410, y: 95, wires: [['mqtt-out']]
  },
  { id: 'link-in-mqtt-pub', type: 'link in', z: 'tab-tfg-mqtt', name: 'State In (MQTT)', links: ['link-out-state'], x: 115, y: 165, wires: [['mqtt-pub-fmt']] },
  {
    id: 'mqtt-pub-fmt', type: 'function', z: 'tab-tfg-mqtt', name: 'Format Summary & Alarms',
    func: 'const env=global.get("pmsEnv")||{}; if(!env.mqttEnabled) return null; const s=msg.payload; return [[{topic:"tfg/pms/v1/state/summary",payload:{ts:s.timestamp,totals:s.totals,demand:s.demand}},{topic:"tfg/pms/v1/alarms/active",payload:s.alarms.filter(a=>a.active)}]];',
    outputs: 1, x: 380, y: 165, wires: [['mqtt-out']]
  },
  { id: 'mqtt-out', type: 'mqtt out', z: 'tab-tfg-mqtt', name: 'Publish tfg/pms/v1/#', topic: '', qos: '0', retain: 'false', broker: 'pms-mqtt-broker', x: 670, y: 130, wires: [] },

  { id: 'mqtt-in-meter', type: 'mqtt in', z: 'tab-tfg-mqtt', name: 'Sub tfg/pms/v1/meters/+', topic: 'tfg/pms/v1/meters/+', qos: '0', datatype: 'json', broker: 'pms-mqtt-broker', x: 165, y: 260, wires: [['mqtt-ingest-meter']] },
  {
    id: 'mqtt-ingest-meter', type: 'function', z: 'tab-tfg-mqtt', name: 'Ingest Single Meter via MQTT',
    func: 'const pms=global.get("pms"); const meterId=String(msg.topic||"").split("/").pop(); const res=pms.ingestTelemetry({source:"mqtt",meterId,data:msg.payload}); node.status({fill:"green",shape:"dot",text:`${meterId}: ${res.updatedCount} updated`}); return null;',
    outputs: 0, x: 440, y: 260, wires: []
  },
  { id: 'mqtt-in-batch', type: 'mqtt in', z: 'tab-tfg-mqtt', name: 'Sub tfg/pms/v1/ingest', topic: 'tfg/pms/v1/ingest', qos: '0', datatype: 'json', broker: 'pms-mqtt-broker', x: 160, y: 325, wires: [['mqtt-ingest-batch']] },
  {
    id: 'mqtt-ingest-batch', type: 'function', z: 'tab-tfg-mqtt', name: 'Ingest Batch Telemetry via MQTT',
    func: 'const pms=global.get("pms"); const res=pms.ingestTelemetry(Object.assign({source:"mqtt-batch"}, msg.payload||{})); node.status({fill:"green",shape:"dot",text:`Batch: ${res.updatedCount} meter(s)`}); return null;',
    outputs: 0, x: 445, y: 325, wires: []
  },

  // TAB 3: ISA-18.2 Monitors, Webhook & Historian
  { id: 'c3-h', type: 'comment', z: 'tab-tfg-auto', name: 'ISA-18.2 Supervisory Monitors, Optional Webhook & JSONL Historian', info: '', x: 260, y: 40, wires: [] },
  { id: 'link-in-auto', type: 'link in', z: 'tab-tfg-auto', name: 'State In (Monitors)', links: ['link-out-state'], x: 115, y: 150, wires: [['mon-mba', 'mon-gw', 'mon-alarm-hook']] },
  {
    id: 'mon-mba', type: 'function', z: 'tab-tfg-auto', name: '6 MBA Load Monitor',
    func: 'const s=msg.payload; const kw=s.totals.kw; node.status({fill:kw===null?"grey":(s.totals.peakTr.pct>=90?"red":"green"),shape:"dot",text:kw===null?"Chờ dữ liệu MSB-01..06":`${kw.toFixed(1)} kW | Peak ${s.totals.peakTr.id||"-"} (${(s.totals.peakTr.pct||0).toFixed(1)}%)`}); return null;',
    outputs: 0, x: 380, y: 100, wires: []
  },
  {
    id: 'mon-gw', type: 'function', z: 'tab-tfg-auto', name: '5 Gateways Comm Monitor',
    func: 'const s=msg.payload; const on=s.gateways.filter(g=>g.status==="ONLINE").length; const en=s.gateways.filter(g=>g.enabled).length; node.status({fill:en===0?"grey":(on===en?"green":"red"),shape:"dot",text:`Gateways: ${on}/${en} enabled online (5 total)`}); return null;',
    outputs: 0, x: 390, y: 155, wires: []
  },
  {
    id: 'mon-alarm-hook', type: 'function', z: 'tab-tfg-auto', name: 'New P1/P2 Alarm -> Webhook',
    func: [
      'const s = msg.payload;',
      'const active = s.alarms.filter((a) => a.active);',
      'const prev = context.get("prevKeys") || [];',
      'const keys = active.map((a) => a.key);',
      'const fresh = active.filter((a) => !prev.includes(a.key) && (a.pri === "P1" || a.pri === "P2"));',
      'context.set("prevKeys", keys);',
      'node.status({ fill: active.length ? "red" : "green", shape: "dot", text: `Active ISA-18.2 alarms: ${active.length}` });',
      'const env = global.get("pmsEnv") || {};',
      'if (!fresh.length || !env.alertWebhookUrl) return null;',
      'return { url: env.alertWebhookUrl, method: "POST", headers: { "Content-Type": "application/json" }, payload: { plant: "TFG Vietnam PMS", timestamp: s.timestamp, alarms: fresh } };'
    ].join('\n'),
    outputs: 1, x: 400, y: 220, wires: [['auto-webhook-req']]
  },
  { id: 'auto-webhook-req', type: 'http request', z: 'tab-tfg-auto', name: 'POST Alert Webhook', method: 'use', ret: 'txt', paytoqs: 'ignore', url: '', headers: [], x: 690, y: 220, wires: [[]] },

  { id: 'link-in-hist', type: 'link in', z: 'tab-tfg-auto', name: 'State In (Historian)', links: ['link-out-state'], x: 115, y: 310, wires: [['hist-writer']] },
  {
    id: 'hist-writer', type: 'function', z: 'tab-tfg-auto', name: 'JSONL Historian (Real Data Only)',
    func: [
      'const s = msg.payload;',
      'if (!s || s.totals.onlineMeters === 0) { node.status({ fill: "grey", shape: "ring", text: "Standby (0 linked meters)" }); return null; }',
      'const n = (context.get("n") || 0) + 1; context.set("n", n);',
      'if (n % 5 !== 1) return null;',
      'const fs = global.get("fs"), path = global.get("path"), dir = global.get("pmsLogDir");',
      'const row = { ts: s.timestamp, onlineMeters: s.totals.onlineMeters, kw: s.totals.kw, kva: s.totals.kva, pf: s.totals.pf, peakTr: s.totals.peakTr };',
      'fs.appendFile(path.join(dir, "tfg_pms_real.jsonl"), JSON.stringify(row) + "\\n", () => {});',
      'node.status({ fill: "blue", shape: "dot", text: "Logged real sample #" + Math.ceil(n / 5) });',
      'return null;'
    ].join('\n'),
    outputs: 0, x: 400, y: 310, wires: []
  },

  // TAB 4: REST API & SCADA Server
  { id: 'c4-h', type: 'comment', z: 'tab-tfg-api', name: 'TFG Vietnam PMS SCADA UI (/pms) & Full Source REST APIs (/api/pms/*)', info: '', x: 260, y: 35, wires: [] },
  { id: 'ui-http-in', type: 'http in', z: 'tab-tfg-api', name: 'GET /pms (TFG SCADA UI)', url: '/pms', method: 'get', upload: false, x: 170, y: 85, wires: [['ui-read-html']] },
  {
    id: 'ui-read-html', type: 'function', z: 'tab-tfg-api', name: 'Serve public/tfg-pms-scada.html',
    func: 'const fs=global.get("fs"), path=global.get("path"), pms=global.get("pms"); const raw=fs.readFileSync(path.join(global.get("pmsPublicDir"),"tfg-pms-scada.html"),"utf8"); msg.payload=raw.replace(/__PMS_BUILD_VERSION__/g, pms.buildVersion || "dev"); msg.headers={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}; return msg;',
    outputs: 1, x: 460, y: 85, wires: [['ui-http-resp']]
  },
  { id: 'ui-http-resp', type: 'http response', z: 'tab-tfg-api', name: 'HTML Response', statusCode: '200', headers: {}, x: 760, y: 85, wires: [] },

  ...apiPair('tab-tfg-api', 'api-state', 'get', '/api/pms/state', 145, 'msg.payload = global.get("pms").getSnapshot(); return msg;'),
  ...apiPair('tab-tfg-api', 'api-status', 'get', '/api/pms/status', 195, 'const s = global.get("pms").getSnapshot(); msg.payload = Object.assign({ summary: { totalKw: s.totals.kw } }, s); return msg;'),
  ...apiPair('tab-tfg-api', 'api-ingest', 'post', '/api/pms/ingest', 245, 'msg.payload = global.get("pms").ingestTelemetry(msg.payload || {}); return msg;'),
  ...apiPair('tab-tfg-api', 'api-clear', 'delete', '/api/pms/telemetry', 295, 'msg.payload = global.get("pms").clearTelemetry(); return msg;'),
  ...apiPair('tab-tfg-api', 'api-gw', 'post', '/api/pms/gateways/:id/config', 345, 'const res = global.get("pms").updateGatewayConfig(msg.req.params.id, msg.payload || {}); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...apiPair('tab-tfg-api', 'api-bind', 'post', '/api/pms/meters/:id/binding', 395, 'const res = global.get("pms").updateMeterBinding(msg.req.params.id, msg.payload || {}); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...apiPair('tab-tfg-api', 'api-sat-set', 'post', '/api/pms/meters/:id/sat', 445, 'const res = global.get("pms").setSatVerification(msg.req.params.id, msg.payload || {}); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...apiPair('tab-tfg-api', 'api-sat-del', 'delete', '/api/pms/meters/:id/sat', 495, 'const res = global.get("pms").setSatVerification(msg.req.params.id, null); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...apiPair('tab-tfg-api', 'api-brk', 'post', '/api/pms/breakers/:msbId', 545, 'const b = msg.payload || {}; const res = global.get("pms").operateBreakerSbo(msg.req.params.msbId, b.state, b.reason); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...apiPair('tab-tfg-api', 'api-shed', 'post', '/api/pms/shed', 595, 'msg.payload = global.get("pms").updateShedPlan(msg.payload || {}); return msg;'),
  ...apiPair('tab-tfg-api', 'api-cfg', 'post', '/api/pms/config', 645, 'msg.payload = global.get("pms").updateConfig(msg.payload || {}); return msg;'),
  ...apiPair('tab-tfg-api', 'api-ack', 'post', '/api/pms/alarms/ack', 695, 'msg.payload = global.get("pms").acknowledgeAlarm(msg.payload && msg.payload.id); return msg;'),
  ...apiPair('tab-tfg-api', 'api-clr-alm', 'post', '/api/pms/alarms/clear', 745, 'msg.payload = global.get("pms").clearEndedAlarms(); return msg;'),
  ...apiPair('tab-tfg-api', 'api-chk', 'post', '/api/pms/checklist', 795, 'msg.payload = global.get("pms").updateChecklist(msg.payload || {}); return msg;'),
  ...apiPair('tab-tfg-api', 'api-hist-q', 'get', '/api/pms/historian/query', 845, 'msg.payload = global.get("pms").queryHistorian(msg.req.query || {}); return msg;'),
  ...apiPair('tab-tfg-api', 'api-analytics', 'get', '/api/pms/analytics', 895, 'msg.payload = global.get("pms").getAnalytics(); return msg;'),
  { id: 'api-resp-json', type: 'http response', z: 'tab-tfg-api', name: 'JSON Response', statusCode: '', headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, x: 770, y: 495, wires: [] },

  ...apiPair('tab-tfg-api', 'api-csv-master', 'get', '/api/pms/export/master.csv', 960, 'msg.payload = global.get("pms").exportMasterCsv(); msg.headers = { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\\"TFG_Vietnam_PMS_Master_Mapping.csv\\"" }; return msg;', 'api-resp-csv'),
  ...apiPair('tab-tfg-api', 'api-csv-sat', 'get', '/api/pms/export/sat.csv', 1015, 'msg.payload = global.get("pms").exportSatCsv(); msg.headers = { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\\"TFG_Vietnam_PMS_SAT_Verification.csv\\"" }; return msg;', 'api-resp-csv'),
  ...apiPair('tab-tfg-api', 'api-csv-hist', 'get', '/api/pms/historian/export.csv', 1070, 'msg.payload = global.get("pms").exportHistorianCsv(msg.req.query || {}); msg.headers = { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\\"TFG_PMS_Historian_Query.csv\\"" }; return msg;', 'api-resp-csv'),
  ...apiPair('tab-tfg-api', 'api-csv-dt', 'get', '/api/pms/export/downtime-bm01.csv', 1125, 'msg.payload = global.get("pms").exportDowntimeBm01Csv(msg.req.query || {}); msg.headers = { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\\"BM-TV-DT-01_PMS_Downtime.csv\\"" }; return msg;', 'api-resp-csv'),
  { id: 'api-resp-csv', type: 'http response', z: 'tab-tfg-api', name: 'CSV Response', statusCode: '200', headers: {}, x: 770, y: 1040, wires: [] },

  // TAB 5: Dashboard 2.0 Portal embedding /pms cleanly
  {
    id: 'ui-portal-tpl',
    type: 'ui-template',
    z: 'tab-tfg-dash',
    group: 'pms-grp-frame',
    page: '',
    ui: '',
    name: 'TFG Vietnam SCADA Frame',
    order: 1,
    width: 12,
    height: 0,
    head: '',
    format: '<template><iframe src="/pms" style="width:100%;height:calc(100vh - 20px);border:none;display:block;"></iframe></template>',
    storeOutMessages: false,
    passthru: false,
    resendOnRefresh: false,
    templateScope: 'local',
    className: '',
    x: 240,
    y: 100,
    wires: [[]]
  }
];

fs.writeFileSync(path.join(ROOT, 'flows.json'), JSON.stringify(fullFlows, null, 2) + '\n', 'utf8');
console.log(`Built flows.json (${fullFlows.length} nodes).`);

// ============================================================================
// 2. Build Zero-Dependency flows_standalone.json (Core Nodes Only)
//    Keeps exact tab label "PMS Automation (Standalone)" so PMS_WATCH="1"
//    updates the user's running local Node-RED tab cleanly in-place!
// ============================================================================

const strippedCatalog = catalogCode
  .replace(/'use strict';/g, '')
  .replace(/module\.exports\s*=\s*\{[\s\S]*?\};?\s*$/, '');

const strippedEngine = engineCode
  .replace(/'use strict';/g, '')
  .replace(/const catalog = require\('\.\/tfg-catalog'\);/, 'const catalog = { PLANT_META, TRANSFORMERS, METERS, GATEWAYS, SHEDS, TARIFFS, PM2230_REGISTERS, SOP, CHECKLIST_DATA };')
  .replace(/module\.exports\s*=\s*\{[\s\S]*?\};?\s*$/, '');

const standaloneBootFunc = `
const BUILD_VER = '${BUILD_VERSION}';
let pms = global.get('tfgPmsSource');
if (!pms || pms._ver !== 3) {
  const prev = pms;
${strippedCatalog}
${strippedEngine}
  pms = new TfgPmsSourceEngine({}, { buildVersion: BUILD_VER });
  if (prev && prev.meters) {
    // Seamlessly preserve existing operator configs, SAT records, bindings & live state on hot upgrade
    try {
      if (prev.config) Object.assign(pms.config, prev.config);
      if (prev.checklist) pms.checklist = Object.assign({}, prev.checklist);
      if (prev.shedPlan) pms.shedPlan = Object.assign(pms.shedPlan, prev.shedPlan);
      if (typeof prev.pfPlanTarget === 'number') pms.pfPlanTarget = prev.pfPlanTarget;
      if (prev.breakers) pms.breakers = Object.assign(pms.breakers, prev.breakers);
      if (prev.pfr) pms.pfr = Object.assign(pms.pfr, prev.pfr);
      if (prev.gen) pms.gen = Object.assign(pms.gen, prev.gen);
      if (prev.energy) pms.energy = Object.assign(pms.energy, prev.energy);
      if (prev.demand) pms.demand = Object.assign(pms.demand, prev.demand);
      if (Array.isArray(prev.gateways)) {
        for (const og of prev.gateways) {
          const ng = pms.gwById[og.id];
          if (ng) Object.assign(ng, og);
        }
      }
      if (prev.sat) {
        pms.sat = Object.assign({}, prev.sat);
        for (const [mId, rec] of Object.entries(pms.sat)) {
          if (pms.meterById[mId] && rec) {
            pms.meterById[mId].ct = rec.ct;
            pms.meterById[mId].ratedKw = rec.ratedKw;
            pms.meterById[mId].integrity = 'A';
          }
        }
      }
      if (Array.isArray(prev.meters)) {
        for (const om of prev.meters) {
          const nm = pms.meterById[om.id];
          if (nm && om.binding) {
            nm.binding = Object.assign({}, nm.binding, om.binding);
            nm.gw = nm.binding.gw || nm.gw;
            nm.bus = nm.binding.bus || nm.bus;
            nm.slave = nm.binding.slave || nm.slave;
          }
        }
      }
      if (prev.tel) {
        for (const [mId, ot] of Object.entries(prev.tel)) {
          if (pms.tel[mId] && ot && ot.linked) Object.assign(pms.tel[mId], ot);
        }
      }
      if (Array.isArray(prev.alarms) && prev.alarms.length) {
        pms.alarms = prev.alarms.slice(0, 200);
        pms.alarmSeq = Math.max(pms.alarmSeq, prev.alarmSeq || 0);
        pms.alarmRev = (prev.alarmRev || 0) + 1;
      }
      pms.addEvent('AUTO SYNC', 'Đã nâng cấp nóng Engine lên v3 (Gói 2: Truy xuất, Phân tích & 4 Máy tính — ' + BUILD_VER + ').');
    } catch (_err) {}
  }
  pms._ver = 3;
  global.set('tfgPmsSource', pms);
} else if (pms.buildVersion !== BUILD_VER) {
  pms.buildVersion = BUILD_VER;
  pms.addEvent('AUTO SYNC', 'Đã tự động đồng bộ bản cập nhật mới (' + BUILD_VER + ') — giữ nguyên cấu hình hiện có.');
}
pms.evaluateHealth(Date.now());
const snap = pms.getSnapshot();
const on = snap.totals.onlineMeters;
const act = snap.alarms.filter((a) => a.active).length;
node.status({
  fill: act > 0 ? 'red' : (on > 0 ? 'green' : 'blue'),
  shape: 'dot',
  text: 'TFG SOURCE | ' + on + '/' + snap.totals.totalMeters + ' linked | Alarms: ' + act
});
return { topic: 'tfg/pms/state', payload: snap };
`.trim();

function stApi(idPrefix, method, url, y, funcBody, outRespId = 'st-resp-json') {
  return [
    { id: `${idPrefix}-in`, type: 'http in', z: 'tab-pms-standalone', name: `${method.toUpperCase()} ${url}`, url, method, upload: false, x: 175, y, wires: [[`${idPrefix}-fn`]] },
    { id: `${idPrefix}-fn`, type: 'function', z: 'tab-pms-standalone', name: `Handle ${url}`, func: `const pms = global.get("tfgPmsSource"); if (!pms) { msg.statusCode = 503; msg.payload = { error: "Initializing" }; return msg; }\n${funcBody}`, outputs: 1, x: 465, y, wires: [[outRespId]] }
  ];
}

const standaloneFlows = [
  {
    id: 'tab-pms-standalone',
    type: 'tab',
    label: 'PMS Automation (Standalone)',
    disabled: false,
    info: 'TFG Vietnam PMS / SCADA Source (Zero fake meter values, 10 Tabs incl. Historian Query, Analytics & 4 Engineering Calculators). Open /pms after Deploy. Wire real Modbus/MQTT nodes into "Ingest Real Meter Data" or POST /api/pms/ingest.'
  },
  { id: 'st-c1', type: 'comment', z: 'tab-pms-standalone', name: '1. TFG Vietnam PMS Source Engine (35 Master Meters start UNLINKED / null — zero fake values)', info: '', x: 330, y: 40, wires: [] },
  {
    id: 'st-tick', type: 'inject', z: 'tab-pms-standalone', name: 'Source Health Tick (2s)',
    props: [{ p: 'payload' }], repeat: '2', crontab: '', once: true, onceDelay: '0.2',
    topic: 'tfg/pms/health', payload: '', payloadType: 'date', x: 155, y: 95, wires: [['st-engine']]
  },
  {
    id: 'st-engine', type: 'function', z: 'tab-pms-standalone', name: 'TFG PMS Source Engine (6 MBA / 35 PM / 5 GW)',
    func: standaloneBootFunc, outputs: 1, x: 455, y: 95, wires: [['st-mon-mba', 'st-mon-gw']]
  },
  {
    id: 'st-mon-mba', type: 'function', z: 'tab-pms-standalone', name: '6 MBA Status Monitor',
    func: 'const s=msg.payload; const kw=s.totals.kw; node.status({fill:kw===null?"grey":(s.totals.peakTr.pct>=90?"red":"green"),shape:"dot",text:kw===null?"Chờ liên kết MSB-01..06":`${kw.toFixed(1)} kW | Peak ${s.totals.peakTr.id||"-"}`}); return null;',
    outputs: 0, x: 760, y: 70, wires: []
  },
  {
    id: 'st-mon-gw', type: 'function', z: 'tab-pms-standalone', name: '5 Gateways Status Monitor',
    func: 'const s=msg.payload; const on=s.totals.onlineMeters; node.status({fill:on>0?"green":"grey",shape:"dot",text:`Online: ${on}/${s.totals.totalMeters} đồng hồ Master`}); return null;',
    outputs: 0, x: 770, y: 120, wires: []
  },

  { id: 'st-c2', type: 'comment', z: 'tab-pms-standalone', name: '2. Field Hook: Nối trực tiếp node Modbus-Read / MQTT-In / S7-In thực tế vào node này', info: '', x: 315, y: 190, wires: [] },
  {
    id: 'st-field-hook', type: 'function', z: 'tab-pms-standalone', name: 'Ingest Real Meter Data (Modbus / MQTT / PLC)',
    func: [
      '// Input format:',
      '//   msg.payload = { source: "GW-PMS-02", meters: { "PMS-TW1-MDB3-F01": { kw: 285.4, pf: 0.94, ia: 436, vab: 400.2, thdv: 2.3, kwh: 42150 } } }',
      '// Or single meter: msg.topic = "PMS-TW1-MDB3-F01", msg.payload = { kw: 285.4, pf: 0.94, ... }',
      'const pms = global.get("tfgPmsSource");',
      'if (!pms) return null;',
      'const body = (msg.payload && msg.payload.meters) ? msg.payload : { source: "nodered-wire", meterId: msg.topic, data: msg.payload };',
      'const res = pms.ingestTelemetry(body);',
      'node.status({ fill: res.updatedCount > 0 ? "green" : "yellow", shape: "dot", text: "Ingested: " + res.updatedCount + " meter(s)" });',
      'return { payload: res };'
    ].join('\n'),
    outputs: 1, x: 310, y: 245, wires: [[]]
  },

  { id: 'st-c3', type: 'comment', z: 'tab-pms-standalone', name: '3. TFG Vietnam 10-Tab SCADA HMI -> Mở http://127.0.0.1:1880/pms', info: '', x: 260, y: 315, wires: [] },
  { id: 'st-http-ui', type: 'http in', z: 'tab-pms-standalone', name: 'GET /pms (TFG SCADA Source)', url: '/pms', method: 'get', upload: false, x: 175, y: 365, wires: [['st-tpl-ui']] },
  {
    id: 'st-tpl-ui', type: 'template', z: 'tab-pms-standalone', name: 'TFG Vietnam SCADA HTML',
    field: 'payload', fieldType: 'msg', format: 'html', syntax: 'plain', template: scadaHtml, output: 'str',
    x: 455, y: 365, wires: [['st-resp-ui']]
  },
  { id: 'st-resp-ui', type: 'http response', z: 'tab-pms-standalone', name: 'HTML Response', statusCode: '200', headers: { 'Content-Type': 'text/html; charset=utf-8' }, x: 740, y: 365, wires: [] },

  { id: 'st-c4', type: 'comment', z: 'tab-pms-standalone', name: '4. TFG Source REST APIs (/api/pms/*)', info: '', x: 175, y: 430, wires: [] },
  ...stApi('st-state', 'get', '/api/pms/state', 475, 'msg.payload = pms.getSnapshot(); return msg;'),
  ...stApi('st-status', 'get', '/api/pms/status', 520, 'const s = pms.getSnapshot(); msg.payload = Object.assign({ summary: { totalKw: s.totals.kw } }, s); return msg;'),
  ...stApi('st-ingest', 'post', '/api/pms/ingest', 565, 'msg.payload = pms.ingestTelemetry(msg.payload || {}); return msg;'),
  ...stApi('st-clear', 'delete', '/api/pms/telemetry', 610, 'msg.payload = pms.clearTelemetry(); return msg;'),
  ...stApi('st-gw', 'post', '/api/pms/gateways/:id/config', 655, 'const res = pms.updateGatewayConfig(msg.req.params.id, msg.payload || {}); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...stApi('st-bind', 'post', '/api/pms/meters/:id/binding', 700, 'const res = pms.updateMeterBinding(msg.req.params.id, msg.payload || {}); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...stApi('st-sat-set', 'post', '/api/pms/meters/:id/sat', 745, 'const res = pms.setSatVerification(msg.req.params.id, msg.payload || {}); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...stApi('st-sat-del', 'delete', '/api/pms/meters/:id/sat', 790, 'const res = pms.setSatVerification(msg.req.params.id, null); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...stApi('st-brk', 'post', '/api/pms/breakers/:msbId', 835, 'const b = msg.payload || {}; const res = pms.operateBreakerSbo(msg.req.params.msbId, b.state, b.reason); msg.statusCode = res.ok ? 200 : 400; msg.payload = res; return msg;'),
  ...stApi('st-shed', 'post', '/api/pms/shed', 880, 'msg.payload = pms.updateShedPlan(msg.payload || {}); return msg;'),
  ...stApi('st-cfg', 'post', '/api/pms/config', 925, 'msg.payload = pms.updateConfig(msg.payload || {}); return msg;'),
  ...stApi('st-ack', 'post', '/api/pms/alarms/ack', 970, 'msg.payload = pms.acknowledgeAlarm(msg.payload && msg.payload.id); return msg;'),
  ...stApi('st-clr-alm', 'post', '/api/pms/alarms/clear', 1015, 'msg.payload = pms.clearEndedAlarms(); return msg;'),
  ...stApi('st-chk', 'post', '/api/pms/checklist', 1060, 'msg.payload = pms.updateChecklist(msg.payload || {}); return msg;'),
  ...stApi('st-hist-q', 'get', '/api/pms/historian/query', 1105, 'msg.payload = pms.queryHistorian(msg.req.query || {}); return msg;'),
  ...stApi('st-analytics', 'get', '/api/pms/analytics', 1150, 'msg.payload = pms.getAnalytics(); return msg;'),
  { id: 'st-resp-json', type: 'http response', z: 'tab-pms-standalone', name: 'JSON Response', statusCode: '', headers: { 'Content-Type': 'application/json; charset=utf-8' }, x: 760, y: 790, wires: [] },

  ...stApi('st-csv-master', 'get', '/api/pms/export/master.csv', 1210, 'msg.payload = pms.exportMasterCsv(); msg.headers = { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\\"TFG_Vietnam_PMS_Master_Mapping.csv\\"" }; return msg;', 'st-resp-csv'),
  ...stApi('st-csv-sat', 'get', '/api/pms/export/sat.csv', 1260, 'msg.payload = pms.exportSatCsv(); msg.headers = { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\\"TFG_Vietnam_PMS_SAT_Verification.csv\\"" }; return msg;', 'st-resp-csv'),
  ...stApi('st-csv-hist', 'get', '/api/pms/historian/export.csv', 1310, 'msg.payload = pms.exportHistorianCsv(msg.req.query || {}); msg.headers = { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\\"TFG_PMS_Historian_Query.csv\\"" }; return msg;', 'st-resp-csv'),
  ...stApi('st-csv-dt', 'get', '/api/pms/export/downtime-bm01.csv', 1360, 'msg.payload = pms.exportDowntimeBm01Csv(msg.req.query || {}); msg.headers = { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\\"BM-TV-DT-01_PMS_Downtime.csv\\"" }; return msg;', 'st-resp-csv'),
  { id: 'st-resp-csv', type: 'http response', z: 'tab-pms-standalone', name: 'CSV Response', statusCode: '200', headers: {}, x: 760, y: 1285, wires: [] }
];

fs.writeFileSync(path.join(ROOT, 'flows_standalone.json'), JSON.stringify(standaloneFlows, null, 2) + '\n', 'utf8');
console.log(`Built flows_standalone.json (${standaloneFlows.length} core-only nodes, ${Math.round(Buffer.byteLength(JSON.stringify(standaloneFlows)) / 1024)} KB).`);
