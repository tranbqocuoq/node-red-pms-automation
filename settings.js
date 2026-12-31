'use strict';

const fs = require('fs');
const path = require('path');
const { TfgPmsSourceEngine } = require('./lib/pms-engine');
const modbusTcp = require('./lib/modbus-tcp');

process.env.MQTT_HOST = process.env.MQTT_HOST || '127.0.0.1';
process.env.MQTT_PORT = process.env.MQTT_PORT || '1883';

const logDir = path.join(__dirname, 'data', 'logs');
const publicDir = path.join(__dirname, 'public');
fs.mkdirSync(logDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

let buildVersion = 'dev';
try {
  buildVersion = require('./lib/build-version.json').buildVersion || 'dev';
} catch (_) {}

const pmsInstance = new TfgPmsSourceEngine(process.env, { buildVersion });

module.exports = {
  flowFile: 'flows.json',
  flowFilePretty: true,

  uiPort: Number(process.env.PORT) || 1880,
  uiHost: process.env.HOST || '0.0.0.0',

  credentialSecret: process.env.NR_CREDENTIAL_SECRET || 'tfg-pms-source-secret',

  httpAdminRoot: '/',
  httpNodeRoot: '/',

  functionGlobalContext: {
    pms: pmsInstance,
    modbusTcp,
    fs,
    path,
    pmsLogDir: logDir,
    pmsPublicDir: publicDir,
    pmsEnv: {
      mqttHost: process.env.MQTT_HOST,
      mqttPort: Number(process.env.MQTT_PORT),
      mqttEnabled: String(process.env.MQTT_ENABLED || 'false') === 'true',
      alertWebhookUrl: process.env.ALERT_WEBHOOK_URL || ''
    }
  },

  editorTheme: {
    page: { title: 'TFG Vietnam — Node-RED PMS Source' },
    header: { title: 'TFG Vietnam PMS / SCADA Source' },
    projects: { enabled: String(process.env.NR_PROJECTS_ENABLED || 'false') === 'true' }
  },

  logging: {
    console: {
      level: process.env.NR_LOG_LEVEL || 'info',
      metrics: false,
      audit: false
    }
  },

  diagnostics: { enabled: true, ui: true },
  runtimeState: { enabled: false, ui: false }
};
