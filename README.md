# Hệ thống báo cáo giải ngân vốn đầu tư công – KBNN khu vực VIII

> **Đã gộp (11/2026):** repo này chứa cả hai phân hệ, dùng chung một CSDL Supabase (`omtcphhbbrizxybmyiuh`).
> Bảng của CV 1953 nằm trong schema riêng `bc1953` (tài khoản CSDL `bc1953_app`, tự đặt `search_path = bc1953`);
> bảng của phân hệ Tổng hợp nằm trong schema `public`. Tên miền `tonghopbaocaokv8.vercel.app` tự chuyển sang `/tonghop/`.

## Phân hệ Báo cáo CV 1953

Ứng dụng web nhập, gửi, tiếp nhận và tổng hợp báo cáo giải ngân của 12 đơn vị (Phòng Nghiệp vụ 2 + Phòng giao dịch 17–27).
Giao diện giữ nguyên bản Apps Script; máy chủ chạy bằng hàm Node.js trên **Vercel**, số liệu lưu trong **Postgres** (Supabase hoặc Vercel/Neon Postgres). Phòng giao dịch không truy cập được file Excel/Google.

```
public/chon.html    trang chủ chung (gốc "/" được rewrite tới đây, xem vercel.json): chọn phân hệ (CV 1953 / Tổng hợp theo CĐT) + liên kết TCKB+
public/cv1953/      phân hệ Báo cáo CV 1953 (một trang, gọi POST /api/rpc)
public/tonghop/     phân hệ Tổng hợp giải ngân theo chủ đầu tư (gọi thẳng Supabase, xem docs-tonghop.md)
supabase/           lược đồ + hàm SQL của phân hệ Tổng hợp (tonghop.sql, tonghop_seed.sql)
api/rpc.js          cổng API duy nhất (đăng nhập, nhập số liệu, quy trình, xuất biểu)
lib/                logic nghiệp vụ, xuất Excel/PDF, kết nối CSDL, lược đồ SQL
seed/raw.json       bản chụp số liệu từ file Excel tháng 10/2026 (cấu trúc dòng + số đầu kỳ tháng 9)
scripts/seed.js     nạp dữ liệu khởi tạo, sinh mã đăng nhập
scripts/dev.js      chạy thử trên máy (CSDL tạm trong bộ nhớ)
test/run.js         kiểm thử tự động (npm test)
```

## Cách hoạt động (khác bản Apps Script)
- **Nhập lũy kế, trong tháng tự tính:** PGD chỉ nhập cột *lũy kế*; cột *trong tháng* = lũy kế − lũy kế tháng trước (đầu kỳ = tháng 9 lấy từ file Excel).
- **Kỳ báo cáo:** mỗi kỳ có trạng thái và hạn nộp riêng. Cán bộ tổng hợp bấm “Chốt kỳ” để sang tháng sau; lũy kế được giữ làm số đầu kỳ. Kỳ cũ vẫn xem/in được, PGD nhập bù được nếu kỳ đó chưa gửi.
- **Tên chủ đầu tư:** dòng PGD dưới chủ đầu tư cha tự lấy tên cha; chủ đầu tư có nhiều phòng thanh toán ghi “Tên (Khu vực Tuyên Quang)” / “(Khu vực Hà Giang)” hoặc “(Phòng giao dịch nn)”.
- **In/xuất:** Excel (.xlsx) tải về; PDF mở trang in ở tab mới (Ctrl+P → Lưu thành PDF).

## Triển khai từng bước

### 1. Tạo cơ sở dữ liệu (Supabase – miễn phí)
1. Vào https://supabase.com → **New project** (chọn vùng Singapore), đặt mật khẩu CSDL và nhớ mật khẩu này.
2. **Project Settings → Database → Connection string → Transaction pooler** → sao chép chuỗi dạng  
   `postgresql://postgres.xxxx:[MẬT KHẨU]@aws-0-xxx.pooler.supabase.com:6543/postgres` (thay `[MẬT KHẨU]`).
   *(Nếu dùng Vercel Postgres/Neon thì lấy `DATABASE_URL` trong tab Storage của Vercel.)*

