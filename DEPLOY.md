# Triển khai Anh TikTok Store

Đã chuẩn bị mã chạy production, chưa có dịch vụ hosting hoặc URL công khai được tạo. Không dùng file `anh-tiktok-store.zip` cũ để triển khai bản mới.

## Gói triển khai

`Dockerfile` dùng Node.js 24, chỉ cài dependency runtime và chép mã/ảnh công khai. `.dockerignore` không đưa `.env`, DB, bản sao lưu, kết quả test hoặc ảnh chụp vào image. Gói mã nguồn ở `deploy/anh-tiktok-store-deploy.zip` cũng không chứa dữ liệu khách hàng hoặc tài khoản admin hiện tại.

Chưa build Docker image trên máy này vì Docker chưa được cài. Các kiểm thử Node chạy riêng với cơ sở dữ liệu tạm.

## Railway

1. Kết nối tài khoản Railway. Tạo project/service trống, chưa triển khai ngay.
2. Gắn một volume tại `/data`. Chỉ chạy **một replica** cho SQLite và phiên đăng nhập trong bộ nhớ.
3. Tạo domain công khai của Railway. Dùng domain được cấp trước; tên miền riêng có thể thêm sau.
4. Thiết lập biến môi trường cho service:

   - `NODE_ENV=production`
   - `HOST=0.0.0.0`
   - `STORE_DATA_DIR=/data`
   - `BACKUP_DIR=/data/backups`
   - `APP_ORIGIN=https://<domain-được-cấp>` (không dấu `/` cuối). Có thể bỏ biến này nếu Railway đã cấp `RAILWAY_PUBLIC_DOMAIN`.
   - `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`: nhập trực tiếp trong mục Variables/Secrets của hosting cho lần khởi tạo DB mới. Không gửi mật khẩu qua chat. Khi đã có admin, startup giữ nguyên tài khoản, không đặt lại mật khẩu.
5. Build bằng `Dockerfile`; start command theo CMD, hoặc `node scripts/start-production.mjs`. Đặt healthcheck `/health`, timeout 120 giây. Không chạy bootstrap trong pre-deploy vì volume chưa được gắn ở bước đó.
6. Triển khai thư mục mã sạch bằng Railway CLI (`railway up`) hoặc repository riêng đã kết nối. Không tải thư mục `data` hay `.env` cùng mã nguồn. Xóa biến `ADMIN_PASSWORD` trên hosting sau lần khởi tạo thành công.
7. Kiểm tra URL HTTPS, đăng nhập khách/admin, tải ảnh, giỏ hàng và đơn thử riêng. Xác nhận dữ liệu vẫn còn sau một lần redeploy trước khi mở bán.

Startup bắt buộc HTTPS và đường dẫn dữ liệu tuyệt đối. Trên Railway, nếu thiếu volume hoặc đường dẫn dữ liệu nằm ngoài volume, ứng dụng dừng thay vì chạy với dữ liệu tạm. Cookie đăng nhập trong production luôn có Secure. Endpoint tạo admin công khai bị khóa.

Chưa mua gói hosting hay đăng ký tên miền. Kiểm tra gói và hạn mức trong tài khoản trước khi tạo tài nguyên tính phí. Dịch vụ có volume có thể gián đoạn ngắn lúc redeploy.

## Dữ liệu hiện có và backup

Gói source không chuyển dữ liệu từ máy cá nhân. Nếu muốn giữ tài khoản, sản phẩm đã sửa, ảnh upload và đơn hiện có, cần sao lưu SQLite nhất quán bằng `npm run backup`, sau đó chuyển bản sao và uploads vào volume khi máy chủ đích đã dừng. Không chép trực tiếp DB đang ghi, không ghép DB cũ với WAL/SHM khác và không ghi đè DB của dịch vụ đang có đơn mới. Cần xác nhận lựa chọn giữ dữ liệu hay khởi tạo mới trước lần chuyển này.

`/data/backups` nằm cùng volume nên không bảo vệ được trường hợp mất cả volume. Sau khi có hosting, cấu hình bản sao ở nơi riêng hoặc dùng tính năng backup của nhà cung cấp.

## Hosting/VPS khác

Có thể dùng cùng Dockerfile với ổ bền vững mount tại `/data`, reverse proxy HTTPS, `APP_ORIGIN` đúng tên miền, và start command ở trên. Không mở trực tiếp cổng HTTP ra Internet khi chưa có HTTPS/reverse proxy. Các biến SMTP/ngân hàng trong `.env.example` là tùy chọn và phải nhập ở hosting, không đưa vào source.

Tài liệu chính thức: [Dockerfile](https://docs.railway.com/builds/dockerfiles), [volume](https://docs.railway.com/volumes), [healthcheck](https://docs.railway.com/deployments/healthchecks), [CLI deploy](https://docs.railway.com/cli/up), [giá và hạn mức](https://docs.railway.com/pricing/plans).
