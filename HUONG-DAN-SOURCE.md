# Source code Anh TikTok Store — 25/12/2026

Bản này giữ logo `at.` / ANH TIKTOK cũ, giao diện xanh lá và các chức năng giỏ hàng, chọn size, đăng nhập khách, quản trị sản phẩm, đơn hàng, hủy/đặt lại và lưu địa chỉ. Đã gỡ giao diện theo mùa, lịch Noel/Tết và mục quản trị tương ứng.

## Chạy trên máy mới

1. Cài Node.js **24.x**.
2. Giải nén ZIP vào một thư mục, mở terminal tại thư mục có `package.json`.
3. Chạy:

```powershell
npm ci
npm run dev
```

Mở http://localhost:5173. Không mở `index.html` trực tiếp và không dùng Live Server vì website cần API Node.js.

Lần đầu, chương trình tạo database local mới với 20 sản phẩm mẫu. Để dựng danh mục 44 sản phẩm với ảnh chụp đã đi kèm, chạy hai lệnh sau **một lần trên bản giải nén mới, trước khi sửa sản phẩm**:

```powershell
node scripts/import-local-catalog.mjs
node scripts/replace-local-illustrations.mjs
```

Ảnh đã nằm trong `assets/`. Không cần lấy database cũ để chạy website. Dữ liệu mẫu không thay thế dữ liệu bán hàng thực tế.

## Tài khoản

- Mở http://localhost:5173/admin để tạo tài khoản quản trị đầu tiên trên bản local mới.
- Khách đăng ký tại http://localhost:5173/account.
- Không có mật khẩu admin mặc định. Tài khoản và đơn hàng của website đang online không nằm trong ZIP.

## Cấu hình và kiểm tra

Không cần `.env` để chạy local mặc định. Nếu muốn cấu hình cổng/email, sao chép `.env.example` thành `.env` và điền thông tin của bạn. Giữ các khóa bí mật ngoài mã nguồn chia sẻ.

```powershell
npm run check
node --test --test-concurrency=1 tests/*.test.js
npm run build:vercel
```

Giao diện nằm trong `index.html`, `src/`, `styles.css`, `storefront.css`, `account/`, `admin/`; API và lưu trữ ở `backend/`, `server.mjs`, `api/`. Bộ kiểm thử ở `tests/`.

Vercel cần cấu hình Turso và Blob của môi trường đích; đọc `VERCEL.md` và `OPERATIONS.md`. Đây là tài liệu vận hành có lịch sử triển khai, không phải dữ liệu/kết nối đã cấu hình sẵn trong ZIP. Không chạy migration lên database có dữ liệu.

ZIP không chứa `.env.local`, `.vercel`, `node_modules`, database, upload của khách/quản trị, backup hoặc log kiểm thử. Giữ các giấy phép và nguồn ảnh/font đi kèm. Email, thanh toán và vận chuyển thật vẫn cần cấu hình, kiểm thử riêng trước mở bán.
