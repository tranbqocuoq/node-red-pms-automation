# Node-RED PMS Automation (Power Management System)

Hệ thống **Quản lý Nguồn điện & Năng lượng Công nghiệp (PMS — Power Management System)** xây dựng hoàn chỉnh trên **Node-RED 5** và **FlowFuse Dashboard 2.0**, phục vụ bài toán tự động hóa phân phối điện nhà máy (`MDB1`, `MDB2`, `MDB3`), chuyển nguồn tự động **ATS & Máy phát dự phòng (`GEN-01`)**, **Sa thải tải ưu tiên 3 cấp**, **Tụ bù hệ số công suất tự động**, kết nối **Modbus TCP / MQTT**, và **SCADA HMI thời gian thực**.

---

## Tính năng chính

| Nhóm chức năng | Chi tiết kỹ thuật |
| :--- | :--- |
| **SCADA Single-Line Diagram (SLD)** | Sơ đồ một sợi động thời gian thực (`TR-01 22kV/400V`, `ACB-GRID`, `ATS`, `GEN-01 1500 kVA`, `ACB-GEN`, thanh cái `400V`, `MDB1`, `MDB2`, `MDB3`, `CAP-BANK 300 kVAR`), hiển thị dòng năng lượng, trạng thái máy cắt và thông số điện trực tiếp tại `/dashboard` |
| **ATS & Máy phát dự phòng (`GEN-01`)** | Tự động phát hiện mất điện lưới → mở `ACB-GRID` → khởi động `GEN-01` (`CRANKING → WARMUP → RUNNING`) → đóng `ACB-GEN` → tự động chuyển lại lưới khi ổn định & chạy làm mát `COOLDOWN`. Có **khóa liên động cứng (Hard Interlock)** chống đóng song song lưới và máy phát |
| **Sa thải tải ưu tiên 3 cấp** | Tự động cắt tải theo thứ tự ưu tiên khi tổng công suất vượt ngưỡng đỉnh (`MDB3` Cấp 1 → `MDB2` Cấp 2 → `MDB1` Cấp 3) và tự động khôi phục có vùng trễ (hysteresis 88%) để chống đóng/cắt lặp |
| **Tụ bù hệ số công suất (PF)** | Bộ điều khiển 6 cấp × 50 kVAR (`300 kVAR`), tự động đóng/cắt duy trì `cos φ ≥ 0.92` |
| **Giao thức công nghiệp (Modbus TCP & MQTT)** | Tích hợp bộ đọc **Modbus TCP FC03/FC06 (IEEE-754 Float32)** không cần biên dịch C++ (`lib/modbus-tcp.js`), bộ giả lập đồng hồ điện Modbus (`npm run modbus:sim`), và cầu nối **MQTT (`pms/v1/#`)** kèm Mosquitto Docker |
| **REST API, Cảnh báo & Historian** | Đầy đủ API điều khiển/giám sát (`/api/pms/*`), ghi log JSONL định kỳ (`data/logs/pms_telemetry.jsonl`), xuất báo cáo CSV 1 chạm, hỗ trợ gửi cảnh báo qua Webhook (Telegram/Slack/Teams) |

---

## Cấu trúc thư mục dự án

```text
node-red-pms-automation/
├── flows.json                   # 5 Flow Tabs Node-RED + 4 trang SCADA Dashboard 2.0
├── settings.js                  # Cấu hình Node-RED (gắn PMS Engine & Modbus vào Global Context)
├── lib/
│   ├── pms-engine.js            # Lõi tự động hóa PMS (ATS, Load Shedding, Cap Bank, Alarms)
│   └── modbus-tcp.js            # Modbus TCP Master thuần Node.js (FC03/FC06 + Float32)
├── scripts/
│   ├── modbus-simulator.js      # Bộ giả lập đồng hồ điện Modbus TCP (cổng 1502)
│   └── validate-flows.js        # Công cụ kiểm tra toàn vẹn flows.json
├── test/
│   ├── pms-engine.test.js       # Kiểm thử đơn vị logic ATS, sa thải tải, interlock, PF
│   └── modbus-tcp.test.js       # Kiểm thử tích hợp Modbus TCP client <-> simulator
├── docs/
│   ├── ARCHITECTURE.md          # Kiến trúc 5 lớp, máy trạng thái ATS, ma trận tải, API & MQTT
│   └── MODBUS_REGISTER_MAP.md   # Bảng ánh xạ thanh ghi Modbus TCP (0..45)
├── docker/mosquitto/            # Cấu hình MQTT Broker Mosquitto
├── Dockerfile
├── docker-compose.yml           # Triển khai 1 lệnh: Node-RED PMS + Mosquitto + Modbus Sim
└── .env.example
```

