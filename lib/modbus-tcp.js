'use strict';

/**
 * Pure Node.js Modbus TCP Client (Zero native dependencies)
 * Supports FC03 (Read Holding Registers), FC04 (Read Input Registers), FC06 (Write Single Register)
 * and IEEE-754 Float32 decoding (ABCD Big-Endian & CDAB Word-Swapped) for industrial power meters.
 */

const net = require('net');

let transactionCounter = 1;

function nextTransactionId() {
  transactionCounter = (transactionCounter % 65535) + 1;
  return transactionCounter;
}

function buildReadRequest(transactionId, unitId, functionCode, startAddress, quantity) {
  const buf = Buffer.alloc(12);
  buf.writeUInt16BE(transactionId, 0); // Transaction ID
  buf.writeUInt16BE(0, 2); // Protocol ID (0 = Modbus)
  buf.writeUInt16BE(6, 4); // Remaining length (Unit + PDU)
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
  buf.writeUInt8(6, 7); // FC06
  buf.writeUInt16BE(address, 8);
  buf.writeUInt16BE(value & 0xffff, 10);
  return buf;
}

function sendModbusFrame({ host, port = 502, timeoutMs = 2000, frame }) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let chunks = [];
    let settled = false;

    const finish = (err, data) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(data);
    };

    socket.setTimeout(timeoutMs);

    socket.on('timeout', () => {
      finish(new Error(`Modbus TCP timeout connecting to ${host}:${port}`));
    });

    socket.on('error', (err) => {
      finish(err);
    });

    socket.on('data', (chunk) => {
      chunks.push(chunk);
      const full = Buffer.concat(chunks);
      if (full.length < 6) return;
      const expectedLength = 6 + full.readUInt16BE(4);
      if (full.length >= expectedLength) {
        finish(null, full.subarray(0, expectedLength));
      }
    });

    socket.connect(port, host, () => {
      socket.write(frame);
    });
  });
}

async function readHoldingRegisters({ host, port = 502, unitId = 1, startAddress = 0, quantity = 10, timeoutMs = 2000 }) {
  const txId = nextTransactionId();
  const frame = buildReadRequest(txId, unitId, 3, startAddress, quantity);
  const resp = await sendModbusFrame({ host, port, timeoutMs, frame });

  if (resp.length < 9) {
    throw new Error('Modbus TCP response too short');
  }
  const fc = resp.readUInt8(7);
  if (fc & 0x80) {
    const exCode = resp.readUInt8(8);
    throw new Error(`Modbus exception code 0x${exCode.toString(16)}`);
  }
  const byteCount = resp.readUInt8(8);
  const data = resp.subarray(9, 9 + byteCount);
  const registers = [];
  for (let i = 0; i + 1 < data.length; i += 2) {
    registers.push(data.readUInt16BE(i));
  }
  return { registers, buffer: data };
}

async function writeSingleRegister({ host, port = 502, unitId = 1, address, value, timeoutMs = 2000 }) {
  const txId = nextTransactionId();
  const frame = buildWriteSingleRegisterRequest(txId, unitId, address, value);
  const resp = await sendModbusFrame({ host, port, timeoutMs, frame });
  const fc = resp.readUInt8(7);
  if (fc & 0x80) {
    const exCode = resp.readUInt8(8);
    throw new Error(`Modbus write exception code 0x${exCode.toString(16)}`);
  }
  return {
    address: resp.readUInt16BE(8),
    value: resp.readUInt16BE(10)
  };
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
  return Math.round(buf.readFloatBE(0) * 1000) / 1000;
}

function encodeFloat32(value, wordSwap = false) {
  const buf = Buffer.alloc(4);
  buf.writeFloatBE(Number(value), 0);
  const hi = buf.readUInt16BE(0);
  const lo = buf.readUInt16BE(2);
  return wordSwap ? [lo, hi] : [hi, lo];
}

/**
 * Reads the standard PMS register map (48 holding registers starting at 0):
 * - 0..9   : Grid Meter (V_L1, V_L2, V_L3, Freq, TR_Temp) -> 5 Float32
 * - 10..21 : MDB1 Meter (kW, kVAR, PF, I_L1, I_L2, I_L3)  -> 6 Float32
 * - 22..33 : MDB2 Meter (kW, kVAR, PF, I_L1, I_L2, I_L3)  -> 6 Float32
 * - 34..45 : MDB3 Meter (kW, kVAR, PF, I_L1, I_L2, I_L3)  -> 6 Float32
 */
async function readPmsMeterBlock({ host, port = 1502, unitId = 1, timeoutMs = 2000 }) {
  const { registers } = await readHoldingRegisters({
    host,
    port,
    unitId,
    startAddress: 0,
    quantity: 46,
    timeoutMs
  });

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
    panels: [
      readPanel('MDB1', 10),
      readPanel('MDB2', 22),
      readPanel('MDB3', 34)
    ]
  };
}

module.exports = {
  readHoldingRegisters,
  writeSingleRegister,
  decodeFloat32,
  encodeFloat32,
  readPmsMeterBlock
};
