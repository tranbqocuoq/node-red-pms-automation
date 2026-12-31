'use strict';

/**
 * Syncs PMS Standalone flow from GitHub directly into a running local Node-RED instance
 * via the official Node-RED Admin HTTP API (/flows, /flow).
 *
 * Usage:
 *   node scripts/sync-local-nodered.js                  # One-shot sync into http://127.0.0.1:1880
 *   node scripts/sync-local-nodered.js --watch          # Auto-sync every 15s whenever GitHub updates
 *   NR_URL=http://127.0.0.1:1880 NR_TOKEN=... node scripts/sync-local-nodered.js
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_FLOW_URL =
  'https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/flows_standalone.json';

function getConfig(opts = {}) {
  return {
    nrUrl: (opts.nrUrl || process.env.NR_URL || 'http://127.0.0.1:1880').replace(/\/+$/, ''),
    nrToken: opts.nrToken !== undefined ? opts.nrToken : (process.env.NR_TOKEN || ''),
    flowUrl: opts.flowUrl || process.env.PMS_FLOW_URL || DEFAULT_FLOW_URL,
    localFlowFile: opts.localFlowFile !== undefined ? opts.localFlowFile : (process.env.PMS_FLOW_FILE || ''),
    pollIntervalMs: Number(opts.pollIntervalMs || process.env.SYNC_INTERVAL_MS) || 15000
  };
}

function nrHeaders(token) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Node-RED-API-Version': 'v2' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function fetchSourceFlowJson(cfg) {
  if (cfg.localFlowFile) {
    const raw = fs.readFileSync(path.resolve(cfg.localFlowFile), 'utf8');
    return { raw, nodes: JSON.parse(raw) };
  }
  const url = `${cfg.flowUrl}?t=${Date.now()}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to fetch flow from ${cfg.flowUrl}: HTTP ${res.status}`);
  }
  const raw = await res.text();
  return { raw, nodes: JSON.parse(raw) };
}

function buildTabPayload(allNodes, overrideTabId = null) {
  const tabNode = allNodes.find((n) => n.type === 'tab');
  if (!tabNode) throw new Error('Source flow JSON has no tab node');

  const tabId = overrideTabId || tabNode.id;
  const tabChildNodes = allNodes
    .filter((n) => n.z === tabNode.id)
    .map((n) => ({ ...n, z: tabId }));
  const configs = allNodes.filter((n) => n.type !== 'tab' && !n.z);

  const payload = {
    label: tabNode.label,
    disabled: Boolean(tabNode.disabled),
    info: tabNode.info || '',
    nodes: tabChildNodes,
    configs
  };
  if (overrideTabId) payload.id = overrideTabId;
  return { tabLabel: tabNode.label, payload };
}

async function syncOnce(opts = {}) {
  const cfg = getConfig(opts);
  const headers = nrHeaders(cfg.nrToken);
  const { raw, nodes } = await fetchSourceFlowJson(cfg);

  const existingRes = await fetch(`${cfg.nrUrl}/flows`, { headers });
  if (!existingRes.ok) {
    throw new Error(`Cannot reach Node-RED Admin API at ${cfg.nrUrl}/flows (HTTP ${existingRes.status})`);
  }
  const existingBody = await existingRes.json();
  const existingFlows = Array.isArray(existingBody) ? existingBody : existingBody.flows || [];

  const targetTab = nodes.find((n) => n.type === 'tab');
  const existingTab = existingFlows.find((n) => n.type === 'tab' && n.label === targetTab.label);

  let action;
  let tabId;

  if (existingTab) {
    const { payload } = buildTabPayload(nodes, existingTab.id);
    const putRes = await fetch(`${cfg.nrUrl}/flow/${encodeURIComponent(existingTab.id)}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload)
    });
    if (!putRes.ok) {
      throw new Error(`PUT /flow/${existingTab.id} failed: HTTP ${putRes.status} ${await putRes.text()}`);
    }
    const updated = await putRes.json();
    action = 'UPDATED';
    tabId = updated.id || existingTab.id;
  } else {
    const { payload } = buildTabPayload(nodes, null);
    const postRes = await fetch(`${cfg.nrUrl}/flow`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    if (!postRes.ok) {
      throw new Error(`POST /flow failed: HTTP ${postRes.status} ${await postRes.text()}`);
    }
    const created = await postRes.json();
    action = 'INSTALLED';
    tabId = created.id;
  }

  // Verify live SCADA endpoint
  await new Promise((r) => setTimeout(r, 700));
  const scadaRes = await fetch(`${cfg.nrUrl}/pms`);
  const statusRes = await fetch(`${cfg.nrUrl}/api/pms/status`);
  const statusJson = statusRes.ok ? await statusRes.json() : null;

  return {
    action,
    tabId,
    tabLabel: targetTab.label,
    nrUrl: cfg.nrUrl,
    flowHash: raw.length + ':' + raw.slice(0, 64),
    scadaStatus: scadaRes.status,
    totalKw: statusJson?.summary?.totalKw ?? null
  };
}

async function main() {
  const watchMode = process.argv.includes('--watch') || process.env.PMS_WATCH === '1';
  const cfg = getConfig();
  let lastHash = null;

  const run = async () => {
    try {
      const { raw } = await fetchSourceFlowJson(cfg);
      const hash = raw.length + ':' + raw.slice(0, 64);
      if (watchMode && hash === lastHash) return;

      const result = await syncOnce();
      lastHash = result.flowHash;
      console.log(
        `[PMS Sync] ${result.action} tab "${result.tabLabel}" (id=${result.tabId}) -> ` +
          `SCADA ${result.nrUrl}/pms [HTTP ${result.scadaStatus}] | Live Load: ${result.totalKw ?? 'starting'} kW`
      );
      console.log(`[PMS Sync] Editor tab: ${result.nrUrl}/#flow/${result.tabId}`);
    } catch (err) {
      console.error(`[PMS Sync ERROR] ${err.message}`);
      if (!watchMode) process.exit(1);
    }
  };

  await run();

  if (watchMode) {
    console.log(`[PMS Sync] Watching GitHub every ${cfg.pollIntervalMs / 1000}s for updates... (Ctrl+C to stop)`);
    setInterval(run, cfg.pollIntervalMs);
  }
}

if (require.main === module) {
  main();
}

module.exports = { syncOnce };