### 2. Nạp dữ liệu khởi tạo (làm một lần, trên máy tính có cài Node.js 20+)
```bash
git clone <địa chỉ repo của bạn>   # hoặc giải nén thư mục này
cd bc1953-web
npm install
# Windows PowerShell:  $env:DATABASE_URL="postgresql://..."
# macOS/Linux:         export DATABASE_URL="postgresql://..."
npm run seed
```
Lệnh này tạo bảng, nạp 4 biểu, số đầu kỳ (tháng 9) và số tháng 10, rồi **in bảng mã đăng nhập** của 14 tài khoản (Tổng hợp toàn tỉnh, 12 phòng, 1 cán bộ Nghiệp vụ 2) và ghi vào `ma-dang-nhap.txt` (đã chặn khỏi Git). Gửi mã riêng cho từng đơn vị.
Muốn nạp lại từ đầu: `npm run seed:force` (xóa toàn bộ số liệu hiện có).

### 2b. Cách không cần cài Node/npm trên máy (dùng khi mạng cơ quan chặn npm)
Chỉ cần trình duyệt. Làm **sau khi** mã nguồn đã lên GitHub và dự án đã Import vào Vercel (bước 3, 4):
1. Trên Vercel: **Settings → Environment Variables**, thêm `DATABASE_URL` (chuỗi Supabase) và `SETUP_KEY` (một chuỗi bí mật tự đặt, ví dụ `Kbnn-2026-xyz789`), rồi **Deployments → ⋯ → Redeploy**.
2. Mở trình duyệt: `https://<tên-miền-của-bạn>.vercel.app/api/setup?key=<SETUP_KEY>`
3. Trang hiện bảng 14 tài khoản kèm mã đăng nhập (chỉ hiện một lần – chép lại ngay). Nếu CSDL đã có dữ liệu, trang báo lỗi và không làm gì.
4. Xong: xóa biến `SETUP_KEY` trên Vercel và Redeploy để đóng chức năng này.
Đưa mã lên GitHub không cần Git: tạo repo, bấm **Add file → Upload files**, kéo thả *toàn bộ nội dung* thư mục `bc1953-web` (không kéo `node_modules`) rồi **Commit changes**.

### 3. Đưa mã nguồn lên GitHub
1. Tạo repo mới (nên để **Private**) tại https://github.com/new, ví dụ `bc1953-web`.
2. Trong thư mục dự án:
```bash
git init && git add . && git commit -m "Báo cáo CV 1953"
git branch -M main
git remote add origin https://github.com/<tài-khoản>/bc1953-web.git
git push -u origin main
```
`ma-dang-nhap.txt`, `.env`, `node_modules` đã nằm trong `.gitignore` nên không bị đẩy lên.

### 4. Triển khai trên Vercel
1. Đăng nhập https://vercel.com (tài khoản/nhóm của bạn) → **Add New… → Project → Import** repo vừa tạo.
2. Framework Preset: **Other**. Không cần Build Command; giữ mặc định.
3. **Environment Variables**: thêm `DATABASE_URL` = chuỗi kết nối ở bước 1 → **Deploy**.
4. Mở địa chỉ `https://<tên-dự-án>.vercel.app`, đăng nhập bằng mã ở bước 2.
Mỗi lần `git push` lên `main`, Vercel tự triển khai lại.

## Quản trị thường gặp (chạy trong Supabase → SQL Editor)
```sql
-- Thêm cán bộ Nghiệp vụ 2, phụ trách một số phòng (bỏ trống scope = tất cả các phòng)
INSERT INTO accounts (ten, ma, vt, scope) VALUES ('Nguyễn Văn A', 'K7M2Q9', 'NV2', 'Phòng giao dịch 17;Phòng giao dịch 18');
-- Đổi mã đăng nhập
UPDATE accounts SET ma = 'AB12CD' WHERE ten = 'Phòng giao dịch 20';
-- Đặt lại báo cáo của một phòng ở kỳ hiện tại về "Chưa gửi"
UPDATE status SET tt = 'Chưa gửi' WHERE pgd = 'Phòng giao dịch 20' AND ky = (SELECT v FROM kv WHERE k = 'ky');
-- Xem nhật ký thao tác
SELECT to_char(to_timestamp(ts/1000) AT TIME ZONE 'Asia/Bangkok','DD/MM/YYYY HH24:MI') AS luc, who, act, x, y, z FROM nhat_ky ORDER BY ts DESC LIMIT 100;
```
Tên tài khoản của cán bộ NV2 hiển thị ở màn hình đăng nhập. Tài khoản `Cán bộ Nghiệp vụ 2` do `npm run seed` tạo chỉ là mẫu, nên đổi tên/thêm đúng người.

