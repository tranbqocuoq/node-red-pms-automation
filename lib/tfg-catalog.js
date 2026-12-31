'use strict';

/**
 * TFG Vietnam Feed Mill — Master Engineering Catalog
 * Authoritative plant assets (6 Transformers, 35 Tracked Meters / 76 Modbus Nodes,
 * 5 Edge Gateways, TR-5 Shedding Candidates, ISA-18.2 SOPs, FAT/SAT Checklist,
 * and Schneider PM2230 / Multi-meter Register Map).
 *
 * IMPORTANT: Contains ONLY static engineering specifications (nameplate, CT, topology, Modbus IDs).
 * No live measurements are hardcoded or fabricated here.
 */

const PLANT_META = {
  name: 'Nhà máy Thức ăn Chăn nuôi TFG Vietnam — PMS / SCADA',
  installedKw: 14831.4,
  totalTransformerKva: 16060,
  totalCapacitorKvar: 7410,
  genKva: 110,
  genInA: 158.8,
  totalModbusNodes: 76,
  nodeBreakdown: '29 PM2230 • 28 MFM • 6 PFR • 12 Rly • 1 ATS'
};

const TRANSFORMERS = [
  {
    id: 'TR.1', msbId: 'MSB-01', mdbId: 'MDB3', name: 'TR.1 — Nhà trạm Tầng trệt',
    kva: 4000, inA: 5774, acb: 'ACB 4P 6300A', ct: '6000/5A', kvarMax: 1950,
    stepsTotal: 12, mdbName: 'MDB3 (TW1 • 3,307.2 kW)', meLoadKw: 488.8,
    meDesc: '18 tủ M&E (MCC-ACP1 150kW, DB-TW1-1 84.4kW, LP-OFF 75kW, WH1/2, ELV...)',
    hasGen: true, genKva: 110, genInA: 158.8, gw: 'GW-PMS-01', bus: 'BUS-1A', slaveId: 1,
    integrity: 'A', note: 'Tích hợp nguồn dự phòng GEN 110 kVA qua ATS 4P 250A (Bus Ưu tiên 320A).'
  },
  {
    id: 'TR.2', msbId: 'MSB-02', mdbId: 'MDB2', name: 'TR.2 — Nhà trạm Tầng trệt',
    kva: 3500, inA: 5052, acb: 'ACB 4P 5000A', ct: 'F-1: 5000/5A • F-2: 1200/5A', kvarMax: 1490,
    stepsTotal: 12, mdbName: 'MDB2 (TW1 • 2,942.1 kW)', meLoadKw: 0,
    meDesc: 'F-2 Spare 1250AT (Dự phòng)', hasGen: false, gw: 'GW-PMS-01', bus: 'BUS-1B', slaveId: 21,
    integrity: 'A', note: 'Cấp nguồn MDB2 (192 lộ gồm 41 lộ Extruder 902.8 kW).'
  },
  {
    id: 'TR.3', msbId: 'MSB-03', mdbId: 'MDB2-TW2', name: 'TR.3 — Nhà trạm Tầng trệt',
    kva: 2500, inA: 3608, acb: 'ACB 4P 4000A', ct: 'F-1: 3000/5A • F-2: 250/5A', kvarMax: 1200,
    stepsTotal: 10, mdbName: 'MDB2-TW2 (2,010.9 kW)', meLoadKw: 120.0,
    meDesc: 'DB-TW2-1 (120 kW)', hasGen: false, gw: 'GW-PMS-01', bus: 'BUS-1B', slaveId: 23,
    integrity: 'B', note: 'Cấp MDB2-TW2 (bỏ cụm Extruder) + DB-TW2-1.'
  },
  {
    id: 'TR.4', msbId: 'MSB-04', mdbId: 'MDB3-TW2', name: 'TR.4 — Nhà trạm Tầng trệt',
    kva: 3500, inA: 5052, acb: 'ACB 4P 5000A', ct: 'F-1: 4000/5A • F-2: 500/5A', kvarMax: 1490,
    stepsTotal: 12, mdbName: 'MDB3-TW2 (3,306.1 kW)', meLoadKw: 0,
    meDesc: 'F-2 Spare 500AT (Dự phòng)', hasGen: false, gw: 'GW-PMS-01', bus: 'BUS-1B', slaveId: 25,
    integrity: 'B', note: 'Đối xứng 1:1 với MDB3 Tháp 1.'
  },
  {
    id: 'TR-5', msbId: 'MSB-05', mdbId: 'MDB1', name: 'TR-5 — Trạm Silo CN11',
    kva: 2000, inA: 2887, acb: 'ACB 4P 3200A', ct: 'Cần chốt MCT F-1..F-10', kvarMax: 1000,
    stepsTotal: 10, mdbName: 'MDB1 (Silo CN11 • 1,685.6 kW)', meLoadKw: 644.5,
    meDesc: '8 tủ M&E (MCC-BOL 200kW, MCC-ACP2 150kW, PUMP-LAKE 86kW, WWT-BL 75kW, DRUM 1/2...)',
    hasGen: false, gw: 'GW-PMS-04', bus: 'BUS-4B', slaveId: 11,
    integrity: 'A', note: 'ĐIỂM NÓNG QUÁ TẢI: Tổng đặt 2,330.1 kW (109.6% @PF 0.85 / 98.1% @PF 0.95). Cần sa thải phụ tải đỉnh!'
  },
  {
    id: 'TR-6', msbId: 'MSB-06', mdbId: 'LP-FF', name: 'TR-6 — Trạm Kiosk 3 khoang',
    kva: 560, inA: 808, acb: 'ACB 3P 1000A', ct: 'Tổng 1000/5A (xác nhận)', kvarMax: 280,
    stepsTotal: 6, mdbName: 'LP-FF (PCCC 200kW) & DB-UT (75kW)', meLoadKw: 315.0,
    meDesc: 'LP-FF (PCCC 200kW cáp chống cháy), DB-UT (75kW), 4 tủ phụ trợ',
    hasGen: false, gw: 'GW-PMS-05', bus: 'BUS-5A', slaveId: 1,
    integrity: 'D', note: 'Trạm Kiosk ngoài trời kết nối cáp quang Single-mode cắt sét lan truyền.'
  }
];

