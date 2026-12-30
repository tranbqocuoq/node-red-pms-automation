'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createModbusSimulatorServer } = require('../scripts/modbus-simulator');
const modbusTcp = require('../lib/modbus-tcp');

test('Modbus TCP client reads Float32 PMS meter block from local simulator', async () => {
  const sim = createModbusSimulatorServer({ port: 0, host: '127.0.0.1' });
  const addr = await sim.listen();

  try {
    const block = await modbusTcp.readPmsMeterBlock({
      host: '127.0.0.1',
      port: addr.port,
      unitId: 1,
      timeoutMs: 2000
    });

    assert.ok(block.grid.vL1 > 395 && block.grid.vL1 < 405, `Unexpected V_L1: ${block.grid.vL1}`);
    assert.ok(block.grid.freq > 49.5 && block.grid.freq < 50.5, `Unexpected freq: ${block.grid.freq}`);
    assert.equal(block.panels.length, 3);
    assert.equal(block.panels[0].id, 'MDB1');
    assert.ok(block.panels[0].kw > 400 && block.panels[0].kw < 500);
    assert.equal(block.panels[1].id, 'MDB2');
    assert.equal(block.panels[2].id, 'MDB3');

    // Test FC06 Write Single Register roundtrip
    const writeRes = await modbusTcp.writeSingleRegister({
      host: '127.0.0.1',
      port: addr.port,
      unitId: 1,
      address: 80,
      value: 1234
    });
    assert.equal(writeRes.address, 80);
    assert.equal(writeRes.value, 1234);

    const readBack = await modbusTcp.readHoldingRegisters({
      host: '127.0.0.1',
      port: addr.port,
      unitId: 1,
      startAddress: 80,
      quantity: 1
    });
    assert.equal(readBack.registers[0], 1234);
  } finally {
    await sim.close();
  }
});