## Sao lưu
Supabase tự sao lưu hằng ngày (gói miễn phí giữ 7 ngày). Nên thỉnh thoảng bấm xuất Excel biểu tổng hợp các kỳ đã chốt để lưu.

## Chạy thử trên máy (không cần CSDL)
```bash
npm run dev        # cần Node 22.13+; mở http://localhost:3000, mã đăng nhập in ra màn hình
npm test
```

## Thay đổi cấu trúc danh sách chủ đầu tư
Danh sách dòng nằm trong bảng `rowdef` (lấy từ `seed/raw.json`). Muốn thêm/bớt chủ đầu tư, sửa file Excel gốc, xuất lại `seed/raw.json` rồi nạp lại (`npm run seed:force`) **trước khi** các đơn vị nhập số liệu, hoặc nhờ người phát triển viết lệnh di chuyển số liệu.


## Đối chiếu số liệu THBC
1. Cán bộ Nghiệp vụ 2 hoặc tổng hợp đăng nhập → trang đầu → thẻ **Đối chiếu số liệu THBC** → **Tải file THBC (.xlsx)**: chọn file báo cáo 01b/TTKHN của THBC (đơn vị đồng). Làm trước khi các đơn vị nhập; mỗi kỳ tải lại một lần.
2. Số THBC theo từng phòng được lưu ở bảng `kbnn_ref` (đơn vị đồng). Khi PGD nhập số, đầu mỗi biểu hiện khung so sánh Thấp hơn / Cao hơn / Khớp (đổi ngay khi gõ), trang Tổng quan có bảng đối chiếu, và khi bấm Gửi báo cáo có cảnh báo (vẫn cho gửi).
3. Cách đối chiếu (file THBC không có cột chủ đầu tư nên so ở mức tổng từng phòng): Biểu 01 ↔ dòng "1. Vốn cân đối NSĐP" (cột kéo dài, cột kế hoạch năm); Biểu 02 ↔ "2.1 Vốn NSTW ngành, lĩnh vực"; Biểu 03 (21-25) ↔ "2.2 Vốn NSTW chương trình MTQG" (cộng 3 cột NSTW). Biểu 03 (26-30) chưa có dữ liệu THBC tương ứng. Sửa quy tắc ở mảng `MUC` đầu file `lib/doichieu.js`.
4. Coi là khớp khi chênh lệch ≤ 1 triệu đồng hoặc ≤ 0,5 triệu mỗi dòng đã nhập (do làm tròn).

## Quy trình ký duyệt thí điểm (Phòng giao dịch 17)

Chỉ PGD 17 (danh sách `THI_DIEM` trong `lib/common.js`); các phòng khác giữ luồng cũ.

Người nhập → *Trình KTT* → Kế toán trưởng → *Trình lãnh đạo* → Trưởng phòng → *Phê duyệt* (tự gửi NV2) →
Huy (NV2) *Tiếp nhận*, đối chiếu → *Xác nhận báo cáo* (sang tổng hợp) hoặc *Chuyển trả* (bắt buộc lý do) →
Cán bộ tổng hợp *Tiếp nhận* → *Trình lãnh đạo phòng*. Mọi bước trả lại đều bắt buộc ghi lý do và xóa chữ ký cũ.