const METERS = [
  // 6 MSB Main Multi-meters
  { id: 'PMS-MSB01-M00', panel: 'MSB-01', feeder: 'Tổng 6300A', tag: 'MSB-01', name: 'Tổng MSB-01 (TR.1 + 18 MFM)', model: 'Antaco Multi-meter', ratedKw: 3796.0, ct: '6000/5A', terminal: 'MSB-01', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 1, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB', conflict: 'Cần xác nhận model MFM cụ thể trên hồ sơ hoàn công Antaco.' },
  { id: 'PMS-MSB02-M00', panel: 'MSB-02', feeder: 'Tổng 5000A', tag: 'MSB-02', name: 'Tổng MSB-02 (TR.2)', model: 'Antaco Multi-meter', ratedKw: 2942.1, ct: '5000/5A', terminal: 'MSB-02', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 21, integrity: 'D', parentMsb: 'MSB-02', type: 'MSB', conflict: 'Cần xác nhận model MFM cụ thể.' },
  { id: 'PMS-MSB03-M00', panel: 'MSB-03', feeder: 'Tổng 4000A', tag: 'MSB-03', name: 'Tổng MSB-03 (TR.3)', model: 'Antaco Multi-meter', ratedKw: 2130.9, ct: '3000/5A', terminal: 'MSB-03', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 23, integrity: 'D', parentMsb: 'MSB-03', type: 'MSB', conflict: 'Cần xác nhận model MFM cụ thể.' },
  { id: 'PMS-MSB04-M00', panel: 'MSB-04', feeder: 'Tổng 5000A', tag: 'MSB-04', name: 'Tổng MSB-04 (TR.4)', model: 'Antaco Multi-meter', ratedKw: 3306.1, ct: '4000/5A', terminal: 'MSB-04', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 25, integrity: 'D', parentMsb: 'MSB-04', type: 'MSB', conflict: 'Cần xác nhận model MFM cụ thể.' },
  { id: 'PMS-MSB05-M00', panel: 'MSB-05', feeder: 'Tổng 3200A', tag: 'MSB-05', name: 'Tổng MSB-05 (TR-5 Silo CN11)', model: 'Antaco Multi-meter', ratedKw: 2330.1, ct: '3200/5A?', terminal: 'MSB-05', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 11, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB', conflict: 'Cảnh báo quá tải TR-5 (109.6% @PF 0.85). Cần chốt MCT từng lộ F-1..F-10.' },
  { id: 'PMS-MSB06-M00', panel: 'MSB-06', feeder: 'Tổng 1000A', tag: 'MSB-06', name: 'Tổng MSB-06 (TR-6 Kiosk PCCC)', model: 'Antaco Multi-meter', ratedKw: 315.0, ct: '1000/5A?', terminal: 'MSB-06', gw: 'GW-PMS-05', bus: 'BUS-5A', slave: 1, integrity: 'D', parentMsb: 'MSB-06', type: 'MSB', conflict: 'Xác nhận MCT tổng 1000/5A & các lộ nhánh.' },

  // MDB1 (TW1 Silo CN11)
  { id: 'PMS-TW1-MDB1-M00', panel: 'MDB1', feeder: '-DM (Tổng)', tag: 'MDB1', name: 'Tổng ACB 2500A Silo CN11 (138 lộ)', model: 'Schneider PM2230', ratedKw: 1685.6, ct: '2500/5A (Cl 1.0)', terminal: '-X61', gw: 'GW-PMS-04', bus: 'BUS-4A', slave: 1, integrity: 'A', parentMsb: 'MSB-05', type: 'MDB', conflict: '' },

  // MDB2 (TW1 — 10x PM2230)
  { id: 'PMS-TW1-MDB2-M00', panel: 'MDB2', feeder: '-DM (Tổng)', tag: 'MDB2', name: 'Tổng ACB 5000A Micrologic 6.0E', model: 'Schneider PM2230', ratedKw: 2942.1, ct: '5000/5A (Cl 0.5)', terminal: '-X60', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 1, integrity: 'A', parentMsb: 'MSB-02', type: 'MDB', conflict: '' },
  { id: 'PMS-TW1-MDB2-F01', panel: 'MDB2', feeder: '-DM1/F1', tag: 'GH1110', name: 'Hammer Mill L1 (Type K Y-D)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A (Cl 1.0)', terminal: '-X61', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 2, integrity: 'A', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW1-MDB2-F02', panel: 'MDB2', feeder: '-DM2/F2', tag: 'GH1210', name: 'Hammer Mill L2 (Type K Y-D)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A (Cl 1.0)', terminal: '-X62', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 3, integrity: 'A', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW1-MDB2-F03', panel: 'MDB2', feeder: '-DM3/F3', tag: 'GH1310', name: 'Hammer Mill L3 (Type K Y-D)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A (Cl 1.0)', terminal: '-X63', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 4, integrity: 'A', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW1-MDB2-F04', panel: 'MDB2', feeder: '-DM4/F4', tag: 'GH1410', name: 'Hammer Mill L4 (Type K Y-D)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A (Cl 1.0)', terminal: '-X64', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 5, integrity: 'A', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW1-MDB2-F05', panel: 'MDB2', feeder: '-DM5/F5', tag: 'EX223', name: 'Extruder FFS (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 200, ct: '400/5A?', terminal: '-X65', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 6, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'EXTRUDER', conflict: 'Cần xác nhận tỷ số CT thực địa (400/5A).' },
  { id: 'PMS-TW1-MDB2-F06', panel: 'MDB2', feeder: '-DM6/F6', tag: 'GPV1510', name: 'Pulverizer L5 (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 160, ct: '300-400/5A?', terminal: '-X66', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 7, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: 'Cần xác nhận tỷ số CT (300/5A hay 400/5A).' },
  { id: 'PMS-TW1-MDB2-F07', panel: 'MDB2', feeder: '-DM7/F7', tag: 'EH105', name: 'HM Extruder Corn (Type K)', model: 'Schneider PM2230', ratedKw: 160, ct: '300-400/5A?', terminal: '-X67', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 8, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'EXTRUDER', conflict: 'Cần xác nhận tỷ số CT thực địa.' },
  { id: 'PMS-TW1-MDB2-F08', panel: 'MDB2', feeder: '-DM8/F8', tag: 'EH205', name: 'HM Extruder FFS (Type K)', model: 'Schneider PM2230', ratedKw: 160, ct: '300-400/5A?', terminal: '-X68', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 9, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'EXTRUDER', conflict: 'Bản vẽ B-26 ghi nhầm EH206; xác nhận tỷ số CT.' },
  { id: 'PMS-TW1-MDB2-F09', panel: 'MDB2', feeder: '-DM9/F9', tag: 'EX123', name: 'Extruder Corn (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 160, ct: '300-400/5A?', terminal: '-X69', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 10, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'EXTRUDER', conflict: 'Cần xác nhận tỷ số CT thực địa.' },

  // MDB3 (TW1 — 6x PM2230)
  { id: 'PMS-TW1-MDB3-M00', panel: 'MDB3', feeder: '-DM (Tổng)', tag: 'MDB3', name: 'Tổng ACB 5000A MDB3 (206 lộ)', model: 'Schneider PM2230', ratedKw: 3307.2, ct: '5000/5A*', terminal: '-X60', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 11, integrity: 'D', parentMsb: 'MSB-01', type: 'MDB', conflict: 'Mâu thuẫn CT: SLD A-03 ghi Class 0.5 30VA vs B-01 ghi Class 1.0 50VA.' },
  { id: 'PMS-TW1-MDB3-F01', panel: 'MDB3', feeder: '-DM1/F1', tag: 'PM1117', name: 'Pellet Mill L1 (Type M)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X61', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 12, integrity: 'D', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: 'Mâu thuẫn công suất: Bảng dây Type M ghi 450 kW vs SLD ghi 350 kW.' },
  { id: 'PMS-TW1-MDB3-F02', panel: 'MDB3', feeder: '-DM2/F2', tag: 'PM1217', name: 'Pellet Mill L2 (Type M)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X61/-X62', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 13, integrity: 'D', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: 'Mâu thuẫn 350 vs 450 kW & kiểm tra thứ tự F2/F3 thực tế.' },
  { id: 'PMS-TW1-MDB3-F03', panel: 'MDB3', feeder: '-DM3/F3', tag: 'PM1317', name: 'Pellet Mill L3 (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X62', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 14, integrity: 'A', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW1-MDB3-F04', panel: 'MDB3', feeder: '-DM4/F4', tag: 'PM1417', name: 'Pellet Mill L4 (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X62/-X63', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 15, integrity: 'A', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW1-MDB3-F05', panel: 'MDB3', feeder: '-DM5/F5', tag: 'PM1517', name: 'Pellet Mill L5 (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X63', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 16, integrity: 'A', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: '' },

  // MDB2-TW2 (6x PM2230 Derived [B])
  { id: 'PMS-TW2-MDB2-M00', panel: 'MDB2-TW2', feeder: 'T2-DM', tag: 'MDB2-TW2', name: 'Tổng MDB2 Tháp 2 (Bỏ Extruder)', model: 'Schneider PM2230', ratedKw: 2010.9, ct: '4000/5A', terminal: '-X60', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 1, integrity: 'B', parentMsb: 'MSB-03', type: 'MDB', conflict: '' },
  { id: 'PMS-TW2-MDB2-F01', panel: 'MDB2-TW2', feeder: 'T2-DM1/F1', tag: 'T2-GH1110', name: 'Hammer Mill L1 (TW2)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A', terminal: '-X61', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 2, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW2-MDB2-F02', panel: 'MDB2-TW2', feeder: 'T2-DM2/F2', tag: 'T2-GH1210', name: 'Hammer Mill L2 (TW2)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A', terminal: '-X62', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 3, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW2-MDB2-F03', panel: 'MDB2-TW2', feeder: 'T2-DM3/F3', tag: 'T2-GH1310', name: 'Hammer Mill L3 (TW2)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A', terminal: '-X63', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 4, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW2-MDB2-F04', panel: 'MDB2-TW2', feeder: 'T2-DM4/F4', tag: 'T2-GH1410', name: 'Hammer Mill L4 (TW2)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A', terminal: '-X64', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 5, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW2-MDB2-F06', panel: 'MDB2-TW2', feeder: 'T2-DM6/F6', tag: 'T2-GPV1510', name: 'Pulverizer L5 (TW2)', model: 'Schneider PM2230', ratedKw: 160, ct: '400/5A', terminal: '-X66', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 6, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },

  // MDB3-TW2 (6x PM2230 Derived [B])
  { id: 'PMS-TW2-MDB3-M00', panel: 'MDB3-TW2', feeder: 'T2-DM', tag: 'MDB3-TW2', name: 'Tổng MDB3 Tháp 2 (Đối xứng 1:1)', model: 'Schneider PM2230', ratedKw: 3306.1, ct: '5000/5A', terminal: '-X60', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 11, integrity: 'B', parentMsb: 'MSB-04', type: 'MDB', conflict: '' },
  { id: 'PMS-TW2-MDB3-F01', panel: 'MDB3-TW2', feeder: 'T2-DM1/F1', tag: 'T2-PM1117', name: 'Pellet Mill L1 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X61', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 12, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW2-MDB3-F02', panel: 'MDB3-TW2', feeder: 'T2-DM2/F2', tag: 'T2-PM1217', name: 'Pellet Mill L2 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X61/-X62', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 13, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW2-MDB3-F03', panel: 'MDB3-TW2', feeder: 'T2-DM3/F3', tag: 'T2-PM1317', name: 'Pellet Mill L3 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X62', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 14, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW2-MDB3-F04', panel: 'MDB3-TW2', feeder: 'T2-DM4/F4', tag: 'T2-PM1417', name: 'Pellet Mill L4 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X62/-X63', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 15, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW2-MDB3-F05', panel: 'MDB3-TW2', feeder: 'T2-DM5/F5', tag: 'T2-PM1517', name: 'Pellet Mill L5 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X63', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 16, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' }
];

const GATEWAYS = [
  { id: 'GW-PMS-01', loc: 'Phòng MSB Tầng lầu (MSB-01..04)', ip: '10.20.10.11', port: 502, pollMs: 2000, enabled: false, link: 'Ethernet Cat6A (VLAN PMS)', ports: 4, nodes: 35, buses: ['BUS-1A: MSB-01 MFM (ID 1–20)', 'BUS-1B: MSB-02..04 MFM (ID 21–30)', 'BUS-1C: 4× Mikro PFR120 + RX233/R201 (ID 41–52)', 'BUS-1D: SmartGen ATS / GEN (ID 61–62)'], sampleMeter: 'PMS-MSB01-M00' },
  { id: 'GW-PMS-02', loc: 'Phòng Điện TW1 (EL. +5.40m)', ip: '10.20.10.12', port: 502, pollMs: 2000, enabled: false, link: 'Ethernet / SFP (VLAN PMS)', ports: 2, nodes: 16, buses: ['BUS-2A: MDB2 10× PM2230 (-X60..X69, ID 1–10, 19200 8E1)', 'BUS-2B: MDB3 6× PM2230 (-X60..X63, ID 11–16, 19200 8E1)'], sampleMeter: 'PMS-TW1-MDB3-F01' },
  { id: 'GW-PMS-03', loc: 'Phòng Điện TW2 (EL. +5.40m)', ip: '10.20.10.13', port: 502, pollMs: 2000, enabled: false, link: 'Ethernet / SFP (VLAN PMS)', ports: 2, nodes: 12, buses: ['BUS-3A: MDB2-TW2 6× PM2230 (ID 1–6, 19200 8E1)', 'BUS-3B: MDB3-TW2 6× PM2230 (ID 11–16, 19200 8E1)'], sampleMeter: 'PMS-TW2-MDB3-M00' },
  { id: 'GW-PMS-04', loc: 'Trạm Silo CN11 (MSB-05 & MDB1)', ip: '10.20.10.14', port: 502, pollMs: 2000, enabled: false, link: 'Cáp quang Single-Mode (SFP)', ports: 2, nodes: 7, buses: ['BUS-4A: MDB1 1× PM2230 (-X61, ID 1, 19200 8E1)', 'BUS-4B: MSB-05 MFM + PFR120 (ID 11–25, 9600 8E1)'], sampleMeter: 'PMS-TW1-MDB1-M00' },
  { id: 'GW-PMS-05', loc: 'Trạm Kiosk TR-6 (MSB-06)', ip: '10.20.10.15', port: 502, pollMs: 2000, enabled: false, link: 'Cáp quang Single-Mode (SFP)', ports: 2, nodes: 6, buses: ['BUS-5A: MSB-06 MFM (ID 1–10)', 'BUS-5B: PFR120 + DI Cửa/Quạt Kiosk (ID 11–12)'], sampleMeter: 'PMS-MSB06-M00' }
];

const SHEDS = [
  { id: 'MCC-BOL', kw: 200 },
  { id: 'MCC-ACP2', kw: 150 },
  { id: 'PUMP-LAKE', kw: 86 },
  { id: 'WWT-BL', kw: 75 }
];

const TARIFFS = {
  qd2892: { low: 1166, norm: 1814, high: 3348 },
  spec: { low: 1100, norm: 1738, high: 3171 }
};

// Standard Schneider PM2230 Float32 Big-Endian Holding Register Map (0-based offsets = register - 1)
const PM2230_REGISTERS = [
  { reg: 3000, field: 'ia', label: 'I_A', unit: 'A' },
  { reg: 3002, field: 'ib', label: 'I_B', unit: 'A' },
  { reg: 3004, field: 'ic', label: 'I_C', unit: 'A' },
  { reg: 3010, field: 'iavg', label: 'I_Avg', unit: 'A' },
  { reg: 3020, field: 'vab', label: 'V_AB', unit: 'V' },
  { reg: 3022, field: 'vbc', label: 'V_BC', unit: 'V' },
  { reg: 3024, field: 'vca', label: 'V_CA', unit: 'V' },
  { reg: 3060, field: 'kw', label: 'P_Total', unit: 'kW' },
  { reg: 3068, field: 'kvar', label: 'Q_Total', unit: 'kVAr' },
  { reg: 3076, field: 'kva', label: 'S_Total', unit: 'kVA' },
  { reg: 3084, field: 'pf', label: 'PF_Total', unit: '—' },
  { reg: 3110, field: 'hz', label: 'Freq', unit: 'Hz' },
  { reg: 2700, field: 'kwh', label: 'kWh_Import', unit: 'kWh' },
  { reg: 21300, field: 'thdi', label: 'THD_I', unit: '%' },
  { reg: 21322, field: 'thdv', label: 'THD_V', unit: '%' }
];

const SOP = {
  overload: [
    'Xác nhận tải thực tại MSB (kVA, dòng 3 pha) và nhiệt độ cuộn dây MBA.',
    'Sa thải lộ M&E không thiết yếu theo thứ tự đã duyệt (MCC-BOL, MCC-ACP2, PUMP-LAKE, WWT-BL với TR-5).',
    'Kiểm tra số cấp PFR120 đang đóng, nâng cos φ để giảm kVA.',
    'Giãn khởi động động cơ lớn; theo dõi đến khi tải < 85%.'
  ],
  harmonic: [
    'Đọc phổ H5/H7 tại MDB2/MDB3, đối chiếu biến tần đang chạy.',
    'Kiểm tra dòng và nhiệt độ tụ, cuộn kháng lọc; tụ phồng hoặc nóng thì cô lập cấp đó.',
    'Cân nhắc khóa bớt cấp tụ đang gây cộng hưởng (chuyển PFR120 sang Manual).',
    'Lập lịch đo chất lượng điện theo IEEE 519 tại điểm đấu nối.'
  ],
  gen: [
    'Cắt bớt tải trên Bus Ưu tiên 320A cho đến khi GEN < 75%.',
    'Theo dõi tần số, điện áp, nhiệt độ nước làm mát và mức nhiên liệu GEN.',
    'Không đóng thêm tải lớn; xác nhận liên động ATS 4P 250A.',
    'Khi lưới phục hồi ổn định mới cho ATS chuyển về.'
  ],
  gateway: [
    'Ping địa chỉ IP gateway từ PMS Server; kiểm tra cổng Core Switch VLAN PMS.',
    'Kiểm tra nguồn UPS 24VDC và đèn link (SFP/quang với GW-04, GW-05).',
    'Dữ liệu trên màn hình đang giữ giá trị cuối, không dùng để thao tác.',
    'Sau khi phục hồi, kiểm tra Store-and-Forward đã bù dữ liệu.'
  ],
  comm: [
    'Kiểm tra cáp RS-485 (22+, 23-, 24 SHLD), Slave ID, baud và parity.',
    'Kiểm tra điện trở cuối 120Ω và tiếp địa SHLD một đầu.',
    'Đọc thử thanh ghi 3000 bằng công cụ Modbus.'
  ],
  demand: [
    'Hoãn khởi động động cơ lớn đến hết chu kỳ 15 phút.',
    'Sa thải phụ tải không thiết yếu.',
    'Rà lại lịch chạy máy để tránh chồng tải, nhất là giờ cao điểm 17:30–22:30.'
  ],
  pf: [
    'Kiểm tra PFR120: chế độ Auto, C/k, số cấp đóng.',
    'Đo dòng từng cấp tụ, thay tụ hoặc contactor hỏng.',
    'Theo dõi cos φ tích lũy kỳ hóa đơn, giữ ≥ 0.90.'
  ]
};

const CHECKLIST_DATA = [
  {
    phase: 'Giai đoạn 0: Khảo sát & Chốt Hồ sơ Mâu thuẫn (Bắt buộc)',
    items: [
      { id: 'c0_1', text: 'Xác nhận model chính xác của 28 Multi-meter trong MSB-01..06 & module RS-485 của Mikro RX233/R201.' },
      { id: 'c0_2', text: 'Kiểm tra nameplate thực tế PM1117 & PM1217 (350 kW hay 450 kW) và thứ tự F2/F3 trên MDB3.' },
      { id: 'c0_3', text: 'Chốt Class CT tổng MDB3 5000/5A (A-03 Cl 0.5 vs B-01 Cl 1.0) & CT nhánh F5..F9 của MDB2.' },
      { id: 'c0_4', text: 'Chốt tỷ số MCT các lộ nhánh F-1..F-10 của MSB-05 và MSB-06 trên bản vẽ hoàn công.' }
    ]
  },
  {
    phase: 'Giai đoạn 1: Hạ tầng Cáp RS-485 & Cáp quang Single-Mode',
    items: [
      { id: 'c1_1', text: 'Kéo cáp xoắn đôi chống nhiễu RS-485 (120Ω) tách máng động lực ≥300mm; nối tiếp địa SHLD 1 đầu duy nhất.' },
      { id: 'c1_2', text: 'Lắp điện trở đầu cuối 120Ω tại nút cuối trên cả 11 nhánh Bus RS-485.' },
      { id: 'c1_3', text: 'Kéo cáp quang Single-Mode từ Core Switch PMS (PCCB1) tới Trạm CN11 (GW-PMS-04) & Kiosk TR-6 (GW-PMS-05).' }
    ]
  },
  {
    phase: 'Giai đoạn 2: Lắp đặt 5 Edge Gateway & Phân vùng VLAN PMS',
    items: [
      { id: 'c2_1', text: 'Lắp đặt và cấp nguồn dự phòng UPS 24VDC cho 5 Gateway (GW-PMS-01..05, IP 10.20.10.11..15).' },
      { id: 'c2_2', text: 'Cấu hình VLAN PMS độc lập trên Core Switch, tách biệt hoàn toàn với mạng PLC Mitsubishi iQ-R.' },
      { id: 'c2_3', text: 'Khóa quyền Read-Only (Modbus FC03/04) từ PMS Server xuống đồng hồ PM để chống ghi đè CT.' }
    ]
  },
  {
    phase: 'Giai đoạn 3: Máy chủ PMS, TimescaleDB & Bộ đệm Ngoại tuyến',
    items: [
      { id: 'c3_1', text: 'Cài đặt Polling Engine (chu kỳ 2s Realtime, 15 phút Demand) + cơ sở dữ liệu TimescaleDB/PostgreSQL.' },
      { id: 'c3_2', text: 'Cấu hình công thức cân bằng tổn thất ΔP (MSB F-1 vs MDB Main) và SEC (kWh/tấn) từ cân SCALE 1–7.' }
    ]
  },
  {
    phase: 'Giai đoạn 4: Tích hợp Digital Twin SUPPER 2.7.4 & Phân quyền P70',
    items: [
      { id: 'c4_1', text: 'Kết nối WebSocket/REST API đẩy lớp phủ Heatmap tải PMS lên mô hình 3D 6 MBA / 6 MSB / 5 MDB.' },
      { id: 'c4_2', text: 'Đồng bộ phân quyền P70/PRO183 (Khách chỉ xem, Kỹ sư/Admin cấu hình ngưỡng & thao tác).' }
    ]
  },
  {
    phase: 'Giai đoạn 5: Nghiệm thu FAT / SAT Hiện trường',
    items: [
      { id: 'c5_1', text: 'Quét 100% 76 nút Modbus: tỷ lệ lỗi CRC/Timeout < 0.1%, chu kỳ quét ≤ 2 giây.' },
      { id: 'c5_2', text: 'Kiểm tra cực tính CT bằng ampe kìm True-RMS: sai số < 1.5%, P > 0, PF ∈ [0.70–1.00].' },
      { id: 'c5_3', text: 'Kiểm thử ngưỡng cảnh báo TR-5 (85%/95%), GEN 110 kVA (75%), THD_V > 5% & ngắt mạng 15 phút (Store-and-Forward).' }
    ]
  }
];

module.exports = {
  PLANT_META,
  TRANSFORMERS,
  METERS,
  GATEWAYS,
  SHEDS,
  TARIFFS,
  PM2230_REGISTERS,
  SOP,
  CHECKLIST_DATA
};
