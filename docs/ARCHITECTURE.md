# Kiến trúc Hệ thống PMS trên Node-RED

## 1. Kiến trúc tổng thể 5 lớp (5 Flow Tabs trong `flows.json`)

```text
[Field / Simulator Layer]            [Automation Engine]             [Supervisory & Integration]
┌─────────────────────────┐       ┌──────────────────────────┐      ┌────────────────────────────┐
│ Tab 1: Acquisition      │──────►│ Tab 3: PMS Automation    │─────►│ Tab 5: SCADA HMI Dashboard │
│  • 1s Simulation Engine │       │  • ATS & GEN-01 Control  │      │  • Live Single-Line SVG    │
│  • Scenario Injectors   │       │  • 3-Stage Load Shedding │      │  • Power Analytics Charts  │
├─────────────────────────┤       │  • 6-Step Cap Bank PF    │      │  • Breaker & Config Panel  │
│ Tab 2: Field Protocols  │──────►│  • Alarm & Webhook Hook  │      │  • Alarm Table & CSV Export│
│  • Modbus TCP Poller    │       └────────────┬─────────────┘      └────────────────────────────┘
│  • MQTT Broker Bridge   │◄───────────────────┼────────────────────┐
└─────────────────────────┘                    ▼                    │
                                  ┌──────────────────────────┐      │
                                  │ Tab 4: REST API & Logs   │◄─────┘
                                  │  • /api/pms/* endpoints  │
                                  │  • JSONL Historian + CSV │
                                  └──────────────────────────┘
```

## 2. Máy trạng thái ATS & Máy phát dự phòng (`GEN-01`)

| Trạng thái ATS | Điều kiện chuyển | Hành động bảo vệ |
| :--- | :--- | :--- |
| `GRID_NORMAL` | Điện áp lưới 3 pha ≥ 340 V | `ACB-GRID = CLOSED`, `ACB-GEN = OPEN`, `GEN-01 = STANDBY` |
| `GRID_FAIL_DELAY` | Mất điện lưới liên tiếp ≥ 2 giây | Mở ngay `ACB-GRID` (tránh đóng song song), chuẩn bị khởi động máy phát |
| `GEN_STARTING` | Lưới vẫn mất sau trễ xác nhận | `GEN-01` chuyển `CRANKING` → `WARMUP` (ổn định 400V / 50Hz) |
| `GEN_ONLINE` | `GEN-01` đạt tốc độ định mức 1500 RPM | Đảm bảo `ACB-GRID = OPEN`, đóng `ACB-GEN`, giới hạn công suất theo `PMS_GEN_CAPACITY_KW` |
| `GRID_RETURN_STABILIZING` | Điện lưới có lại ổn định ≥ 3 giây | Xác nhận lưới ổn định trước khi chuyển nguồn |
| `GEN_COOLDOWN` | Hoàn tất chuyển tải về lưới | Mở `ACB-GEN`, đóng `ACB-GRID` (Break-Before-Make), chạy không tải làm mát `GEN-01` rồi về `STANDBY` |

> **Khóa liên động cứng (Hard Interlock):** Hệ thống tuyệt đối cấm đóng đồng thời `ACB-GRID` và `ACB-GEN` ở cả chế độ `AUTO` lẫn `MANUAL`. Mọi lệnh đóng trái quy tắc đều bị từ chối và sinh cảnh báo `INTERLOCK_BLOCKED`.

## 3. Ma trận Sa thải Tải ưu tiên 3 cấp (Priority Load Shedding)

| Cấp sa thải | Tủ phân phối | Mức ưu tiên | Tải điển hình | Thứ tự cắt khi quá tải | Thứ tự khôi phục |
| :---: | :--- | :---: | :--- | :---: | :---: |
| **Stage 1** | `MDB3` | P3 (Không quan trọng) | Phụ trợ, HVAC, Chiếu sáng | Cắt đầu tiên | Khôi phục cuối cùng |
| **Stage 2** | `MDB2` | P2 (Thiết yếu) | Băng tải & Đóng bao | Cắt thứ hai | Khôi phục thứ hai |
| **Stage 3** | `MDB1` | P1 (Quan trọng nhất) | Dây chuyền Nghiền & Ép viên 1 | Cắt cuối cùng (khẩn cấp) | Khôi phục đầu tiên |

- **Ngưỡng kích hoạt:** `Total kW > Active Limit` (`demandLimitKw` khi chạy lưới, `genCapacityKw` khi chạy máy phát) duy trì liên tục 2 chu kỳ.
- **Vùng trễ khôi phục (Hysteresis):** Tự động đóng lại ngăn lộ ưu tiên cao nhất khi `Total kW + Estimated Load ≤ 88% Active Limit` liên tục 3 chu kỳ, tránh đóng/cắt lặp (chattering).

## 4. Chủ đề MQTT (`pms/v1/...`)

| Topic | Chiều | Nội dung JSON |
| :--- | :---: | :--- |
| `pms/v1/telemetry/summary` | Publish | Tổng kW, kVAR, kVA, PF, Hz, V_avg, trạng thái ATS, cấp sa thải tải |
| `pms/v1/telemetry/panels` | Publish | Mảng thông số chi tiết 3 pha của `MDB1`, `MDB2`, `MDB3` |
| `pms/v1/alarms/active` | Publish | Danh sách cảnh báo đang kích hoạt |
| `pms/v1/cmd/scenario` | Subscribe | `{"scenario":"peak_overload"}` |
| `pms/v1/cmd/breaker` | Subscribe | `{"target":"MDB3","action":"OPEN"}` |
| `pms/v1/cmd/config` | Subscribe | `{"demandLimitKw":1100,"controlMode":"AUTO"}` |
| `pms/v1/field/meters/telemetry` | Subscribe | Dữ liệu đo đạc thực tế từ PLC/Gateway khi `sourceMode=MQTT_LIVE` |

## 5. REST API Reference

| Method | Endpoint | Mô tả |
| :---: | :--- | :--- |
| `GET` | `/api/pms/status` | Lấy toàn bộ snapshot trạng thái PMS thời gian thực |
| `GET` | `/api/pms/alarms` | Lấy danh sách cảnh báo đang hoạt động và lịch sử 100 sự kiện gần nhất |
| `POST` | `/api/pms/alarms/ack` | Xác nhận cảnh báo (`{}` để xác nhận tất cả hoặc `{"id":"ALM-0001"}`) |
| `POST` | `/api/pms/control/scenario` | Kích hoạt kịch bản thử nghiệm (`normal`, `peak_overload`, `grid_failure`, `low_pf`, `voltage_sag`) |
| `POST` | `/api/pms/control/breaker` | Đóng/cắt máy cắt (`{"target":"MDB3","action":"OPEN"}`) có kiểm tra khóa liên động |
| `POST` | `/api/pms/control/reset` | Khôi phục trạng thái hệ thống về mặc định ban đầu |
| `POST` | `/api/pms/config` | Cập nhật `controlMode`, `sourceMode`, `demandLimitKw`, `genCapacityKw`, `pfTarget`, `loadSheddingEnabled`, `autoPfEnabled` |
| `GET` | `/api/pms/report/csv` | Tải báo cáo lịch sử công suất định dạng CSV |
