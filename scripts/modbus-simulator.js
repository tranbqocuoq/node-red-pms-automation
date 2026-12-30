'use strict';

/**
 * Standalone Modbus TCP Slave Simulator for PMS Power Meters (Grid + MDB1/MDB2/MDB3)
 * Run with: npm run modbus:sim
 * Default port: 1502 (non-privileged; override via MODBUS_SIM_PORT)
 */

const net = require('net');
const { encodeFloat32 } = require('../lib/modbus-tcp');

const PORT = Number(process.env.MODBUS_SIM_PORT) || 1502;
const HOST = process.env.MODBUS_SIM_HOST || '0.0.0.0';

function createModbusSimulatorServer({ port = PORT, host = HOST } = {}) {
  const holdingRegisters = new Uint16Array(100);
  let step = 0;

  const writeF32 = (addr, val) => {
    const [hi, lo] = encodeFloat32(val);
    holdingRegisters[addr] = hi;
    holdingRegisters[addr + 1] = lo;
  };

  const updateValues = () => {
    step += 1;
    const wave = Math.sin(step * 0.25);

    // Grid Meter (0..9)
    writeF32(0, 400.4 + wave * 1.2); // V_L1
    writeF32(2, 399.9 - wave * 0.9); // V_L2
    writeF32(4, 400.2 + wave * 0.7); // V_L3
    writeF32(6, 50.0 + wave * 0.02); // Freq Hz
    writeF32(8, 56.5 + wave * 0.8); // TR-01 Temp °C

    // MDB1 (10..21)
    writeF32(10, 445 + wave * 18); // kW
    writeF32(12, 260 + wave * 10); // kVAR
    writeF32(14, 0.86); // PF
    writeF32(16, 742 + wave * 20); // I_L1
    writeF32(18, 740 + wave * 18); // I_L2
    writeF32(20, 744 + wave * 19); // I_L3

    // MDB2 (22..33)
    writeF32(22, 315 + wave * 12);
    writeF32(24, 175 + wave * 8);
    writeF32(26, 0.87);
    writeF32(28, 520 + wave * 14);
    writeF32(30, 518 + wave * 12);
    writeF32(32, 522 + wave * 13);

    // MDB3 (34..45)
    writeF32(34, 190 + wave * 9);
    writeF32(36, 98 + wave * 5);
    writeF32(38, 0.89);
    writeF32(40, 308 + wave * 10);
    writeF32(42, 306 + wave * 10);
    writeF32(44, 309 + wave * 9);
  };

  updateValues();
  const timer = setInterval(updateValues, 1000);
  timer.unref();

  const server = net.createServer((socket) => {
    socket.on('data', (req) => {
      if (req.length < 12) return;
      const txId = req.readUInt16BE(0);
      const protocolId = req.readUInt16BE(2);
      const unitId = req.readUInt8(6);
      const fc = req.readUInt8(7);

      if (fc === 3 || fc === 4) {
        const start = req.readUInt16BE(8);
        const qty = req.readUInt16BE(10);
        if (start + qty > holdingRegisters.length) {
          const ex = Buffer.alloc(9);
          ex.writeUInt16BE(txId, 0);
          ex.writeUInt16BE(protocolId, 2);
          ex.writeUInt16BE(3, 4);
          ex.writeUInt8(unitId, 6);
          ex.writeUInt8(fc | 0x80, 7);
          ex.writeUInt8(0x02, 8); // Illegal data address
          socket.write(ex);
          return;
        }
        const byteCount = qty * 2;
        const resp = Buffer.alloc(9 + byteCount);
        resp.writeUInt16BE(txId, 0);
        resp.writeUInt16BE(protocolId, 2);
        resp.writeUInt16BE(3 + byteCount, 4);
        resp.writeUInt8(unitId, 6);
        resp.writeUInt8(fc, 7);
        resp.writeUInt8(byteCount, 8);
        for (let i = 0; i < qty; i++) {
          resp.writeUInt16BE(holdingRegisters[start + i], 9 + i * 2);
        }
        socket.write(resp);
      } else if (fc === 6) {
        const addr = req.readUInt16BE(8);
        const val = req.readUInt16BE(10);
        if (addr < holdingRegisters.length) {
          holdingRegisters[addr] = val;
        }
        socket.write(req.subarray(0, 12));
      }
    });
  });

  server.on('close', () => clearInterval(timer));

  return {
    server,
    holdingRegisters,
    listen: () =>
      new Promise((resolve) => {
        server.listen(port, host, () => resolve(server.address()));
      }),
    close: () =>
      new Promise((resolve) => {
        clearInterval(timer);
        server.close(() => resolve());
      })
  };
}

if (require.main === module) {
  const sim = createModbusSimulatorServer();
  sim.listen().then((addr) => {
    console.log(`[PMS Modbus TCP Simulator] Listening on ${addr.address}:${addr.port}`);
  });
}

module.exports = { createModbusSimulatorServer };
