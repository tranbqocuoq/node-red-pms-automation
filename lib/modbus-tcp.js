'use strict';

/**
 * Pure Node.js Modbus TCP Client (Zero native dependencies)
 * - Supports FC03 (Read Holding Registers), FC04 (Read Input Registers), FC06 (Write Single Register)
 * - IEEE-754 Float32 decoding (ABCD Big-Endian & CDAB Word-Swapped)
 * - Includes Schneider Electric PM2230 standard register reader (3000..3110, 2700, 21300, 21322)
 */

const net = require('net');

let transactionCounter = 1;

function nextTransactionId() {
  transactionCounter = (transactionCounter % 65535) + 1;
  return transactionCounter;
}

function buildReadRequest(transactionId, unitId, functionCode, startAddress, quantity) {
  const buf = Buffer.alloc(12);
  buf.writeUInt16BE(transactionId, 0);
  buf.writeUInt16BE(0, 2);
  buf.writeUInt16BE(6, 4);
  buf.writeUInt8(unitId, 6);
  buf.writeUInt8(functionCode, 7);
  buf.writeUInt16BE(startAddress, 8);
  buf.writeUInt16BE(quantity, 10);
  return buf;
}

function buildWriteSingleRegisterRequest(transactionId, unitId, address, value) {
  const buf = Buffer.alloc(12);
  buf.writeUInt16BE(transactionId, 0);
  buf.writeUInt16BE(0, 2);
  buf.writeUInt16BE(6, 4);
  buf.writeUInt8(unitId, 6);
  buf.writeUInt8(6, 7);
  buf.writeUInt16BE(address, 8);
  buf.writeUInt16BE(value & 0xffff, 10);
  return buf;
}

function sendModbusFrame({ host, port = 502, timeoutMs = 2000, frame }) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    const chunks = [];
    let settled = false;

    const finish = (err, data) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(data);
    };

    socket.setTimeout(timeoutMs);
    socket.on('timeout', () => finish(new Error(`Modbus TCP timeout connecting to ${host}:${port}`)));
    socket.on('error', (err) => finish(err));
    socket.on('data', (chunk) => {
      chunks.push(chunk);
      const full = Buffer.concat(chunks);
      if (full.length < 6) return;
      const expectedLength = 6 + full.readUInt16BE(4);
      if (full.length >= expectedLength) finish(null, full.subarray(0, expectedLength));
    });

    socket.connect(port, host, () => socket.write(frame));
  });
}

async function readHoldingRegisters({ host, port = 502, unitId = 1, startAddress = 0, quantity = 10, timeoutMs = 2000 }) {
  const txId = nextTransactionId();
  const frame = buildReadRequest(txId, unitId, 3, startAddress, quantity);
  const resp = await sendModbusFrame({ host, port, timeoutMs, frame });

  if (resp.length < 9) throw new Error('Modbus TCP response too short');
  const fc = resp.readUInt8(7);
  if (fc & 0x80) throw new Error(`Modbus exception code 0x${resp.readUInt8(8).toString(16)}`);

  const byteCount = resp.readUInt8(8);
  const data = resp.subarray(9, 9 + byteCount);
  const registers = [];
  for (let i = 0; i + 1 < data.length; i += 2) registers.push(data.readUInt16BE(i));
  return { registers, buffer: data };
}

async function writeSingleRegister({ host, port = 502, unitId = 1, address, value, timeoutMs = 2000 }) {
  const txId = nextTransactionId();
  const frame = buildWriteSingleRegisterRequest(txId, unitId, address, value);
  const resp = await sendModbusFrame({ host, port, timeoutMs, frame });
  const fc = resp.readUInt8(7);
  if (fc & 0x80) throw new Error(`Modbus write exception code 0x${resp.readUInt8(8).toString(16)}`);
  return { address: resp.readUInt16BE(8), value: resp.readUInt16BE(10) };
}

function decodeFloat32(registers, offset = 0, wordSwap = false) {
  const hi = registers[offset] ?? 0;
  const lo = registers[offset + 1] ?? 0;
  const buf = Buffer.alloc(4);
  if (wordSwap) {
    buf.writeUInt16BE(lo, 0);
    buf.writeUInt16BE(hi, 2);
  } else {
    buf.writeUInt16BE(hi, 0);
    buf.writeUInt16BE(lo, 2);
  }
  const val = buf.readFloatBE(0);
  return Number.isFinite(val) ? Math.round(val * 1000) / 1000 : null;
}

function encodeFloat32(value, wordSwap = false) {
  const buf = Buffer.alloc(4);
  buf.writeFloatBE(Number(value), 0);
  const hi = buf.readUInt16BE(0);
  const lo = buf.readUInt16BE(2);
  return wordSwap ? [lo, hi] : [hi, lo];
}