Tài khoản được tự tạo khi chạy (không cần nạp lại dữ liệu), mã đăng nhập mặc định `bc1953`:
`PGD17 - Người nhập`, `PGD17 - Kế toán trưởng`, `PGD17 - Trưởng phòng`, `Huy (NV2 - PGD 17)` (chỉ thấy PGD 17).
Tài khoản cũ "Phòng giao dịch 17" bị ẩn khỏi danh sách đăng nhập. Mỗi người tự nhập họ tên ở tab *In & xuất*;
biểu in/xuất của PGD 17 hiện "(đã ký)" dưới từng chức danh đã ký trong kỳ.

## Quy trình ký duyệt (áp dụng cho cả 12 phòng)
- PGD 17–27: Người nhập → Kế toán trưởng → Trưởng phòng phê duyệt → gửi thẳng Tổng hợp.
- Phòng Nghiệp vụ 2: Người nhập → Lãnh đạo phòng phê duyệt → gửi thẳng Tổng hợp.
- Tổng hợp toàn tỉnh: Chuyên viên tổng hợp (tài khoản "Tổng hợp toàn tỉnh") tiếp nhận, đối chiếu, trình → "Trưởng phòng Tổng hợp" phê duyệt. Có thể chuyển trả kèm lý do ở bất kỳ bước nào của Tổng hợp.
- Tài khoản theo chức vụ được tự tạo khi khởi động (mã mặc định `bc1953`, đổi ngay sau khi đưa vào dùng). Tài khoản chung của từng phòng và cán bộ NV2 bị ẩn khỏi danh sách đăng nhập.

## Danh mục dự án (tab "📁 Danh mục dự án")
Dữ liệu dùng chung với ứng dụng `/tonghop/` (bảng `th_cdt` trong Supabase `bcgiaingan`). Máy chủ CV 1953 gọi các hàm SQL `cv_dm_*` (SECURITY DEFINER, kiểm tra khóa trong bảng `cv_khoa`) qua REST.
- Biến môi trường Vercel bắt buộc: `TONGHOP_KHOA` (trùng giá trị trong bảng `cv_khoa`). Tùy chọn: `TONGHOP_URL`, `TONGHOP_ANON`.
- Phòng giao dịch / Nghiệp vụ 2 chỉ thấy và sửa dự án có `kbnn` = phòng mình (không đổi được phòng); Cán bộ tổng hợp xem/sửa/thêm tất cả.
- Tên chủ đầu tư phải thuộc `lib/tenmau.json` (tên dòng chủ đầu tư trên mẫu báo cáo).

## Nhiều báo cáo trên cùng hệ thống (BC 1953, BC đánh giá KPI…)
Cây điều hướng bên trái chia theo báo cáo; mỗi báo cáo là một "module" độc lập, cùng dùng chung nền tảng:
- **Dùng chung:** tài khoản/phân quyền, kỳ báo cáo, quy trình ký duyệt (lập biểu → KTT → trưởng phòng → tổng hợp), danh mục dự án / chủ đầu tư (tab "Dùng chung").
- **Riêng mỗi báo cáo:** (1) cấu hình biểu nhập (cột, dòng, đơn vị tính), (2) **mẫu file THBC của báo cáo đó** (bộ đọc file riêng), (3) danh sách chỉ tiêu đối chiếu và khóa ghép dòng, (4) mục "Đối chiếu THBC" riêng ngay dưới báo cáo đó.
- **Cách đối chiếu (dùng chung cho mọi báo cáo):** mỗi báo cáo cung cấp 2 hàm — `soWeb(kỳ, khóa)` lấy số từ biểu nhập và `soTHBC(kỳ, khóa)` đọc từ file THBC đã nạp; phần so sánh (dung sai, "Khớp"/số chênh, cảnh báo khi trình – KTT – phê duyệt, bắt buộc lý do) viết một lần dùng cho tất cả.
- BC 1953 hiện dùng bảng `thbc_cdt` (đối chiếu theo lũy kế). BC KPI: khung đã tạo sẵn (mục "BC đánh giá KPI" trên cây), chờ biểu mẫu và mẫu THBC KPI.

