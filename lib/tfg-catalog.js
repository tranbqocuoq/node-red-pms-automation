'use strict';

/**
 * TFG Vietnam Feed Mill — Master Engineering Catalog (Single Source of Truth)
 *
 * Authoritative plant specifications:
 * - 6 Transformers 22/0.4kV = 16,060 kVA + 1 GEN 110 kVA (In = 158.8A via ATS 4P 250A, Priority Bus 320A on MSB-01)
 * - Total Installed Load = 14,831.4 kW (13,251.9 kW Process/Tech + 1,579.5 kW M&E)
 * - Total Capacitor Banks = 7,410 kVAr across 74 real steps (16/13/12/13/12/8), 7% detuned reactors
 * - 71 Energy Meters (6 MSB Main + 36 MSB Branch + 5 MDB Main + 24 Heavy PM2230)
 *   + 19 Control/Protection Devices (6 PFR120 + 12 Mikro RX233/R201 + 1 SmartGen ATS/GEN)
 *   = 90 Modbus Nodes via 5 Edge Gateways (GW-PMS-01..05, isolated VLAN PMS; Single-Mode Fiber to CN11 & TR-6)
 * - 4 Data Integrity Tags: [A] Xác minh | [B] TW2 Suy diễn | [C] Thiết kế | [D] Cần chốt SAT
 *
 * IMPORTANT: Contains ONLY static engineering specifications (nameplate, CT, topology, Modbus IDs).
 * Unconfirmed MSB-01 branch nameplate kW/CT are explicitly left null / 'Chốt SAT' (never fabricated).
 */

const PLANT_META = {
  name: 'Nhà máy Thức ăn Chăn nuôi TFG Vietnam — EcoStruxure™ PMS / SCADA',
  installedKw: 14831.4,
  techKw: 13251.9,
  meKw: 1579.5,
  totalTransformerKva: 16060,
  totalCapacitorKvar: 7410,
  totalCapacitorSteps: 74,
  detunedReactorPct: 7,
  genKva: 110,
  genInA: 158.8,
  atsSpec: 'ATS 4P 250A',
  priorityBusA: 320,
  totalEnergyMeters: 71,
  totalControlDevices: 19,
  totalModbusNodes: 90,
  nodeBreakdown: '71 Đồng hồ (6 MSB Tổng + 36 MSB Nhánh + 5 MDB Tổng + 24 PM2230) + 19 ĐK/BV (6 PFR120 + 12 Rly + 1 ATS) = 90 Nút Modbus'
};

const TRANSFORMERS = [
  {
    id: 'TR.1', msbId: 'MSB-01', mdbId: 'MDB3', name: 'TR.1 — Nhà trạm Tầng trệt',
    kva: 4000, kvaAlt: null, inA: 5774, acb: 'ACB 4P 6300A', ct: '6000/5A',
    kvarMax: 1950,
    capSteps: [150, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120, 120],
    stepsTotal: 16,
    capDesc: '16 cấp [150 + 15×120] • Cuộn kháng lọc 7%',
    mdbKw: 3307.2, meLoadKw: 488.84, installedKw: 3796.0,
    mdbName: 'MDB3 (TW1 • 3,307.2 kW)',
    meDesc: '13 nhánh M&E/Ưu tiên (488.84 kW: DB-AC FR, MCC-ACP1 150kW, DB-TW1-1 84.4kW, LP-OFF 75kW, ATS-GEN110/DB-ELV/DB-FCC...)',
    hasGen: true, genKva: 110, genInA: 158.8, gw: 'GW-PMS-01', bus: 'BUS-1A', slaveId: 1,
    integrity: 'A',
    note: 'Tích hợp GEN 110 kVA (In = 158.8A) qua ATS 4P 250A vào Bus Ưu tiên 320A (#38). Kiểm tra lỗi SLD #37 tại F-2/3/5 (FR) & F-8 (250AF/160AT).'
  },
  {
    id: 'TR.2', msbId: 'MSB-02', mdbId: 'MDB2', name: 'TR.2 — Nhà trạm Tầng trệt',
    kva: 3500, kvaAlt: 3000, inA: 5052, acb: 'ACB 4P 5000A', ct: '5000/5A',
    kvarMax: 1490,
    capSteps: [150, 100, 100, 100, 100, 100, 120, 120, 120, 120, 120, 120, 120],
    stepsTotal: 13,
    capDesc: '13 cấp [150 + 5×100 + 7×120] • Cuộn kháng lọc 7%',
    mdbKw: 2942.1, meLoadKw: 0, installedKw: 2942.1,
    mdbName: 'MDB2 (TW1 • 2,942.1 kW, 41 lộ Extruder)',
    meDesc: 'F-2 Spare 1250AT (CT 1200/5A — Dự phòng)',
    hasGen: false, gw: 'GW-PMS-01', bus: 'BUS-1B', slaveId: 21,
    integrity: 'D',
    note: 'Mâu thuẫn [D]: SGL ghi 3,500 kVA vs LayoutTRMSB ghi 3,000 kVA — cần chốt nameplate SAT. Cấp MDB2 (gồm 41 lộ Extruder).'
  },
  {
    id: 'TR.3', msbId: 'MSB-03', mdbId: 'MDB2-TW2', name: 'TR.3 — Nhà trạm Tầng trệt',
    kva: 2500, kvaAlt: null, inA: 3608, acb: 'ACB 4P 4000A', ct: '3000/5A',
    kvarMax: 1200,
    capSteps: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
    stepsTotal: 12,
    capDesc: '12 cấp [100 + 11×100] • Cuộn kháng lọc 7%',
    mdbKw: 2010.9, meLoadKw: 120.0, installedKw: 2130.9,
    mdbName: 'MDB2-TW2 [B] (2,010.9 kW, bỏ Extruder)',
    meDesc: 'F-2 DB-TW2-1 (120.0 kW, CT 250/5A)',
    hasGen: false, gw: 'GW-PMS-01', bus: 'BUS-1B', slaveId: 24,
    integrity: 'B',
    note: 'Cấp MDB2-TW2 [B] (2,010.9 kW, bỏ cụm Extruder) + DB-TW2-1 (120.0 kW, CT 250/5A).'
  },
  {
    id: 'TR.4', msbId: 'MSB-04', mdbId: 'MDB3-TW2', name: 'TR.4 — Nhà trạm Tầng trệt',
    kva: 3500, kvaAlt: 3000, inA: 5052, acb: 'ACB 4P 5000A', ct: '4000/5A',
    kvarMax: 1490,
    capSteps: [150, 100, 100, 100, 100, 100, 120, 120, 120, 120, 120, 120, 120],
    stepsTotal: 13,
    capDesc: '13 cấp [150 + 5×100 + 7×120] • Cuộn kháng lọc 7%',
    mdbKw: 3306.1, meLoadKw: 0, installedKw: 3306.1,
    mdbName: 'MDB3-TW2 [B] (3,306.1 kW)',
    meDesc: 'F-2 Spare 500AT (CT 500/5A — Dự phòng)',
    hasGen: false, gw: 'GW-PMS-01', bus: 'BUS-1B', slaveId: 27,
    integrity: 'B',
    note: 'Mâu thuẫn [D]: SGL ghi 3,500 kVA vs LayoutTRMSB ghi 3,000 kVA. Cấp MDB3-TW2 [B] đối xứng 1:1 với MDB3 Tháp 1.'
  },
  {
    id: 'TR-5', msbId: 'MSB-05', mdbId: 'MDB1', name: 'TR-5 — Trạm Silo CN11',
    kva: 2000, kvaAlt: null, inA: 2887, acb: 'ACB 4P 3200A', ct: '3000/5A [A]',
    kvarMax: 1000,
    capSteps: [80, 80, 80, 80, 80, 80, 80, 80, 80, 80, 100, 100],
    stepsTotal: 12,
    capDesc: '12 cấp [80 + 9×80 + 2×100] • Cuộn kháng lọc 7%',
    mdbKw: 1685.6, meLoadKw: 644.46, installedKw: 2330.1,
    mdbName: 'MDB1 (Silo CN11 • 1,685.6 kW)',
    meDesc: '8 tủ M&E (644.46 kW: MCC-BOL 200, MCC-ACP2 150, PUMP-LAKE 86, MCC-WWT-BL 75, DRUM 1/2 2×50, LP-ITK 20.96, LP-BOL 12.5) + F-10 Spare',
    hasGen: false, gw: 'GW-PMS-04', bus: 'BUS-4B', slaveId: 11,
    integrity: 'A',
    note: 'ĐIỂM NÓNG QUÁ TẢI: 2,330.1 kW đặt → 109.6% @PF 0.85 / 98.1% @PF 0.95 (Ku = 0.80). Cần sa thải phụ tải đỉnh & nâng cos φ theo bước 80 kVAr/cấp!'
  },
  {
    id: 'TR-6', msbId: 'MSB-06', mdbId: 'LP-FF', name: 'TR-6 — Trạm Kiosk 3 khoang',
    kva: 560, kvaAlt: null, inA: 808, acb: 'ACB 3P 1000A', ct: '1000/5A [D]',
    kvarMax: 280,
    capSteps: [20, 20, 40, 40, 40, 40, 40, 40],
    stepsTotal: 8,
    capDesc: '8 cấp [20 + 20 + 6×40] • Cuộn kháng lọc 7%',
    mdbKw: 0, meLoadKw: 326.2, installedKw: 326.2,
    mdbName: '6 lộ M&E/PCCC (LP-FF FR 200kW, DB-UT 75kW...)',
    meDesc: 'LP-FF PCCC FR 200, DB-UT 75, LP-MTN 20.4, LP-PUMP 2 15, LP-BGH 12.5, LP-GBAG 3.3 = 326.2 kW',
    hasGen: false, gw: 'GW-PMS-05', bus: 'BUS-5A', slaveId: 1,
    integrity: 'D',
    note: 'Trạm Kiosk 3 khoang ngoài trời, truyền thông cáp quang Single-Mode chống sét lan truyền. Xác nhận CT tổng 1000/5A [D].'
  }
];

