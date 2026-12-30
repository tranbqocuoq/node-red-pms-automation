'use strict';

const fs = require('fs');
const path = require('path');
const { PmsEngine } = require('./lib/pms-engine');
const modbusTcp = require('./lib/modbus-tcp');

// Populate sensible env defaults so Node-RED ${ENV} placeholders always resolve cleanly
process.env.MQTT_HOST = process.env.MQTT_HOST || '127.0.0.1';
process.env.MQTT_PORT = process.env.MQTT_PORT || '1883';

// Ensure historian log directory exists
const logDir = path.join(__dirname, 'data', 'logs');
fs.mkdirSync(logDir, { recursive: true });

// Singleton PMS engine exposed to Node-RED function nodes via global.get('pms')
const pmsInstance = new PmsEngine(process.env);

module.exports = {
  flowFile: 'flows.json',
  flowFilePretty: true,

  uiPort: Number(process.env.PORT) || 1880,
  uiHost: process.env.HOST || '0.0.0.0',

  credentialSecret: process.env.NR_CREDENTIAL_SECRET || 'node-red-pms-dev-secret',

  httpAdminRoot: '/',
  httpNodeRoot: '/',

  functionGlobalContext: {
    pms: pmsInstance,
    modbusTcp,
    fs,
    path,
    pmsLogDir: logDir,
    pmsEnv: {
      mqttHost: process.env.MQTT_HOST || '127.0.0.1',
      mqttPort: Number(process.env.MQTT_PORT) || 1883,
      mqttEnabled: String(process.env.MQTT_ENABLED || 'false') === 'true',
      alertWebhookUrl: process.env.ALERT_WEBHOOK_URL || ''
    }
  },

  editorTheme: {
    page: {
      title: 'Node-RED PMS Automation'
    },
    header: {
      title: 'Industrial PMS Automation'
    },
    projects: {
      enabled: String(process.env.NR_PROJECTS_ENABLED || 'false') === 'true'
    }
  },

  logging: {
    console: {
      level: process.env.NR_LOG_LEVEL || 'info',
      metrics: false,
      audit: false
    }
  },

  diagnostics: {
    enabled: true,
    ui: true
  },

  runtimeState: {
    enabled: false,
    ui: false
  }
};
