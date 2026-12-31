# TFG Vietnam — Node-RED PMS / SCADA (Bản Source Thực tế)

Hệ thống **Quản lý Năng lượng & Giám sát Điện nhà máy (PMS / SCADA)** chuẩn hóa theo form kỹ thuật **Nhà máy Thức ăn Chăn nuôi TFG Vietnam**, xây dựng trên **Node-RED** với nguyên tắc **Bản Source sạch — tuyệt đối không tự ý gán/sinh giá trị giả cho từng đồng hồ**.

- **Quy mô giám sát:** `14,831.4 kW` đặt • **6 MBA (`16,060 kVA`: TR.1..TR-6)** • **6 MSB (Antaco)** • **5 MDB (Avatar Electric) + LP-FF/DB-UT** • **7,410 kVAr Tụ bù Mikro PFR120** • **GEN 110 kVA / ATS 4P 250A** • **5 Edge Gateway (`GW-PMS-01..05`, 76 nút Modbus)** • **35 đồng hồ Master**.
- **Trạng thái khởi tạo:** Toàn bộ **35 đồng hồ** mặc định **`CHƯA LIÊN KẾT (null / —)`**, không có số giả, không báo động giả. Chỉ đồng hồ nào được liên kết và nhận dữ liệu thật từ **Modbus TCP**, **MQTT**, hoặc **REST API** mới chuyển sang `ONLINE` và hiển thị giá trị thực đo.

---

## 1. Liên kết nhanh vào Node-RED trên máy tính của bạn (`127.0.0.1:1880`)

### Windows PowerShell — Tự động nạp & đồng bộ liên tục (Khuyên dùng)
```powershell
$env:PMS_WATCH="1"; irm https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.ps1 | iex
```
- Giữ nguyên tab `Flow 1` hiện có của bạn, tự thêm/cập nhật tab **`PMS Automation (Standalone)`** (0 plugin ngoài).
- Tự mở giao diện 8 tab SCADA tại `http://127.0.0.1:1880/pms`.
- Bất cứ khi nào có cập nhật mới đẩy lên nhánh `main` của GitHub, máy bạn tự đồng bộ sau 15 giây.

### Chạy bản đầy đủ (có sẵn Modbus TCP Poller + MQTT Broker Docker)
```bash
git clone https://github.com/tranbqocuoq/node-red-pms-automation.git
cd node-red-pms-automation
npm install
npm start            # Mở SCADA tại http://localhost:1880/pms và Editor tại http://localhost:1880
# Hoặc Docker Compose (Node-RED + Mosquitto MQTT):
docker compose up -d --build
```

---

## 2. Giao diện 8 Tab SCADA theo form TFG Vietnam (`/pms`)

| Tab | Chức năng bản Source |
| :--- | :--- |
| **🖥 Tổng quan giám sát** | Trạng thái hệ thống, 6 thẻ MBA (`TR.1..TR-6`), cảnh báo đang kích hoạt, 5 Gateway (`GW-PMS-01..05`), ma trận 35 đồng hồ bấm vào để xem/gắn nguồn |
| **⚡ Live SLD** | Sơ đồ đơn tuyến zoom/kéo thả 6 MBA • 6 MSB • 5 MDB • GEN 110 kVA / ATS, Inspector, Trạm cứu hộ TR-5/MSB-05, 14 lộ tải nặng PM2230, thao tác ACB có **SBO (Select Before Operate)** |
| **🌐 Mạng & RS-485** | Kiến trúc mạng 4 tầng VLAN PMS (`10.20.10.0/24`), cấu hình IP / Port 502 / Poll ms & bật/tắt Polling Modbus TCP từng Gateway, bảng thanh ghi Float32 BE |
| **📋 Master PM (35)** | Danh mục 35 đồng hồ có tìm kiếm/lọc, chốt thực địa **SAT (`[D] → [A]`)**, cấu hình liên kết **`🔗 Link`** từng đồng hồ, xuất **CSV Mapping** & **CSV SAT** |
| **💰 Demand & Tiền điện** | Đồng hồ Maximum Demand 15 phút thực, cài đặt ngưỡng đỉnh & biểu giá 3 khung giờ EVN (`QĐ 2892/QĐ-BCT`), sản lượng cân SCALE 1–7 (`tấn/giờ`) |
| **📊 Phân tích & Chất lượng điện** | Phổ sóng hài `H1–H13` (IEEE 519), Vector 3 pha, Sankey 22 kV → 6 MBA, cân bằng tổn thất `ΔP` (MSB vs MDB chỉ tính khi cả 2 đầu có dữ liệu thực), SEC, 6 dàn tụ bù `PFR120` |
| **📈 Xu hướng & So sánh** | Biểu đồ 4 kênh thời gian thực (`kW`, `kVA`, `I_avg`, `PF`, `THD_V`, `% định mức`) |
| **🔔 Cảnh báo & Checklist** | Cảnh báo chuẩn **ISA-18.2** kèm quy trình **SOP**, Checklist 6 giai đoạn / 17 hạng mục **FAT/SAT**, và in **Báo cáo Ca A4/PDF** |

---

## 3. Liên kết dữ liệu thực tế vào Bản Source (3 cách)

### Cách A: Modbus TCP trực tiếp từ 5 Gateway (`GW-PMS-01..05`)
1. Vào tab **🌐 Mạng & RS-485** → chọn Gateway (`GW-PMS-01..05`) → nhập đúng IP/Port `502` → bấm **Lưu IP / Port** → bấm **Bật Polling Modbus**.
2. Vào tab **📋 Master PM (35)** → bấm **`🔗 Link`** ở từng đồng hồ cần đọc → bật thu thập, xác nhận `Slave ID` và `Scale`.
3. Xem chi tiết thanh ghi Schneider PM2230 tại [docs/MODBUS_REGISTER_MAP.md](docs/MODBUS_REGISTER_MAP.md).

### Cách B: MQTT (`tfg/pms/v1/meters/<PMS_ASSET_ID>`)
```text
Topic:   tfg/pms/v1/meters/PMS-TW1-MDB3-F01
Payload: {"kw": 285.4, "pf": 0.94, "ia": 436, "ib": 438, "ic": 434, "vab": 400.2, "thdv": 2.3, "kwh": 42150.2}
```

### Cách C: REST API (`POST /api/pms/ingest`) hoặc nối dây trực tiếp trong Node-RED
```bash
curl -X POST http://127.0.0.1:1880/api/pms/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "source": "GW-PMS-02",
    "meters": {
      "PMS-TW1-MDB3-F01": { "kw": 285.4, "pf": 0.94, "ia": 436, "ib": 438, "ic": 434, "vab": 400.2, "vbc": 399.8, "vca": 400.5, "hz": 50.0, "thdv": 2.3, "thdi": 5.8, "kwh": 42150.2 }
    }
  }'
```
- Xóa toàn bộ dữ liệu đo tạm để đưa về trạng thái trống ban đầu (`null`): `DELETE /api/pms/telemetry`.

---

## 4. Lệnh phát triển & Kiểm thử

```bash
npm run build:flows     # Biên dịch đồng bộ flows.json & flows_standalone.json từ lib/ và public/
npm run validate:flows  # Kiểm tra cấu trúc flows.json
npm test                # Chạy kiểm thử đơn vị & Modbus TCP
```