const SLD_DEFECTS = [
  { id: 'DEF-37A', code: '#37', panel: 'MSB-01', targets: ['PMS-MSB01-F02', 'PMS-MSB01-F03', 'PMS-MSB01-F05'], severity: 'HIGH', title: 'Lỗi SLD #37 — Cáp chống cháy FR vẽ nhầm cắt cháy ST/FA', detail: 'MSB-01 F-2 (DB-AC-NL), F-3 (DB-AC-TP), F-5 (DB-AC-PT) dùng cáp chống cháy FR nhưng bản vẽ bị gán nhầm tín hiệu cắt cháy ST/FA.' },
  { id: 'DEF-37B', code: '#37', panel: 'MSB-01', targets: ['PMS-MSB01-F08'], severity: 'MEDIUM', title: 'Lỗi SLD #37 — Sai khung MCCB F-8 (LP-WH1/RM)', detail: 'F-8 (LP-WH1/RM) ghi sai khung 150AF/160AT → bắt buộc hiệu chỉnh thành 250AF/160AT.' },
  { id: 'DEF-38', code: '#38', panel: 'MSB-01', targets: ['PMS-MSB01-F10', 'PMS-MSB01-F11', 'PMS-MSB01-F12'], severity: 'HIGH', title: 'Lưu ý #38 — Giới hạn GEN 110 kVA (158.8A) trên Bus Ưu tiên 320A', detail: 'Thanh cái Bus Ưu tiên định mức 320A nhưng nguồn GEN chỉ 110 kVA (158.8A qua ATS 4P 250A); cần khóa liên động phụ tải không vượt 75% (82.5 kVA).' },
  { id: 'CONF-PM', code: 'SAT', panel: 'MDB3', targets: ['PMS-TW1-MDB3-F01', 'PMS-TW1-MDB3-F02'], severity: 'MEDIUM', title: 'Mâu thuẫn công suất PM1117 & PM1217 (350 vs 450 kW)', detail: 'Bảng dây Type M ghi 450 kW trong khi SLD ghi 350 kW; đồng thời kiểm tra thứ tự F2/F3 thực tế.' },
  { id: 'CONF-CT3', code: 'SAT', panel: 'MDB3', targets: ['PMS-TW1-MDB3-M00'], severity: 'MEDIUM', title: 'Mâu thuẫn CT tổng MDB3 (Cl 0.5 vs Cl 1.0)', detail: 'SLD A-03 ghi 5000/5A Class 0.5 (30VA) còn B-01 ghi Class 1.0 (50VA).' },
  { id: 'CONF-EH', code: 'SAT', panel: 'MDB2', targets: ['PMS-TW1-MDB2-F08'], severity: 'LOW', title: 'Mâu thuẫn nhãn EH205 vs EH206 (B-26)', detail: 'Bản vẽ B-26 ghi nhầm tag EH206 cho lộ -DM8/F8 (thực tế EH205 — HM Extruder FFS).' },
  { id: 'CONF-TR24', code: 'SAT', panel: 'MSB-02/04', targets: ['PMS-MSB02-M00', 'PMS-MSB04-M00'], severity: 'HIGH', title: 'Mâu thuẫn công suất MBA TR.2 & TR.4 (3,500 vs 3,000 kVA)', detail: 'SGL ghi 3,500 kVA trong khi LayoutTRMSB ghi 3,000 kVA — cần chốt nameplate thực địa SAT.' }
];

