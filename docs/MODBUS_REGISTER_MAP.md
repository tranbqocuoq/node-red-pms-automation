# PMS Modbus TCP Register Map (IEEE-754 Float32 ABCD)

Tài liệu ánh xạ thanh ghi Modbus TCP chuẩn hóa cho các đồng hồ đo điện năng công nghiệp (tương thích Schneider PM5350/PM2200, Siemens PAC3200, ABB M4M, Janitza hoặc bộ giả lập `npm run modbus:sim`).

- **Protocol:** Modbus TCP (`FC03` Read Holding Registers / `FC06` Write Single Register)
- **Default Endpoint:** `MODBUS_HOST=127.0.0.1`, `MODBUS_PORT=1502`, `MODBUS_UNIT_ID=1`
- **Data Type:** 32-bit IEEE-754 Floating Point (2 thanh ghi liên tiếp 16-bit, thứ tự byte Big-Endian `ABCD`)

## 1. Bảng thanh ghi đọc dữ liệu (`FC03` — 0..45)

| Địa chỉ (0-based) | Số Reg | Kiểu dữ liệu | Thiết bị | Thông số | Đơn vị |
| :---: | :---: | :---: | :--- | :--- | :---: |
| `0` | 2 | Float32 | `GRID` (TR-01) | Điện áp dây `V_L1` | V |
| `2` | 2 | Float32 | `GRID` (TR-01) | Điện áp dây `V_L2` | V |
| `4` | 2 | Float32 | `GRID` (TR-01) | Điện áp dây `V_L3` | V |
| `6` | 2 | Float32 | `GRID` (TR-01) | Tần số hệ thống `Freq` | Hz |
| `8` | 2 | Float32 | `GRID` (TR-01) | Nhiệt độ dầu máy biến áp `TR_Temp` | °C |
| `10` | 2 | Float32 | `MDB1` | Công suất tác dụng `kW` | kW |
| `12` | 2 | Float32 | `MDB1` | Công suất phản kháng `kVAR` | kVAR |
| `14` | 2 | Float32 | `MDB1` | Hệ số công suất `PF` | cos φ |
| `16` | 2 | Float32 | `MDB1` | Dòng điện pha A `I_L1` | A |
| `18` | 2 | Float32 | `MDB1` | Dòng điện pha B `I_L2` | A |
| `20` | 2 | Float32 | `MDB1` | Dòng điện pha C `I_L3` | A |
| `22` | 2 | Float32 | `MDB2` | Công suất tác dụng `kW` | kW |
| `24` | 2 | Float32 | `MDB2` | Công suất phản kháng `kVAR` | kVAR |
| `26` | 2 | Float32 | `MDB2` | Hệ số công suất `PF` | cos φ |
| `28` | 2 | Float32 | `MDB2` | Dòng điện pha A `I_L1` | A |
| `30` | 2 | Float32 | `MDB2` | Dòng điện pha B `I_L2` | A |
| `32` | 2 | Float32 | `MDB2` | Dòng điện pha C `I_L3` | A |
| `34` | 2 | Float32 | `MDB3` | Công suất tác dụng `kW` | kW |
| `36` | 2 | Float32 | `MDB3` | Công suất phản kháng `kVAR` | kVAR |
| `38` | 2 | Float32 | `MDB3` | Hệ số công suất `PF` | cos φ |
| `40` | 2 | Float32 | `MDB3` | Dòng điện pha A `I_L1` | A |
| `42` | 2 | Float32 | `MDB3` | Dòng điện pha B `I_L2` | A |
| `44` | 2 | Float32 | `MDB3` | Dòng điện pha C `I_L3` | A |

## 2. Chạy kiểm thử với Modbus TCP Simulator tích hợp

```bash
# Terminal 1: Chạy bộ giả lập đồng hồ điện Modbus TCP trên cổng 1502
npm run modbus:sim

# Terminal 2: Chạy Node-RED PMS ở chế độ MODBUS_TCP
PMS_SOURCE_MODE=MODBUS_TCP MODBUS_HOST=127.0.0.1 MODBUS_PORT=1502 npm start
```

Hoặc chuyển trực tiếp nguồn dữ liệu sang `MODBUS_TCP` từ trang **Automation & Control** trên SCADA Dashboard (`/dashboard`) hoặc gọi API:

```bash
curl -X POST http://localhost:1880/api/pms/config \
  -H "Content-Type: application/json" \
  -d '{"sourceMode":"MODBUS_TCP","modbusHost":"127.0.0.1","modbusPort":1502}'
```