## Ứng dụng "Chủ đầu tư báo cáo giải ngân" (`/cdt/`, tên miền riêng `cdtbaocaokv8.vercel.app`)
Chủ đầu tư tự nhập Biểu 01, 02, 03 (21-25), 03 (26-30) (không có Biểu 04); Kho bạc xác nhận số giải ngân, Sở Tài chính xác nhận kế hoạch vốn.
Dùng chung CSDL với BCĐT-TQ (bảng riêng tiền tố `cdt_`, tự tạo khi chạy lần đầu), danh sách chủ đầu tư lấy từ `rowdef` của BC 1953.

| Thành phần | Nội dung |
|---|---|
| `public/cdt/` | Giao diện (index.html, app.js, style.css) |
| `api/cdt.js` | Cổng API `POST /api/cdt` |
| `lib/cdtbc.js` | Nghiệp vụ: tài khoản, nhập số, quy trình, biểu tổng hợp, xuất Excel |
| `test/cdt.js` | Kiểm thử toàn luồng (`npm test`) |

**Cột mỗi biểu**: Kế hoạch vốn, Giải ngân lũy kế, Giải ngân trong tháng (tự tính = lũy kế − lũy kế kỳ trước) chi tiết đúng như cột lũy kế của biểu gốc;
Tỷ lệ giải ngân (tổng + từng nhóm vốn) và Ước giải ngân tháng sau (nhập theo nhóm vốn, tổng tự cộng); Ghi chú.
Nhóm vốn: B01/B02 = kéo dài 2025 / năm 2026; B03 (21-25) = 3 CT MTQG; B03 (26-30) = vốn GĐ 2021-2025 điều chuyển / năm 2026 (sửa ở `NHOM` đầu `lib/cdtbc.js`).

**Quy trình** (mỗi kỳ tháng):
1. Chủ đầu tư nhập (ô trống = giữ số kỳ trước) → *Gửi báo cáo* (hạn mặc định 15h ngày 30). Chưa có bên nào xác nhận thì *Thu hồi* được; đã có thì *Đề nghị sửa* (ghi lý do).
2. Mỗi KBNN nơi giao dịch (Phòng NV2, PGD 17–27) kiểm tra dòng của phòng mình: nếu khác thì điền **số KBNN** + lý do (bắt buộc), có nút *Điền số BCĐT-TQ*; bấm *Xác nhận số giải ngân* (hạn 15h ngày 01).
3. Sở Tài chính kiểm tra kế hoạch vốn: nếu khác thì điền **số STC** + lý do; *Xác nhận kế hoạch vốn* (hạn 15h ngày 02).
4. Đủ xác nhận → *Hoàn thành*, chủ đầu tư in / xuất Excel. KBNN, STC, Quản trị *Trả lại* được bất cứ lúc nào trước khi hoàn thành (bắt buộc lý do; xóa các xác nhận).

**Số chốt**: giải ngân = số KBNN (nếu có), KHV = số STC (nếu có), còn lại = số CĐT. Biểu tổng hợp: chủ đầu tư chưa gửi / bị trả lại thì lũy kế lấy theo BCĐT-TQ (ghi chú trên dòng).

**Tài khoản** (tự tạo): mỗi chủ đầu tư 1 tài khoản (mã ngẫu nhiên), `KBNN - <phòng>` × 12, `Sở Tài chính – xác nhận kế hoạch vốn`, `Quản trị - Phòng Nghiệp vụ 2` (mã mặc định `bc1953`, đổi ngay).
Quản trị xem / cấp lại mã, tải danh sách mã (CSV) ở tab *Tài khoản*; đặt kỳ hiện tại và hạn nộp ở tab *Kỳ & hạn nộp*.

**Triển khai tên miền riêng**: Vercel → Add New → Project → Import repo `bc1953-web` → đặt tên dự án `cdtbaocaokv8` →
Environment Variables: `DATABASE_URL` (giống dự án BCĐT-TQ) → Deploy. `vercel.json` tự chuyển gốc `/` của tên miền này sang `/cdt/`.
Ngoài ra `/cdt/` chạy được trên mọi tên miền hiện có của repo (vd. `https://bcdttq.vercel.app/cdt/`).