// ============================================================================
// MASTER 71 ENERGY METERS
//   6 MSB Main + 36 MSB Branch (14+2+2+2+10+6) + 5 MDB Main + 24 Heavy PM2230 = 71
// ============================================================================
const METERS = [
  // ---- A. 6 MSB MAIN MULTI-METERS (6) ----
  { id: 'PMS-MSB01-M00', assetCode: 'TR1-MSB01-MAIN', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'Tổng 6300A', tag: 'MSB-01', name: 'Tổng MSB-01 (TR.1 • 4,000 kVA)', model: 'Antaco Multi-meter', ratedKw: 3796.0, ct: '6000/5A', terminal: 'MSB-01', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 1, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB', conflict: 'Xác nhận model MFM hoàn công Antaco. Tích hợp Bus Ưu tiên 320A / GEN 110 kVA (#38).' },
  { id: 'PMS-MSB02-M00', assetCode: 'TR2-MSB02-MAIN', plc: 'VLAN PMS Độc lập', panel: 'MSB-02', feeder: 'Tổng 5000A', tag: 'MSB-02', name: 'Tổng MSB-02 (TR.2 • 3,500/3,000 kVA)', model: 'Antaco Multi-meter', ratedKw: 2942.1, ct: '5000/5A', terminal: 'MSB-02', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 21, integrity: 'D', parentMsb: 'MSB-02', type: 'MSB', conflict: 'Mâu thuẫn MBA TR.2: 3,500 kVA (SGL) vs 3,000 kVA (LayoutTRMSB) & xác nhận model MFM.' },
  { id: 'PMS-MSB03-M00', assetCode: 'TR3-MSB03-MAIN', plc: 'VLAN PMS Độc lập', panel: 'MSB-03', feeder: 'Tổng 4000A', tag: 'MSB-03', name: 'Tổng MSB-03 (TR.3 • 2,500 kVA)', model: 'Antaco Multi-meter', ratedKw: 2130.9, ct: '3000/5A', terminal: 'MSB-03', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 24, integrity: 'D', parentMsb: 'MSB-03', type: 'MSB', conflict: 'Xác nhận model MFM hoàn công Antaco; tải chính MDB2-TW2 [B].' },
  { id: 'PMS-MSB04-M00', assetCode: 'TR4-MSB04-MAIN', plc: 'VLAN PMS Độc lập', panel: 'MSB-04', feeder: 'Tổng 5000A', tag: 'MSB-04', name: 'Tổng MSB-04 (TR.4 • 3,500/3,000 kVA)', model: 'Antaco Multi-meter', ratedKw: 3306.1, ct: '4000/5A', terminal: 'MSB-04', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 27, integrity: 'D', parentMsb: 'MSB-04', type: 'MSB', conflict: 'Mâu thuẫn MBA TR.4: 3,500 kVA (SGL) vs 3,000 kVA (LayoutTRMSB) & xác nhận model MFM.' },
  { id: 'PMS-MSB05-M00', assetCode: 'TR5-MSB05-MAIN', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'Tổng 3200A', tag: 'MSB-05', name: 'Tổng MSB-05 (TR-5 Silo CN11 • 2,000 kVA)', model: 'Antaco Multi-meter', ratedKw: 2330.1, ct: '3000/5A', terminal: 'MSB-05', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 11, integrity: 'A', parentMsb: 'MSB-05', type: 'MSB', conflict: 'ĐIỂM NÓNG QUÁ TẢI TR-5 (109.6% @PF 0.85 / 98.1% @PF 0.95). CT tổng 3000/5A đã xác minh [A].' },
  { id: 'PMS-MSB06-M00', assetCode: 'TR6-MSB06-MAIN', plc: 'VLAN PMS Độc lập', panel: 'MSB-06', feeder: 'Tổng 1000A', tag: 'MSB-06', name: 'Tổng MSB-06 (TR-6 Kiosk PCCC • 560 kVA)', model: 'Antaco Multi-meter', ratedKw: 326.2, ct: '1000/5A [D]', terminal: 'MSB-06', gw: 'GW-PMS-05', bus: 'BUS-5A', slave: 1, integrity: 'D', parentMsb: 'MSB-06', type: 'MSB', conflict: 'Cần chốt CT tổng 1000/5A [D] & model MFM Kiosk 3 khoang.' },

  // ---- B. 36 MSB BRANCH METERS ----
  // B1. MSB-01: 14 Branches (F-1 MDB3 + 13 M&E/Priority feeders; unconfirmed kW/CT marked null / [D] SAT)
  { id: 'PMS-MSB01-F01', assetCode: 'MSB01-F01-MDB3', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-1', tag: 'MSB01-F1', name: 'Cấp nguồn MDB3 (TW1 • 3,307.2 kW)', model: 'Antaco Multi-meter', ratedKw: 3307.2, ct: '5000/5A', terminal: 'MSB-01/F-1', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 2, integrity: 'A', parentMsb: 'MSB-01', type: 'MSB_BRANCH', isMdbFeed: true, targetMdb: 'PMS-TW1-MDB3-M00', conflict: '' },
  { id: 'PMS-MSB01-F02', assetCode: 'MSB01-F02-ACNL', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-2', tag: 'DB-AC-NL', name: 'Điều hòa Nguyên liệu (Cáp chống cháy FR)', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 18.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-2', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 3, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', isFireRated: true, defectCode: '#37', conflict: 'Lỗi SLD #37: Cáp chống cháy FR bị vẽ nhầm cắt cháy ST/FA — khóa bảo vệ PCCC; cần chốt kW/CT SAT.' },
  { id: 'PMS-MSB01-F03', assetCode: 'MSB01-F03-ACTP', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-3', tag: 'DB-AC-TP', name: 'Điều hòa Thành phẩm (Cáp chống cháy FR)', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 18.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-3', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 4, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', isFireRated: true, defectCode: '#37', conflict: 'Lỗi SLD #37: Cáp chống cháy FR bị vẽ nhầm cắt cháy ST/FA — khóa bảo vệ PCCC; cần chốt kW/CT SAT.' },
  { id: 'PMS-MSB01-F04', assetCode: 'MSB01-F04-ACP1', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-4', tag: 'MCC-ACP1', name: 'Máy nén khí 1 (M&E MSB-01)', model: 'Antaco Multi-meter', ratedKw: 150.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-4', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 5, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', conflict: 'Cần chốt vị trí lộ nhánh & tỷ số CT thực địa SAT trên hoàn công MSB-01.' },
  { id: 'PMS-MSB01-F05', assetCode: 'MSB01-F05-ACPT', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-5', tag: 'DB-AC-PT', name: 'Điều hòa Phụ trợ (Cáp chống cháy FR)', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 16.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-5', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 6, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', isFireRated: true, defectCode: '#37', conflict: 'Lỗi SLD #37: Cáp chống cháy FR bị vẽ nhầm cắt cháy ST/FA — khóa bảo vệ PCCC; cần chốt kW/CT SAT.' },
  { id: 'PMS-MSB01-F06', assetCode: 'MSB01-F06-TW11', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-6', tag: 'DB-TW1-1', name: 'Tủ M&E / Chiếu sáng Tháp 1', model: 'Antaco Multi-meter', ratedKw: 84.4, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-6', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 7, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', conflict: 'Cần chốt vị trí lộ nhánh & tỷ số CT thực địa SAT.' },
  { id: 'PMS-MSB01-F07', assetCode: 'MSB01-F07-OFF', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-7', tag: 'LP-OFF', name: 'Tủ Văn phòng (M&E MSB-01)', model: 'Antaco Multi-meter', ratedKw: 75.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-7', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 8, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', conflict: 'Cần chốt vị trí lộ nhánh & tỷ số CT thực địa SAT.' },
  { id: 'PMS-MSB01-F08', assetCode: 'MSB01-F08-WH1RM', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-8', tag: 'LP-WH1/RM', name: 'Kho Nguyên liệu WH1 (Sửa 250AF/160AT)', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 24.44, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-8', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 9, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', defectCode: '#37', conflict: 'Lỗi SLD #37: Ghi sai khung MCCB 150AF/160AT → bắt buộc sửa 250AF/160AT; cần chốt kW/CT SAT.' },
  { id: 'PMS-MSB01-F09', assetCode: 'MSB01-F09-WH2', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-9', tag: 'LP-WH2', name: 'Kho Thành phẩm WH2', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 20.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-9', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 10, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', conflict: 'Thuộc cụm M&E MSB-01 (488.84 kW) — chưa có bảng kW/CT riêng, cần chốt SAT.' },
  { id: 'PMS-MSB01-F10', assetCode: 'MSB01-F10-ATS', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-10', tag: 'ATS-GEN110', name: 'Bus Ưu tiên 320A — ATS 4P 250A / GEN 110 kVA', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 45.0, ct: '250/5A [C]', terminal: 'MSB-01/PRI', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 11, integrity: 'A', parentMsb: 'MSB-01', type: 'MSB_BRANCH', isPriorityBus: true, defectCode: '#38', conflict: 'Lưu ý #38: Giới hạn GEN 110 kVA (In = 158.8A) trên Bus Ưu tiên 320A — cấp độc lập không bị tắt khi cắt ACB lưới MSB-01.' },
  { id: 'PMS-MSB01-F11', assetCode: 'MSB01-F11-ELV', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-11', tag: 'DB-ELV', name: 'Hệ thống Điện nhẹ / BMS (Bus Ưu tiên 320A)', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 16.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/PRI-1', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 12, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', isPriorityBus: true, defectCode: '#38', conflict: 'Thuộc Bus Ưu tiên 320A (#38, cấp từ GEN 110 kVA khi mất lưới); cần chốt kW/CT SAT.' },
  { id: 'PMS-MSB01-F12', assetCode: 'MSB01-F12-FCC', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-12', tag: 'DB-FCC', name: 'Tủ Trung tâm PCCC / FCC (Bus Ưu tiên 320A • FR)', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 14.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/PRI-2', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 13, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', isPriorityBus: true, isFireRated: true, defectCode: '#38', conflict: 'Thuộc Bus Ưu tiên 320A (#38) & tải PCCC chống cháy FR — KHÓA CẮT BẢO VỆ PCCC; cần chốt kW/CT SAT.' },
  { id: 'PMS-MSB01-F13', assetCode: 'MSB01-F13-ME13', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-13', tag: 'MSB01-ME13', name: 'Nhánh M&E Phụ trợ 13 (Chốt SAT hoàn công)', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 4.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-13', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 14, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', conflict: 'Chưa chốt tên lộ & kW/CT trên bản vẽ hoàn công MSB-01 (nằm trong tổng M&E 488.84 kW).' },
  { id: 'PMS-MSB01-F14', assetCode: 'MSB01-F14-ME14', plc: 'VLAN PMS Độc lập', panel: 'MSB-01', feeder: 'F-14', tag: 'MSB01-ME14', name: 'Nhánh M&E Phụ trợ 14 (Chốt SAT hoàn công)', model: 'Antaco Multi-meter', ratedKw: null, simWeightKw: 4.0, ct: 'Chốt SAT [D]', terminal: 'MSB-01/F-14', gw: 'GW-PMS-01', bus: 'BUS-1A', slave: 15, integrity: 'D', parentMsb: 'MSB-01', type: 'MSB_BRANCH', conflict: 'Chưa chốt tên lộ & kW/CT trên bản vẽ hoàn công MSB-01 (nằm trong tổng M&E 488.84 kW).' },

  // B2. MSB-02: 2 Branches
  { id: 'PMS-MSB02-F01', assetCode: 'MSB02-F01-MDB2', plc: 'VLAN PMS Độc lập', panel: 'MSB-02', feeder: 'F-1', tag: 'MSB02-F1', name: 'Cấp nguồn MDB2 (TW1 • 41 lộ Extruder)', model: 'Antaco Multi-meter', ratedKw: 2942.1, ct: '5000/5A', terminal: 'MSB-02/F-1', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 22, integrity: 'A', parentMsb: 'MSB-02', type: 'MSB_BRANCH', isMdbFeed: true, targetMdb: 'PMS-TW1-MDB2-M00', conflict: '' },
  { id: 'PMS-MSB02-F02', assetCode: 'MSB02-F02-SPR', plc: 'VLAN PMS Độc lập', panel: 'MSB-02', feeder: 'F-2', tag: 'MSB02-SPARE', name: 'F-2 Spare 1250AT (Dự phòng)', model: 'Antaco Multi-meter', ratedKw: 0, ct: '1200/5A', terminal: 'MSB-02/F-2', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 23, integrity: 'C', parentMsb: 'MSB-02', type: 'MSB_BRANCH', isSpare: true, conflict: '' },

  // B3. MSB-03: 2 Branches
  { id: 'PMS-MSB03-F01', assetCode: 'MSB03-F01-MDB2T2', plc: 'VLAN PMS Độc lập', panel: 'MSB-03', feeder: 'F-1', tag: 'MSB03-F1', name: 'Cấp nguồn MDB2-TW2 [B] (Bỏ Extruder)', model: 'Antaco Multi-meter', ratedKw: 2010.9, ct: '3000/5A', terminal: 'MSB-03/F-1', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 25, integrity: 'B', parentMsb: 'MSB-03', type: 'MSB_BRANCH', isMdbFeed: true, targetMdb: 'PMS-TW2-MDB2-M00', conflict: '' },
  { id: 'PMS-MSB03-F02', assetCode: 'MSB03-F02-TW21', plc: 'VLAN PMS Độc lập', panel: 'MSB-03', feeder: 'F-2', tag: 'DB-TW2-1', name: 'Tủ M&E / Chiếu sáng Tháp 2 (DB-TW2-1)', model: 'Antaco Multi-meter', ratedKw: 120.0, ct: '250/5A', terminal: 'MSB-03/F-2', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 26, integrity: 'B', parentMsb: 'MSB-03', type: 'MSB_BRANCH', conflict: '' },

  // B4. MSB-04: 2 Branches
  { id: 'PMS-MSB04-F01', assetCode: 'MSB04-F01-MDB3T2', plc: 'VLAN PMS Độc lập', panel: 'MSB-04', feeder: 'F-1', tag: 'MSB04-F1', name: 'Cấp nguồn MDB3-TW2 [B] (3,306.1 kW)', model: 'Antaco Multi-meter', ratedKw: 3306.1, ct: '4000/5A', terminal: 'MSB-04/F-1', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 28, integrity: 'B', parentMsb: 'MSB-04', type: 'MSB_BRANCH', isMdbFeed: true, targetMdb: 'PMS-TW2-MDB3-M00', conflict: '' },
  { id: 'PMS-MSB04-F02', assetCode: 'MSB04-F02-SPR', plc: 'VLAN PMS Độc lập', panel: 'MSB-04', feeder: 'F-2', tag: 'MSB04-SPARE', name: 'F-2 Spare 500AT (Dự phòng)', model: 'Antaco Multi-meter', ratedKw: 0, ct: '500/5A', terminal: 'MSB-04/F-2', gw: 'GW-PMS-01', bus: 'BUS-1B', slave: 29, integrity: 'C', parentMsb: 'MSB-04', type: 'MSB_BRANCH', isSpare: true, conflict: '' },

  // B5. MSB-05: 10 Branches (F-1 MDB1 + 8 M&E 644.46 kW + F-10 Spare)
  { id: 'PMS-MSB05-F01', assetCode: 'MSB05-F01-MDB1', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-1', tag: 'MSB05-F1', name: 'Cấp nguồn MDB1 (Silo CN11 • 1,685.6 kW)', model: 'Antaco Multi-meter', ratedKw: 1685.6, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-05/F-1', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 12, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB_BRANCH', isMdbFeed: true, targetMdb: 'PMS-TW1-MDB1-M00', conflict: 'Cần chốt tỷ số MCT nhánh F-1 MSB-05 khi SAT.' },
  { id: 'PMS-MSB05-F02', assetCode: 'MSB05-F02-BOL', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-2', tag: 'MCC-BOL', name: 'Lò hơi (Ưu tiên sa thải #1 TR-5)', model: 'Antaco Multi-meter', ratedKw: 200.0, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-05/F-2', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 13, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB_BRANCH', shedId: 'MCC-BOL', conflict: 'Cần chốt tỷ số MCT nhánh F-2 MSB-05 khi SAT.' },
  { id: 'PMS-MSB05-F03', assetCode: 'MSB05-F03-ACP2', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-3', tag: 'MCC-ACP2', name: 'Máy nén khí 2 (Ưu tiên sa thải #2 TR-5)', model: 'Antaco Multi-meter', ratedKw: 150.0, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-05/F-3', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 14, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB_BRANCH', shedId: 'MCC-ACP2', conflict: 'Cần chốt tỷ số MCT nhánh F-3 MSB-05 khi SAT.' },
  { id: 'PMS-MSB05-F04', assetCode: 'MSB05-F04-LAKE', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-4', tag: 'PUMP-LAKE', name: 'Trạm Bơm Hồ (Ưu tiên sa thải #3 TR-5)', model: 'Antaco Multi-meter', ratedKw: 86.0, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-05/F-4', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 15, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB_BRANCH', shedId: 'PUMP-LAKE', conflict: 'Cần chốt tỷ số MCT nhánh F-4 MSB-05 khi SAT.' },
  { id: 'PMS-MSB05-F05', assetCode: 'MSB05-F05-WWT', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-5', tag: 'MCC-WWT-BL', name: 'Xử lý Nước thải / Thổi khí (Sa thải #4 TR-5)', model: 'Antaco Multi-meter', ratedKw: 75.0, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-05/F-5', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 16, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB_BRANCH', shedId: 'WWT-BL', conflict: 'Cần chốt tỷ số MCT nhánh F-5 MSB-05 khi SAT.' },
  { id: 'PMS-MSB05-F06', assetCode: 'MSB05-F06-DRM1', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-6', tag: 'MCC-DRUM1', name: 'Trống sấy / Drum 1 (50 kW)', model: 'Antaco Multi-meter', ratedKw: 50.0, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-05/F-6', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 17, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB_BRANCH', conflict: 'Cần chốt tỷ số MCT nhánh F-6 MSB-05 khi SAT.' },
  { id: 'PMS-MSB05-F07', assetCode: 'MSB05-F07-DRM2', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-7', tag: 'MCC-DRUM2', name: 'Trống sấy / Drum 2 (50 kW)', model: 'Antaco Multi-meter', ratedKw: 50.0, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-05/F-7', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 18, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB_BRANCH', conflict: 'Cần chốt tỷ số MCT nhánh F-7 MSB-05 khi SAT.' },
  { id: 'PMS-MSB05-F08', assetCode: 'MSB05-F08-ITK', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-8', tag: 'LP-ITK', name: 'Chiếu sáng Khu Nhập liệu Intake (20.96 kW)', model: 'Antaco Multi-meter', ratedKw: 20.96, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-05/F-8', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 19, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB_BRANCH', conflict: 'Cần chốt tỷ số MCT nhánh F-8 MSB-05 khi SAT.' },
  { id: 'PMS-MSB05-F09', assetCode: 'MSB05-F09-LPB', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-9', tag: 'LP-BOL', name: 'Chiếu sáng Khu Lò hơi (12.5 kW)', model: 'Antaco Multi-meter', ratedKw: 12.5, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-05/F-9', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 20, integrity: 'D', parentMsb: 'MSB-05', type: 'MSB_BRANCH', conflict: 'Cần chốt tỷ số MCT nhánh F-9 MSB-05 khi SAT.' },
  { id: 'PMS-MSB05-F10', assetCode: 'MSB05-F10-SPR', plc: 'VLAN PMS Độc lập', panel: 'MSB-05', feeder: 'F-10', tag: 'MSB05-SPARE', name: 'F-10 Spare (Dự phòng MSB-05)', model: 'Antaco Multi-meter', ratedKw: 0, ct: 'Chốt MCT SAT [C]', terminal: 'MSB-05/F-10', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 21, integrity: 'C', parentMsb: 'MSB-05', type: 'MSB_BRANCH', isSpare: true, conflict: '' },

  // B6. MSB-06: 6 Branches (326.2 kW)
  { id: 'PMS-MSB06-F01', assetCode: 'MSB06-F01-LPFF', plc: 'VLAN PMS Độc lập', panel: 'MSB-06', feeder: 'F-1', tag: 'LP-FF', name: 'Bơm Chữa cháy PCCC (Cáp chống cháy FR • 200 kW)', model: 'Antaco Multi-meter', ratedKw: 200.0, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-06/F-1', gw: 'GW-PMS-05', bus: 'BUS-5A', slave: 2, integrity: 'D', parentMsb: 'MSB-06', type: 'MSB_BRANCH', isFireRated: true, conflict: 'Lộ PCCC chống cháy FR — KHÓA CẮT BẢO VỆ PCCC; cần chốt tỷ số MCT SAT.' },
  { id: 'PMS-MSB06-F02', assetCode: 'MSB06-F02-DBUT', plc: 'VLAN PMS Độc lập', panel: 'MSB-06', feeder: 'F-2', tag: 'DB-UT', name: 'Tủ Phụ trợ Utility (75 kW)', model: 'Antaco Multi-meter', ratedKw: 75.0, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-06/F-2', gw: 'GW-PMS-05', bus: 'BUS-5A', slave: 3, integrity: 'D', parentMsb: 'MSB-06', type: 'MSB_BRANCH', conflict: 'Cần chốt tỷ số MCT nhánh F-2 MSB-06 khi SAT.' },
  { id: 'PMS-MSB06-F03', assetCode: 'MSB06-F03-MTN', plc: 'VLAN PMS Độc lập', panel: 'MSB-06', feeder: 'F-3', tag: 'LP-MTN', name: 'Xưởng Bảo trì Maintenance (20.4 kW)', model: 'Antaco Multi-meter', ratedKw: 20.4, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-06/F-3', gw: 'GW-PMS-05', bus: 'BUS-5A', slave: 4, integrity: 'D', parentMsb: 'MSB-06', type: 'MSB_BRANCH', conflict: 'Cần chốt tỷ số MCT nhánh F-3 MSB-06 khi SAT.' },
  { id: 'PMS-MSB06-F04', assetCode: 'MSB06-F04-PUMP2', plc: 'VLAN PMS Độc lập', panel: 'MSB-06', feeder: 'F-4', tag: 'LP-PUMP2', name: 'Trạm Bơm Nước 2 (15.0 kW)', model: 'Antaco Multi-meter', ratedKw: 15.0, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-06/F-4', gw: 'GW-PMS-05', bus: 'BUS-5A', slave: 5, integrity: 'D', parentMsb: 'MSB-06', type: 'MSB_BRANCH', conflict: 'Cần chốt tỷ số MCT nhánh F-4 MSB-06 khi SAT.' },
  { id: 'PMS-MSB06-F05', assetCode: 'MSB06-F05-BGH', plc: 'VLAN PMS Độc lập', panel: 'MSB-06', feeder: 'F-5', tag: 'LP-BGH', name: 'Nhà Bảo vệ / Cổng (12.5 kW)', model: 'Antaco Multi-meter', ratedKw: 12.5, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-06/F-5', gw: 'GW-PMS-05', bus: 'BUS-5A', slave: 6, integrity: 'D', parentMsb: 'MSB-06', type: 'MSB_BRANCH', conflict: 'Cần chốt tỷ số MCT nhánh F-5 MSB-06 khi SAT.' },
  { id: 'PMS-MSB06-F06', assetCode: 'MSB06-F06-GBAG', plc: 'VLAN PMS Độc lập', panel: 'MSB-06', feeder: 'F-6', tag: 'LP-GBAG', name: 'Khu Trạm cân / Bao bì (3.3 kW)', model: 'Antaco Multi-meter', ratedKw: 3.3, ct: 'Chốt MCT SAT [D]', terminal: 'MSB-06/F-6', gw: 'GW-PMS-05', bus: 'BUS-5A', slave: 7, integrity: 'D', parentMsb: 'MSB-06', type: 'MSB_BRANCH', conflict: 'Cần chốt tỷ số MCT nhánh F-6 MSB-06 khi SAT.' },

  // ---- C. 5 MDB MAIN + 24 HEAVY PM2230 (29 Schneider PM2230) ----
  // C1. MDB1 (TW1 Silo CN11 — 1x PM2230)
  { id: 'PMS-TW1-MDB1-M00', assetCode: 'TW1-MDB1-MAIN', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB1', feeder: '-DM (Tổng)', tag: 'MDB1', name: 'Tổng ACB 2500A Silo CN11 (138 lộ)', model: 'Schneider PM2230', ratedKw: 1685.6, ct: '2500/5A (Cl 1.0)', terminal: '-X61', gw: 'GW-PMS-04', bus: 'BUS-4A', slave: 1, integrity: 'A', parentMsb: 'MSB-05', type: 'MDB', conflict: '' },

  // C2. MDB2 (TW1 — 1 Main + 9 Heavy = 10x PM2230)
  { id: 'PMS-TW1-MDB2-M00', assetCode: 'TW1-MDB2-MAIN', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM (Tổng)', tag: 'MDB2', name: 'Tổng ACB 5000A Micrologic 6.0E (192 lộ)', model: 'Schneider PM2230', ratedKw: 2942.1, ct: '5000/5A (Cl 0.5)', terminal: '-X60', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 1, integrity: 'A', parentMsb: 'MSB-02', type: 'MDB', conflict: '' },
  { id: 'PMS-TW1-MDB2-F01', assetCode: 'TW1-GH1110', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM1/F1', tag: 'GH1110', name: 'Hammer Mill L1 (Type K Y-D)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A (Cl 1.0)', terminal: '-X61', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 2, integrity: 'A', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW1-MDB2-F02', assetCode: 'TW1-GH1210', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM2/F2', tag: 'GH1210', name: 'Hammer Mill L2 (Type K Y-D)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A (Cl 1.0)', terminal: '-X62', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 3, integrity: 'A', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW1-MDB2-F03', assetCode: 'TW1-GH1310', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM3/F3', tag: 'GH1310', name: 'Hammer Mill L3 (Type K Y-D)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A (Cl 1.0)', terminal: '-X63', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 4, integrity: 'A', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW1-MDB2-F04', assetCode: 'TW1-GH1410', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM4/F4', tag: 'GH1410', name: 'Hammer Mill L4 (Type K Y-D)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A (Cl 1.0)', terminal: '-X64', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 5, integrity: 'A', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW1-MDB2-F05', assetCode: 'TW1-EX223', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM5/F5', tag: 'EX223', name: 'Extruder FFS (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 200, ct: '400/5A?', terminal: '-X65', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 6, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'EXTRUDER', conflict: 'Cần xác nhận tỷ số CT thực địa (400/5A).' },
  { id: 'PMS-TW1-MDB2-F06', assetCode: 'TW1-GPV1510', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM6/F6', tag: 'GPV1510', name: 'Pulverizer L5 (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 160, ct: '300-400/5A?', terminal: '-X66', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 7, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'GRINDING', conflict: 'Cần xác nhận tỷ số CT (300/5A hay 400/5A).' },
  { id: 'PMS-TW1-MDB2-F07', assetCode: 'TW1-EH105', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM7/F7', tag: 'EH105', name: 'HM Extruder Corn (Type K)', model: 'Schneider PM2230', ratedKw: 160, ct: '300-400/5A?', terminal: '-X67', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 8, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'EXTRUDER', conflict: 'Cần xác nhận tỷ số CT thực địa.' },
  { id: 'PMS-TW1-MDB2-F08', assetCode: 'TW1-EH205', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM8/F8', tag: 'EH205', name: 'HM Extruder FFS (Type K)', model: 'Schneider PM2230', ratedKw: 160, ct: '300-400/5A?', terminal: '-X68', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 9, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'EXTRUDER', conflict: 'Mâu thuẫn bản vẽ B-26: ghi nhầm EH206 (thực tế EH205); xác nhận tỷ số CT.' },
  { id: 'PMS-TW1-MDB2-F09', assetCode: 'TW1-EX123', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB2', feeder: '-DM9/F9', tag: 'EX123', name: 'Extruder Corn (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 160, ct: '300-400/5A?', terminal: '-X69', gw: 'GW-PMS-02', bus: 'BUS-2A', slave: 10, integrity: 'D', parentMsb: 'MSB-02', type: 'HEAVY', area: 'EXTRUDER', conflict: 'Cần xác nhận tỷ số CT thực địa.' },

  // C3. MDB3 (TW1 — 1 Main + 5 Heavy = 6x PM2230)
  { id: 'PMS-TW1-MDB3-M00', assetCode: 'TW1-MDB3-MAIN', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB3', feeder: '-DM (Tổng)', tag: 'MDB3', name: 'Tổng ACB 5000A MDB3 (206 lộ)', model: 'Schneider PM2230', ratedKw: 3307.2, ct: '5000/5A*', terminal: '-X60', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 11, integrity: 'D', parentMsb: 'MSB-01', type: 'MDB', conflict: 'Mâu thuẫn CT tổng MDB3: SLD A-03 ghi Class 0.5 (30VA) vs B-01 ghi Class 1.0 (50VA).' },
  { id: 'PMS-TW1-MDB3-F01', assetCode: 'TW1-PM1117', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB3', feeder: '-DM1/F1', tag: 'PM1117', name: 'Pellet Mill L1 (Type M)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X61', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 12, integrity: 'D', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: 'Mâu thuẫn công suất: Bảng dây Type M ghi 450 kW vs SLD ghi 350 kW.' },
  { id: 'PMS-TW1-MDB3-F02', assetCode: 'TW1-PM1217', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB3', feeder: '-DM2/F2', tag: 'PM1217', name: 'Pellet Mill L2 (Type M)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X61/-X62', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 13, integrity: 'D', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: 'Mâu thuẫn 350 vs 450 kW & kiểm tra thứ tự F2/F3 thực tế.' },
  { id: 'PMS-TW1-MDB3-F03', assetCode: 'TW1-PM1317', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB3', feeder: '-DM3/F3', tag: 'PM1317', name: 'Pellet Mill L3 (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X62', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 14, integrity: 'A', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW1-MDB3-F04', assetCode: 'TW1-PM1417', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB3', feeder: '-DM4/F4', tag: 'PM1417', name: 'Pellet Mill L4 (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X62/-X63', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 15, integrity: 'A', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW1-MDB3-F05', assetCode: 'TW1-PM1517', plc: 'PLC iQ-R TW1 (PCCB1)', panel: 'MDB3', feeder: '-DM5/F5', tag: 'PM1517', name: 'Pellet Mill L5 (Type J Y-D)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A (Cl 1.0)', terminal: '-X63', gw: 'GW-PMS-02', bus: 'BUS-2B', slave: 16, integrity: 'A', parentMsb: 'MSB-01', type: 'HEAVY', area: 'PELLETING', conflict: '' },

  // C4. MDB2-TW2 [B] (1 Main + 5 Heavy = 6x PM2230)
  { id: 'PMS-TW2-MDB2-M00', assetCode: 'TW2-MDB2-MAIN', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB2-TW2', feeder: 'T2-DM', tag: 'MDB2-TW2', name: 'Tổng MDB2 Tháp 2 (Bỏ Extruder)', model: 'Schneider PM2230', ratedKw: 2010.9, ct: '4000/5A', terminal: '-X60', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 1, integrity: 'B', parentMsb: 'MSB-03', type: 'MDB', conflict: '' },
  { id: 'PMS-TW2-MDB2-F01', assetCode: 'TW2-GH1110', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB2-TW2', feeder: 'T2-DM1/F1', tag: 'T2-GH1110', name: 'Hammer Mill L1 (TW2)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A', terminal: '-X61', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 2, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW2-MDB2-F02', assetCode: 'TW2-GH1210', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB2-TW2', feeder: 'T2-DM2/F2', tag: 'T2-GH1210', name: 'Hammer Mill L2 (TW2)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A', terminal: '-X62', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 3, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW2-MDB2-F03', assetCode: 'TW2-GH1310', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB2-TW2', feeder: 'T2-DM3/F3', tag: 'T2-GH1310', name: 'Hammer Mill L3 (TW2)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A', terminal: '-X63', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 4, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW2-MDB2-F04', assetCode: 'TW2-GH1410', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB2-TW2', feeder: 'T2-DM4/F4', tag: 'T2-GH1410', name: 'Hammer Mill L4 (TW2)', model: 'Schneider PM2230', ratedKw: 315, ct: '600/5A', terminal: '-X64', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 5, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },
  { id: 'PMS-TW2-MDB2-F06', assetCode: 'TW2-GPV1510', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB2-TW2', feeder: 'T2-DM6/F6', tag: 'T2-GPV1510', name: 'Pulverizer L5 (TW2)', model: 'Schneider PM2230', ratedKw: 160, ct: '400/5A', terminal: '-X66', gw: 'GW-PMS-03', bus: 'BUS-3A', slave: 6, integrity: 'B', parentMsb: 'MSB-03', type: 'TW2_HEAVY', area: 'GRINDING', conflict: '' },

  // C5. MDB3-TW2 [B] (1 Main + 5 Heavy = 6x PM2230)
  { id: 'PMS-TW2-MDB3-M00', assetCode: 'TW2-MDB3-MAIN', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB3-TW2', feeder: 'T2-DM', tag: 'MDB3-TW2', name: 'Tổng MDB3 Tháp 2 (Đối xứng 1:1)', model: 'Schneider PM2230', ratedKw: 3306.1, ct: '5000/5A', terminal: '-X60', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 11, integrity: 'B', parentMsb: 'MSB-04', type: 'MDB', conflict: '' },
  { id: 'PMS-TW2-MDB3-F01', assetCode: 'TW2-PM1117', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB3-TW2', feeder: 'T2-DM1/F1', tag: 'T2-PM1117', name: 'Pellet Mill L1 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X61', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 12, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW2-MDB3-F02', assetCode: 'TW2-PM1217', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB3-TW2', feeder: 'T2-DM2/F2', tag: 'T2-PM1217', name: 'Pellet Mill L2 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X61/-X62', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 13, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW2-MDB3-F03', assetCode: 'TW2-PM1317', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB3-TW2', feeder: 'T2-DM3/F3', tag: 'T2-PM1317', name: 'Pellet Mill L3 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X62', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 14, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW2-MDB3-F04', assetCode: 'TW2-PM1417', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB3-TW2', feeder: 'T2-DM4/F4', tag: 'T2-PM1417', name: 'Pellet Mill L4 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X62/-X63', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 15, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' },
  { id: 'PMS-TW2-MDB3-F05', assetCode: 'TW2-PM1517', plc: 'PLC iQ-R TW2 (PCCB2)', panel: 'MDB3-TW2', feeder: 'T2-DM5/F5', tag: 'T2-PM1517', name: 'Pellet Mill L5 (TW2)', model: 'Schneider PM2230', ratedKw: 350, ct: '800/5A', terminal: '-X63', gw: 'GW-PMS-03', bus: 'BUS-3B', slave: 16, integrity: 'B', parentMsb: 'MSB-04', type: 'TW2_HEAVY', area: 'PELLETING', conflict: '' }
];

// 19 Control & Protection Devices (6 PFR120 + 12 Protection Relays/DI + 1 SmartGen ATS/GEN)
const CONTROL_DEVICES = [
  { id: 'CTL-PFR-MSB01', panel: 'MSB-01', type: 'PFR120', name: 'Mikro PFR120 — Tụ bù MSB-01 (1,950 kVAr • 16 cấp)', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 41 },
  { id: 'CTL-PFR-MSB02', panel: 'MSB-02', type: 'PFR120', name: 'Mikro PFR120 — Tụ bù MSB-02 (1,490 kVAr • 13 cấp)', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 42 },
  { id: 'CTL-PFR-MSB03', panel: 'MSB-03', type: 'PFR120', name: 'Mikro PFR120 — Tụ bù MSB-03 (1,200 kVAr • 12 cấp)', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 43 },
  { id: 'CTL-PFR-MSB04', panel: 'MSB-04', type: 'PFR120', name: 'Mikro PFR120 — Tụ bù MSB-04 (1,490 kVAr • 13 cấp)', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 44 },
  { id: 'CTL-RLY-MSB01A', panel: 'MSB-01', type: 'RELAY', name: 'Mikro RX233 Bảo vệ Quá dòng MSB-01', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 45 },
  { id: 'CTL-RLY-MSB01B', panel: 'MSB-01', type: 'RELAY', name: 'Mikro R201 Bảo vệ Chạm đất / Áp MSB-01', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 46 },
  { id: 'CTL-RLY-MSB02A', panel: 'MSB-02', type: 'RELAY', name: 'Mikro RX233 Bảo vệ Quá dòng MSB-02', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 47 },
  { id: 'CTL-RLY-MSB02B', panel: 'MSB-02', type: 'RELAY', name: 'Mikro R201 Bảo vệ Chạm đất / Áp MSB-02', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 48 },
  { id: 'CTL-RLY-MSB03A', panel: 'MSB-03', type: 'RELAY', name: 'Mikro RX233 Bảo vệ Quá dòng MSB-03', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 49 },
  { id: 'CTL-RLY-MSB03B', panel: 'MSB-03', type: 'RELAY', name: 'Mikro R201 Bảo vệ Chạm đất / Áp MSB-03', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 50 },
  { id: 'CTL-RLY-MSB04A', panel: 'MSB-04', type: 'RELAY', name: 'Mikro RX233 Bảo vệ Quá dòng MSB-04', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 51 },
  { id: 'CTL-RLY-MSB04B', panel: 'MSB-04', type: 'RELAY', name: 'Mikro R201 Bảo vệ Chạm đất / Áp MSB-04', gw: 'GW-PMS-01', bus: 'BUS-1C', slave: 52 },
  { id: 'CTL-ATS-GEN110', panel: 'MSB-01', type: 'ATS', name: 'SmartGen ATS 4P 250A / GEN 110 kVA Controller', gw: 'GW-PMS-01', bus: 'BUS-1D', slave: 61 },
  { id: 'CTL-PFR-MSB05', panel: 'MSB-05', type: 'PFR120', name: 'Mikro PFR120 — Tụ bù MSB-05 (1,000 kVAr • 12 cấp)', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 22 },
  { id: 'CTL-RLY-MSB05A', panel: 'MSB-05', type: 'RELAY', name: 'Mikro RX233 Bảo vệ Quá dòng MSB-05', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 23 },
  { id: 'CTL-RLY-MSB05B', panel: 'MSB-05', type: 'RELAY', name: 'Mikro R201 Bảo vệ Chạm đất / Nhiệt TR-5', gw: 'GW-PMS-04', bus: 'BUS-4B', slave: 24 },
  { id: 'CTL-PFR-MSB06', panel: 'MSB-06', type: 'PFR120', name: 'Mikro PFR120 — Tụ bù MSB-06 (280 kVAr • 8 cấp)', gw: 'GW-PMS-05', bus: 'BUS-5B', slave: 11 },
  { id: 'CTL-RLY-MSB06A', panel: 'MSB-06', type: 'RELAY', name: 'Mikro RX233 Bảo vệ Quá dòng MSB-06', gw: 'GW-PMS-05', bus: 'BUS-5B', slave: 12 },
  { id: 'CTL-RLY-MSB06B', panel: 'MSB-06', type: 'RELAY', name: 'Module DI/R201 Cửa / Quạt / Nhiệt Kiosk TR-6', gw: 'GW-PMS-05', bus: 'BUS-5B', slave: 13 }
];

// 5 Edge Gateways: 37 + 16 + 12 + 15 + 10 = 90 Modbus Nodes (71 meters + 19 control/protection devices)
const GATEWAYS = [
  {
    id: 'GW-PMS-01', loc: 'Phòng MSB Tầng lầu (MSB-01..04)', ip: '10.20.10.11', port: 502, pollMs: 2000, enabled: false,
    link: 'Ethernet Cat6A (VLAN PMS)', ports: 4, metersCount: 24, controlCount: 13, nodes: 37,
    buses: [
      'BUS-1A: MSB-01 Tổng + 14 Nhánh MFM (ID 1–15)',
      'BUS-1B: MSB-02..04 Tổng + 6 Nhánh MFM (ID 21–29)',
      'BUS-1C: 4× Mikro PFR120 + 8× RX233/R201 (ID 41–52)',
      'BUS-1D: SmartGen ATS 4P 250A / GEN 110 kVA (ID 61)'
    ],
    sampleMeter: 'PMS-MSB01-M00'
  },
  {
    id: 'GW-PMS-02', loc: 'Phòng Điện TW1 (EL. +5.40m)', ip: '10.20.10.12', port: 502, pollMs: 2000, enabled: false,
    link: 'Ethernet / SFP (VLAN PMS)', ports: 2, metersCount: 16, controlCount: 0, nodes: 16,
    buses: [
      'BUS-2A: MDB2 10× PM2230 (-X60..X69, ID 1–10, 19200 8E1)',
      'BUS-2B: MDB3 6× PM2230 (-X60..X63, ID 11–16, 19200 8E1)'
    ],
    sampleMeter: 'PMS-TW1-MDB3-F01'
  },
  {
    id: 'GW-PMS-03', loc: 'Phòng Điện TW2 (EL. +5.40m)', ip: '10.20.10.13', port: 502, pollMs: 2000, enabled: false,
    link: 'Ethernet / SFP (VLAN PMS)', ports: 2, metersCount: 12, controlCount: 0, nodes: 12,
    buses: [
      'BUS-3A: MDB2-TW2 6× PM2230 (ID 1–6, 19200 8E1)',
      'BUS-3B: MDB3-TW2 6× PM2230 (ID 11–16, 19200 8E1)'
    ],
    sampleMeter: 'PMS-TW2-MDB3-M00'
  },
  {
    id: 'GW-PMS-04', loc: 'Trạm Silo CN11 (MSB-05 & MDB1)', ip: '10.20.10.14', port: 502, pollMs: 2000, enabled: false,
    link: 'Cáp quang Single-Mode (SFP)', ports: 2, metersCount: 12, controlCount: 3, nodes: 15,
    buses: [
      'BUS-4A: MDB1 1× PM2230 (-X61, ID 1, 19200 8E1)',
      'BUS-4B: MSB-05 Tổng + 10 Nhánh MFM + PFR120 + 2× Rly (ID 11–24, 9600 8E1)'
    ],
    sampleMeter: 'PMS-MSB05-M00'
  },
  {
    id: 'GW-PMS-05', loc: 'Trạm Kiosk TR-6 (MSB-06)', ip: '10.20.10.15', port: 502, pollMs: 2000, enabled: false,
    link: 'Cáp quang Single-Mode (SFP)', ports: 2, metersCount: 7, controlCount: 3, nodes: 10,
    buses: [
      'BUS-5A: MSB-06 Tổng + 6 Nhánh MFM (ID 1–7, 9600 8E1)',
      'BUS-5B: PFR120 + RX233 + DI Cửa/Quạt Kiosk (ID 11–13)'
    ],
    sampleMeter: 'PMS-MSB06-M00'
  }
];

const SHEDS = [
  { id: 'MCC-BOL', meterId: 'PMS-MSB05-F02', kw: 200, note: 'Lò hơi (Ưu tiên sa thải #1)' },
  { id: 'MCC-ACP2', meterId: 'PMS-MSB05-F03', kw: 150, note: 'Máy nén khí 2 (Ưu tiên sa thải #2)' },
  { id: 'PUMP-LAKE', meterId: 'PMS-MSB05-F04', kw: 86, note: 'Bơm Hồ (Kiểm tra mức bể nước trước khi cắt lâu)' },
  { id: 'WWT-BL', meterId: 'PMS-MSB05-F05', kw: 75, note: 'Xử lý nước thải (Kiểm tra DO trước khi cắt lâu)' }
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
    'Sa thải lộ M&E không thiết yếu theo thứ tự duyệt (MCC-BOL 200kW, MCC-ACP2 150kW, PUMP-LAKE 86kW, MCC-WWT-BL 75kW với TR-5).',
    'Kiểm tra số cấp PFR120 đang đóng, nâng cos φ theo bước 80 kVAr/cấp (dàn 12 cấp MSB-05) để hạ kVA.',
    'Giãn khởi động động cơ lớn; theo dõi đến khi tải < 85%.'
  ],
  harmonic: [
    'Đọc phổ H5/H7 tại MDB2/MDB3, đối chiếu biến tần VSD đang chạy.',
    'Kiểm tra dòng và nhiệt độ dàn tụ & cuộn kháng lọc 7%; tụ phồng hoặc nóng thì cô lập cấp đó.',
    'Cân nhắc khóa bớt cấp tụ gây cộng hưởng (chuyển PFR120 sang Manual).',
    'Lập lịch đo chất lượng điện theo IEEE 519 tại điểm đấu nối.'
  ],
  gen: [
    'Cắt bớt tải không ưu tiên trên Bus Ưu tiên 320A cho đến khi GEN < 75% (82.5 kVA / 119A).',
    'Lưu ý #38: GEN 110 kVA (158.8A) cấp độc lập qua ATS 4P 250A cho ATS-GEN110 / DB-ELV / DB-FCC kể cả khi ACB lưới MSB-01 đã cắt.',
    'Theo dõi tần số 50Hz, điện áp 400V, nhiệt độ nước làm mát và mức nhiên liệu GEN.',
    'Khi lưới 22 kV phục hồi ổn định mới cho ATS chuyển về.'
  ],
  gateway: [
    'Ping địa chỉ IP gateway (10.20.10.11..15) từ PMS Server; kiểm tra cổng Core Switch VLAN PMS.',
    'Kiểm tra nguồn UPS 24VDC và đèn link (SFP cáp quang Single-Mode với GW-04 CN11, GW-05 TR-6).',
    'Dữ liệu trên màn hình đang giữ giá trị cuối (không đẩy 0 vào Trend), không dùng để thao tác đóng/cắt.',
    'Sau khi phục hồi, kiểm tra Store-and-Forward đã bù dữ liệu.'
  ],
  comm: [
    'Kiểm tra cáp RS-485 (22+, 23-, 24 SHLD), Slave ID, baudrate và parity.',
    'Kiểm tra điện trở cuối 120Ω và tiếp địa SHLD một đầu duy nhất.',
    'Đọc thử thanh ghi 3000 (Float32 BE) bằng công cụ Modbus.'
  ],
  demand: [
    'Hoãn khởi động động cơ tải nặng đến hết chu kỳ 15 phút.',
    'Sa thải phụ tải M&E không thiết yếu (MSB-05).',
    'Rà lại lịch chạy máy tránh chồng đỉnh, nhất là giờ cao điểm 17:30–22:30 (T2–T7).'
  ],
  pf: [
    'Kiểm tra PFR120: chế độ Auto, C/k, số cấp tụ đang đóng trên tổng 74 cấp (7,410 kVAr).',
    'Đo dòng từng cấp tụ & cuộn kháng lọc 7%, thay tụ hoặc contactor hỏng.',
    'Theo dõi cos φ tích lũy kỳ hóa đơn, giữ ≥ 0.90 để tránh mua công suất phản kháng k.'
  ]
};

const CHECKLIST_DATA = [
  {
    phase: 'Giai đoạn 0: Khảo sát & Chốt Hồ sơ Mâu thuẫn / Lỗi SLD (#37, #38, SAT)',
    items: [
      { id: 'c0_1', text: 'Sửa lỗi SLD #37: gỡ cắt cháy ST/FA vẽ nhầm trên cáp chống cháy FR tại MSB-01 F-2 (DB-AC-NL), F-3 (DB-AC-TP), F-5 (DB-AC-PT) & đổi khung F-8 (LP-WH1/RM) từ 150AF/160AT sang 250AF/160AT.' },
      { id: 'c0_2', text: 'Xác nhận nameplate MBA TR.2 & TR.4 (3,500 kVA SGL vs 3,000 kVA LayoutTRMSB) và model 42 Multi-meter MSB-01..06.' },
      { id: 'c0_3', text: 'Chốt nameplate PM1117/PM1217 (350 vs 450 kW), CT tổng MDB3 (Cl 0.5 vs Cl 1.0), tag EH205 vs EH206 (B-26) & CT F5..F9 MDB2.' },
      { id: 'c0_4', text: 'Chốt kW/CT chi tiết các lộ M&E MSB-01 (tổng 488.84 kW), tỷ số MCT F-1..F-10 MSB-05 và tổng 1000/5A + 6 lộ MSB-06.' }
    ]
  },
  {
    phase: 'Giai đoạn 1: Hạ tầng Cáp RS-485 & Cáp quang Single-Mode',
    items: [
      { id: 'c1_1', text: 'Kéo cáp xoắn đôi chống nhiễu RS-485 (120Ω) tách máng động lực ≥300mm; nối tiếp địa SHLD 1 đầu duy nhất.' },
      { id: 'c1_2', text: 'Lắp điện trở đầu cuối 120Ω tại nút cuối trên tất cả nhánh Bus RS-485 của 5 Edge Gateway.' },
      { id: 'c1_3', text: 'Kéo cáp quang Single-Mode chống sét từ Core Switch VLAN PMS tới Trạm Silo CN11 (GW-PMS-04) & Kiosk TR-6 (GW-PMS-05).' }
    ]
  },
  {
    phase: 'Giai đoạn 2: Lắp đặt 5 Edge Gateway & Phân vùng VLAN PMS',
    items: [
      { id: 'c2_1', text: 'Lắp đặt & cấp nguồn UPS 24VDC cho 5 Edge Gateway (GW-PMS-01..05, IP 10.20.10.11..15, quản lý đủ 90 nút Modbus).' },
      { id: 'c2_2', text: 'Cấu hình VLAN PMS độc lập trên Core Switch, cách ly hoàn toàn với mạng PLC Mitsubishi iQ-R (PCCB1/PCCB2).' },
      { id: 'c2_3', text: 'Khóa quyền Read-Only (Modbus FC03/04) xuống 71 đồng hồ năng lượng để chống ghi đè tỷ số CT.' }
    ]
  },
  {
    phase: 'Giai đoạn 3: Máy chủ PMS, Historian & Cân bằng Tổn thất ΔP / SEC',
    items: [
      { id: 'c3_1', text: 'Triển khai Polling Engine (2s Realtime, 15 phút Demand) + lưu trữ Historian (TimescaleDB/PostgreSQL, Store-and-Forward).' },
      { id: 'c3_2', text: 'Cấu hình cân bằng tổn thất ΔP trực tiếp từ đồng hồ nhánh MSB-xx F-1 vs MDB Main và SEC từ cân SCALE 1–7.' }
    ]
  },
  {
    phase: 'Giai đoạn 4: Tích hợp Cầu nối Digital Twin (TFG_PMS_SCHEMA_V1) & Phân quyền P70',
    items: [
      { id: 'c4_1', text: 'Kết nối window.TFG_PMS_BRIDGE (getSnapshot / selectTag / postMessage) đồng bộ Heatmap 3D 6 MBA / 6 MSB / 5 MDB.' },
      { id: 'c4_2', text: 'Đồng bộ phân quyền P70 (Admin/Kỹ sư thao tác SBO & SAT vs Khách xem Read-Only).' }
    ]
  },
  {
    phase: 'Giai đoạn 5: Nghiệm thu FAT / SAT Hiện trường (90 Nút Modbus)',
    items: [
      { id: 'c5_1', text: 'Quét đủ 90 nút Modbus (71 đồng hồ + 19 thiết bị ĐK/BV): tỷ lệ lỗi CRC/Timeout < 0.1%, chu kỳ ≤ 2 giây.' },
      { id: 'c5_2', text: 'Kiểm tra cực tính CT bằng ampe kìm True-RMS, cân bằng Bottom-Up MSB-05/06 và kiểm thử 74 cấp tụ PFR120 (7,410 kVAr).' },
      { id: 'c5_3', text: 'Kiểm thử kịch bản quá tải TR-5 (85%/95%), chạy độc lập GEN 110 kVA (#38, >75%), THD_V > 5% & COMM LOSS (giữ giá trị cuối).' }
    ]
  }
];

function kvarFromSteps(capSteps, stepsOn) {
  if (!Array.isArray(capSteps) || stepsOn === null || stepsOn === undefined) return null;
  const n = Math.max(0, Math.min(capSteps.length, Math.round(Number(stepsOn) || 0)));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += capSteps[i];
  return sum;
}

module.exports = {
  PLANT_META,
  TRANSFORMERS,
  SLD_DEFECTS,
  METERS,
  CONTROL_DEVICES,
  GATEWAYS,
  SHEDS,
  TARIFFS,
  PM2230_REGISTERS,
  SOP,
  CHECKLIST_DATA,
  kvarFromSteps
};
