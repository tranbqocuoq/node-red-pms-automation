'use strict';

/**
 * Instant Zero-Cache GitHub-to-Local Node-RED Sync Bridge
 * - Detects new commits on GitHub in ~1-5 seconds via Git Smart HTTP (/info/refs?service=git-upload-pack)
 *   (444 bytes, Cache-Control: no-cache, NO GitHub REST API 60/hr rate limit, NO git binary required!)
 * - Downloads flows_standalone.json directly from the immutable commit SHA URL (0-second CDN cache lag!)
 * - Upserts ONLY the "PMS Automation (Standalone)" tab via Node-RED Admin API (/flow), keeping Flow 1 untouched.
 * - Triggers automatic zero-F5 reload on any open /pms browser tab via buildVersion change!
 *
 * Usage:
 *   node scripts/sync-local-nodered.js           # One-shot instant sync
 *   node scripts/sync-local-nodered.js --watch   # Auto-sync every 5s whenever a new commit is pushed
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_REPO = 'tranbqocuoq/node-red-pms-automation';
const DEFAULT_BRANCH = 'main';
const DEFAULT_FLOW_PATH = 'flows_standalone.json';

let cachedToken = '';

function getConfig(opts = {}) {
  return {
    nrUrl: (opts.nrUrl || process.env.NR_URL || 'http://127.0.0.1:1880').replace(/\/+$/, ''),
    nrToken: opts.nrToken !== undefined ? opts.nrToken : (process.env.NR_TOKEN || cachedToken || ''),
    nrUser: opts.nrUser !== undefined ? opts.nrUser : (process.env.NR_USER || ''),
    nrPass: opts.nrPass !== undefined ? opts.nrPass : (process.env.NR_PASS || ''),
    repo: opts.repo || process.env.PMS_REPO || DEFAULT_REPO,
    branch: opts.branch || process.env.PMS_BRANCH || DEFAULT_BRANCH,
    flowPath: opts.flowPath || process.env.PMS_FLOW_PATH || DEFAULT_FLOW_PATH,
    flowUrl: opts.flowUrl || process.env.PMS_FLOW_URL || '',
    localFlowFile: opts.localFlowFile !== undefined ? opts.localFlowFile : (process.env.PMS_FLOW_FILE || ''),
    pollIntervalMs: Number(opts.pollIntervalMs || process.env.SYNC_INTERVAL_MS) || 5000
  };
}

function nrHeaders(token) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Node-RED-API-Version': 'v2' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function loginNodeRed(nrUrl, username, password) {
  const res = await fetch(`${nrUrl}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      client_id: 'node-red-admin',
      grant_type: 'password',
      scope: '*',
      username,
      password
    })
  });
  if (!res.ok) {
    throw new Error(`Dang nhap Node-RED (${nrUrl}/auth/token) that bai: HTTP ${res.status} — kiem tra lai Username/Password`);
  }
  const data = await res.json();
  if (!data || !data.access_token) {
    throw new Error('Node-RED /auth/token khong tra ve access_token');
  }
  cachedToken = data.access_token;
  return data.access_token;
}

/**
 * Resolves the latest commit SHA on GitHub with ZERO CDN cache and ZERO REST API rate limits.
 */