/**
 * Reads standard Schneider Electric PM2230 Float32 Big-Endian register blocks:
 *   - Block A (2999, qty 114 -> regs 3000..3113): I_A/B/C/Avg, V_AB/BC/CA, P/Q/S/PF, Freq
 *   - Block B (2699, qty 2   -> reg  2700): kWh Import
 *   - Block C (21299, qty 26 -> regs 21300..21325): THD_I, THD_V (optional, skipped gracefully if unsupported)
 */
async function readSchneiderPm2230({ host, port = 502, unitId = 1, registerOffset = -1, wordSwap = false, scaleKw = 1, timeoutMs = 2000 }) {
  const baseA = 3000 + registerOffset;
  const blkA = await readHoldingRegisters({ host, port, unitId, startAddress: baseA, quantity: 112, timeoutMs });
  const rA = blkA.registers;

  const out = {
    ia: decodeFloat32(rA, 0, wordSwap),       // 3000
    ib: decodeFloat32(rA, 2, wordSwap),       // 3002
    ic: decodeFloat32(rA, 4, wordSwap),       // 3004
    iavg: decodeFloat32(rA, 10, wordSwap),    // 3010
    vab: decodeFloat32(rA, 20, wordSwap),     // 3020
    vbc: decodeFloat32(rA, 22, wordSwap),     // 3022
    vca: decodeFloat32(rA, 24, wordSwap),     // 3024
    kw: decodeFloat32(rA, 60, wordSwap),      // 3060
    kvar: decodeFloat32(rA, 68, wordSwap),    // 3068
    kva: decodeFloat32(rA, 76, wordSwap),     // 3076
    pf: decodeFloat32(rA, 84, wordSwap),      // 3084
    hz: decodeFloat32(rA, 110, wordSwap)      // 3110
  };
  if (out.kw !== null && scaleKw !== 1) out.kw = Math.round(out.kw * scaleKw * 1000) / 1000;

  try {
    const blkB = await readHoldingRegisters({ host, port, unitId, startAddress: 2700 + registerOffset, quantity: 2, timeoutMs });
    out.kwh = decodeFloat32(blkB.registers, 0, wordSwap);
  } catch (_) { /* optional energy register */ }

  try {
    const blkC = await readHoldingRegisters({ host, port, unitId, startAddress: 21300 + registerOffset, quantity: 24, timeoutMs });
    out.thdi = decodeFloat32(blkC.registers, 0, wordSwap);
    out.thdv = decodeFloat32(blkC.registers, 22, wordSwap);
  } catch (_) { /* optional harmonics register */ }

  return out;
}

/**
 * Legacy helper kept for backward compatibility with local Modbus simulator tests (0..45)
 */
async function readPmsMeterBlock({ host, port = 1502, unitId = 1, timeoutMs = 2000 }) {
  const { registers } = await readHoldingRegisters({ host, port, unitId, startAddress: 0, quantity: 46, timeoutMs });
  const readPanel = (id, base) => ({
    id,
    kw: decodeFloat32(registers, base),
    kvar: decodeFloat32(registers, base + 2),
    pf: decodeFloat32(registers, base + 4),
    iL1: decodeFloat32(registers, base + 6),
    iL2: decodeFloat32(registers, base + 8),
    iL3: decodeFloat32(registers, base + 10)
  });
  return {
    grid: {
      vL1: decodeFloat32(registers, 0),
      vL2: decodeFloat32(registers, 2),
      vL3: decodeFloat32(registers, 4),
      freq: decodeFloat32(registers, 6),
      transformerTempC: decodeFloat32(registers, 8)
    },
    panels: [readPanel('MDB1', 10), readPanel('MDB2', 22), readPanel('MDB3', 34)]
  };
}

/**
 * Tests raw TCP reachability to a Modbus TCP gateway (e.g. 10.20.10.11:502).
 */
function testTcpConnection({ host, port = 502, timeoutMs = 1500 }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const socket = new net.Socket();
    let done = false;
    const finish = (ok, error = null) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ ok, host, port: Number(port), latencyMs: Date.now() - t0, error });
    };
    socket.setTimeout(timeoutMs);
    socket.on('timeout', () => finish(false, `Timeout sau ${timeoutMs}ms (${host}:${port})`));
    socket.on('error', (err) => finish(false, err.code ? `${err.code}: ${err.message}` : err.message));
    socket.connect(Number(port), host, () => finish(true, null));
  });
}

module.exports = {
  readHoldingRegisters,
  writeSingleRegister,
  decodeFloat32,
  encodeFloat32,
  readSchneiderPm2230,
  readPmsMeterBlock,
  testTcpConnection
};