---

## Khởi chạy nhanh

### Cách 0: Tự động liên kết & nạp 1 lệnh vào Node-RED đang mở sẵn (không cần cài thêm plugin)

Phù hợp nhất khi bạn đã mở sẵn Node-RED trên máy tính (`http://127.0.0.1:1880`) — tự động nạp tab `PMS Automation (Standalone)` qua Node-RED Admin API mà **không ghi đè Flow 1 hiện có**:

- **Windows (PowerShell) — Nạp 1 chạm & tự mở SCADA `/pms`:**
  ```powershell
  irm https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.ps1 | iex
  ```
- **Windows (PowerShell) — Chế độ tự động đồng bộ liên tục mỗi 15 giây từ GitHub:**
  ```powershell
  $env:PMS_WATCH="1"; irm https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.ps1 | iex
  ```
- **Linux / macOS / Raspberry Pi:**
  ```bash
  curl -fsSL https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.sh | bash
  ```

Hoặc nạp thủ công trên trình duyệt: sao chép `https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/flows_standalone.json`, nhấn **`Ctrl + I`** trong Node-RED → **Import** → **Deploy**, rồi mở `/pms`.

### Cách 1: Chạy trực tiếp bằng Node.js (≥ 20) — Bản đầy đủ (Dashboard 2.0 + Modbus TCP + MQTT)

```bash
git clone https://github.com/tranbqocuoq/node-red-pms-automation.git
cd node-red-pms-automation
npm install
npm start
```

Sau khi khởi chạy, truy cập:
- **SCADA HMI Dashboard 2.0:** `http://localhost:1880/dashboard`
- **Node-RED Flow Editor:** `http://localhost:1880`
- **Live Telemetry API:** `http://localhost:1880/api/pms/status`

### Cách 2: Chạy kèm Bộ giả lập Modbus TCP thật

```bash
# Terminal 1: Khởi chạy Modbus TCP Slave Simulator (cổng 1502)
npm run modbus:sim

# Terminal 2: Khởi chạy Node-RED PMS đọc trực tiếp từ Modbus TCP
PMS_SOURCE_MODE=MODBUS_TCP MODBUS_HOST=127.0.0.1 MODBUS_PORT=1502 npm start
```

### Cách 3: Chạy bằng Docker Compose (Node-RED PMS + Mosquitto MQTT)

```bash
cp .env.example .env
docker compose up -d --build

# (Tùy chọn) Chạy kèm container giả lập Modbus TCP
docker compose --profile modbus-sim up -d --build
```

---

## Kiểm thử kịch bản tự động hóa ngay trên SCADA

Mở trang **SCADA Overview** (`/dashboard/overview`) và bấm thanh **TEST SCENARIOS** ở cuối sơ đồ một sợi:

1. **Peak Overload (Load Shed):** Tăng tải đột biến lên ~1,380 kW (> ngưỡng 1,200 kW) → quan sát PMS tự động sa thải `MDB3` (Stage 1) để đưa tải về ngưỡng an toàn, sau đó bấm **Normal Grid** để quan sát tự động khôi phục.
2. **Grid Failure (ATS → GEN):** Giả lập mất điện lưới 0 V → quan sát `ACB-GRID` mở, `GEN-01` tự động đề nổ (`CRANKING → WARMUP → RUNNING`) và ATS đóng `ACB-GEN` cấp nguồn cho thanh cái.
3. **Low PF (Cap Bank):** Tăng tải cảm → quan sát tủ tụ bù `CAP-BANK` tự động đóng tăng từng cấp 50 kVAR để kéo `cos φ` trở lại ≥ 0.92.
4. **Voltage Sag:** Giả lập sụt áp & lệch pha → quan sát cảnh báo `VOLTAGE_SAG` và `PHASE_IMBALANCE` hiện trên thanh cảnh báo và trang **Alarms & Reports**.
5. **Kiểm tra Khóa liên động (Interlock):** Vào **Control & Config** và thử bấm `CLOSE` trên `ACB-GEN` khi `ACB-GRID` đang đóng → hệ thống tự động chặn lệnh (`HTTP 409`) và ghi cảnh báo `INTERLOCK_BLOCKED`.

---

## Kiểm thử tự động

```bash
npm test            # Chạy toàn bộ unit test & Modbus TCP integration test
npm run validate:flows  # Kiểm tra cấu trúc và liên kết của flows.json
```

---

## Tài liệu mở rộng

- [Kiến trúc hệ thống, ATS, Sa thải tải, MQTT & REST API](docs/ARCHITECTURE.md)
- [Bảng thanh ghi Modbus TCP cho đồng hồ điện công nghiệp](docs/MODBUS_REGISTER_MAP.md)