async function resolveLatestCommitSha(repo, branch) {
  const url = `https://github.com/${repo}.git/info/refs?service=git-upload-pack`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'git/2.40.0', 'Cache-Control': 'no-cache' },
    cache: 'no-store'
  });
  if (!res.ok) {
    throw new Error(`Git ref check failed (${url}): HTTP ${res.status}`);
  }
  const text = await res.text();
  const re = new RegExp(`([0-9a-f]{40})\\s+refs/heads/${branch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  const match = text.match(re);
  if (!match) {
    throw new Error(`Branch 'refs/heads/${branch}' not found on ${repo}`);
  }
  return match[1];
}

async function fetchSourceFlowJson(cfg, knownSha = null) {
  if (cfg.localFlowFile) {
    const raw = fs.readFileSync(path.resolve(cfg.localFlowFile), 'utf8');
    return { sha: 'local', raw, nodes: JSON.parse(raw) };
  }

  let sha = knownSha;
  let url = cfg.flowUrl;
  if (!url) {
    sha = sha || (await resolveLatestCommitSha(cfg.repo, cfg.branch));
    // Immutable commit-SHA raw URL has 0-second CDN lag!
    url = `https://raw.githubusercontent.com/${cfg.repo}/${sha}/${cfg.flowPath}`;
  }

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to fetch flow from ${url}: HTTP ${res.status}`);
  }
  const raw = await res.text();
  return { sha: sha || 'custom-url', raw, nodes: JSON.parse(raw) };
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

async function syncOnce(opts = {}, knownSha = null) {
  const cfg = getConfig(opts);
  let token = cfg.nrToken;
  if (!token && cfg.nrUser && cfg.nrPass) {
    token = await loginNodeRed(cfg.nrUrl, cfg.nrUser, cfg.nrPass);
  }
  let headers = nrHeaders(token);
  const { sha, raw, nodes } = await fetchSourceFlowJson(cfg, knownSha);

  let existingRes = await fetch(`${cfg.nrUrl}/flows`, { headers });
  if (existingRes.status === 401 && cfg.nrUser && cfg.nrPass) {
    token = await loginNodeRed(cfg.nrUrl, cfg.nrUser, cfg.nrPass);
    headers = nrHeaders(token);
    existingRes = await fetch(`${cfg.nrUrl}/flows`, { headers });
  }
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

  await new Promise((r) => setTimeout(r, 700));
  const scadaRes = await fetch(`${cfg.nrUrl}/pms`);
  const statusRes = await fetch(`${cfg.nrUrl}/api/pms/status`);
  const statusJson = statusRes.ok ? await statusRes.json() : null;

  return {
    action,
    sha,
    tabId,
    tabLabel: targetTab.label,
    nrUrl: cfg.nrUrl,
    buildVersion: statusJson?.buildVersion ?? null,
    scadaStatus: scadaRes.status,
    onlineMeters: statusJson?.totals?.onlineMeters ?? 0,
    totalMeters: statusJson?.totals?.totalMeters ?? 35,
    flowHash: raw.length + ':' + sha
  };
}

async function main() {
  const watchMode = process.argv.includes('--watch') || process.env.PMS_WATCH === '1';
  const cfg = getConfig();
  let lastSha = null;
  let busy = false;

  const checkAndSync = async (force = false) => {
    if (busy) return;
    busy = true;
    try {
      let currentSha = null;
      if (!cfg.localFlowFile && !cfg.flowUrl) {
        currentSha = await resolveLatestCommitSha(cfg.repo, cfg.branch);
        if (!force && currentSha === lastSha) return;
      }

      const result = await syncOnce({}, currentSha);
      lastSha = result.sha;
      const ts = new Date().toLocaleTimeString('vi-VN', { hour12: false });
      console.log(
        `[${ts}] [PMS Auto-Sync] ${result.action} @ ${String(result.sha).slice(0, 7)} (build ${result.buildVersion || 'n/a'}) -> ` +
          `SCADA ${result.nrUrl}/pms [HTTP ${result.scadaStatus}] | Online: ${result.onlineMeters}/${result.totalMeters}`
      );
      if (force) {
        console.log(`[PMS Auto-Sync] Node-RED Tab: ${result.nrUrl}/#flow/${result.tabId}`);
      }
    } catch (err) {
      const ts = new Date().toLocaleTimeString('vi-VN', { hour12: false });
      console.error(`[${ts}] [PMS Auto-Sync ERROR] ${err.message}`);
      if (!watchMode) process.exit(1);
    } finally {
      busy = false;
    }
  };

  await checkAndSync(true);

  if (watchMode) {
    console.log(
      `[PMS Auto-Sync] Dang theo doi GitHub (${cfg.repo}@${cfg.branch}) moi ${cfg.pollIntervalMs / 1000}s (0s cache lag, tu reload /pms khong can F5). Nhan Ctrl+C de dung.`
    );
    setInterval(() => checkAndSync(false), cfg.pollIntervalMs);
  }
}

if (require.main === module) {
  main();
}

module.exports = { syncOnce, resolveLatestCommitSha };
