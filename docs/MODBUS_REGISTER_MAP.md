# TFG Vietnam PMS — Bảng Thanh ghi Modbus TCP (Schneider PM2230 & Gateway)

Tài liệu chuẩn hóa thanh ghi Modbus TCP (`FC03` Read Holding Registers, **Read-Only** từ PMS Server) cho 5 Edge Gateway (`GW-PMS-01..05`, Subnet `10.20.10.0/24`, Port `502`).

## 1. Danh sách 5 Edge Gateway (`10.20.10.11..15`)

| Gateway | Vị trí | IP mặc định | Bus RS-485 & Thiết bị | Tổng nút |
| :--- | :--- | :---: | :--- | :---: |
| `GW-PMS-01` | Phòng MSB Tầng lầu (MSB-01..04) | `10.20.10.11:502` | `BUS-1A` (MSB-01 ID 1–20), `BUS-1B` (MSB-02..04 ID 21–30), `BUS-1C` (PFR120 + RX233/R201 ID 41–52), `BUS-1D` (ATS/GEN ID 61–62) | 35 |
| `GW-PMS-02` | Phòng Điện TW1 (EL. +5.40m) | `10.20.10.12:502` | `BUS-2A` (MDB2 10× PM2230 ID 1–10), `BUS-2B` (MDB3 6× PM2230 ID 11–16) — `19200 8E1` | 16 |
| `GW-PMS-03` | Phòng Điện TW2 (EL. +5.40m) | `10.20.10.13:502` | `BUS-3A` (MDB2-TW2 6× PM2230 ID 1–6), `BUS-3B` (MDB3-TW2 6× PM2230 ID 11–16) — `19200 8E1` | 12 |
| `GW-PMS-04` | Trạm Silo CN11 (MSB-05 & MDB1) | `10.20.10.14:502` | `BUS-4A` (MDB1 PM2230 ID 1, `19200 8E1`), `BUS-4B` (MSB-05 MFM + PFR120 ID 11–25, `9600 8E1`) | 7 |
| `GW-PMS-05` | Trạm Kiosk TR-6 (MSB-06) | `10.20.10.15:502` | `BUS-5A` (MSB-06 MFM ID 1–10), `BUS-5B` (PFR120 + DI Cửa/Quạt ID 11–12) | 6 |

## 2. Bản đồ thanh ghi Schneider Electric PM2230 (Float32 Big-Endian `ABCD`)

> `lib/modbus-tcp.js` hàm `readSchneiderPm2230()` sử dụng `registerOffset = -1` (chuyển địa chỉ 1-based sang 0-based chuẩn Modbus TCP). Có thể tinh chỉnh `registerOffset` cho từng đồng hồ trong modal **`🔗 Link`** trên tab **Master PM (35)**.

| Thanh ghi (1-based) | Kiểu | Trường API (`ingest`) | Thông số | Đơn vị |
| :---: | :---: | :--- | :--- | :---: |
| `3000` | Float32 | `ia` | Dòng điện pha A (`I_A`) | A |
| `3002` | Float32 | `ib` | Dòng điện pha B (`I_B`) | A |
| `3004` | Float32 | `ic` | Dòng điện pha C (`I_C`) | A |
| `3010` | Float32 | `iavg` | Dòng điện trung bình (`I_Avg`) | A |
| `3020` | Float32 | `vab` | Điện áp dây `V_AB` | V |
| `3022` | Float32 | `vbc` | Điện áp dây `V_BC` | V |
| `3024` | Float32 | `vca` | Điện áp dây `V_CA` | V |
| `3060` | Float32 | `kw` | Công suất tác dụng tổng (`P_Total`) | kW |
| `3068` | Float32 | `kvar` | Công suất phản kháng tổng (`Q_Total`) | kVAr |
| `3076` | Float32 | `kva` | Công suất biểu kiến tổng (`S_Total`) | kVA |
| `3084` | Float32 | `pf` | Hệ số công suất tổng (`PF_Total`) | cos φ |
| `3110` | Float32 | `hz` | Tần số hệ thống (`Freq`) | Hz |
| `2700` | Float32 | `kwh` | Điện năng tiêu thụ (`kWh_Import`) | kWh |
| `21300` | Float32 | `thdi` | Méo sóng hài dòng (`THD_I`) | % |
| `21322` | Float32 | `thdv` | Méo sóng hài áp (`THD_V`) | % |
