'use strict';

/**
 * Validates flows.json structural integrity:
 * - Valid JSON array
 * - Unique node IDs
 * - Every tab/group/page reference exists
 * - Every wire destination exists
 */

const fs = require('fs');
const path = require('path');

const flowsPath = path.join(__dirname, '..', 'flows.json');
const flows = JSON.parse(fs.readFileSync(flowsPath, 'utf8'));

if (!Array.isArray(flows)) {
  throw new Error('flows.json must be a JSON array');
}

const byId = new Map();
for (const node of flows) {
  if (!node.id || !node.type) {
    throw new Error(`Node missing id or type: ${JSON.stringify(node)}`);
  }
  if (byId.has(node.id)) {
    throw new Error(`Duplicate node id: ${node.id}`);
  }
  byId.set(node.id, node);
}

let wireCount = 0;
for (const node of flows) {
  if (node.z && !byId.has(node.z)) {
    throw new Error(`Node ${node.id} (${node.type}) references missing tab z=${node.z}`);
  }
  if (Array.isArray(node.wires)) {
    for (const outputs of node.wires) {
      for (const targetId of outputs) {
        if (!byId.has(targetId)) {
          throw new Error(`Node ${node.id} wires to missing target ${targetId}`);
        }
        wireCount += 1;
      }
    }
  }
  if (Array.isArray(node.links)) {
    for (const targetId of node.links) {
      if (!byId.has(targetId)) {
        throw new Error(`Link node ${node.id} links to missing target ${targetId}`);
      }
    }
  }
  for (const refKey of ['ui', 'page', 'group', 'theme', 'broker']) {
    if (refKey === 'broker' && node.type === 'mqtt-broker') continue;
    if (node[refKey] && typeof node[refKey] === 'string' && !byId.has(node[refKey])) {
      throw new Error(`Node ${node.id} (${node.type}) references missing ${refKey}=${node[refKey]}`);
    }
  }
}

const tabs = flows.filter((n) => n.type === 'tab').map((n) => n.label);
const uiPages = flows.filter((n) => n.type === 'ui-page').map((n) => `${n.name} (${n.path})`);

console.log(`flows.json validated successfully!`);
console.log(`- Total nodes: ${flows.length}`);
console.log(`- Total wires: ${wireCount}`);
console.log(`- Flow tabs (${tabs.length}): ${tabs.join(' | ')}`);
console.log(`- Dashboard pages (${uiPages.length}): ${uiPages.join(' | ')}`);
