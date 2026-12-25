# Bản chạy thử trên Vercel

Mục tiêu hiện tại là **chạy thử, chưa mở bán**. Project `anh-tiktok-store` thuộc team `anhtiktok`; không dùng hoặc sửa các project khác trong tài khoản.

## Trạng thái triển khai — 25/12/2026

**Bản hiện tại:** `dpl_G5fWUk55LJzKaGdWzxb3Dm5ZcSuP` READY, alias https://anh-tiktok-store.vercel.app. Khôi phục logo `at.` / ANH TIKTOK và favicon cũ; giữ giao diện mềm mại màu xanh lá, font local, thanh khuyến mãi 1 cm. Thêm hàng hiện thông báo và hiệu ứng badge, không tự mở giỏ; lỗi thiếu size hiển thị ngay trong dialog. Bộ test đầy đủ trước thay logo: 100 pass; sau thay logo: account/DOM 18 pass, build đạt. Kiểm tra HTTP sau deploy: 8 file công khai khớp byte với local, health/account/admin/catalog trả 200, demoMode vẫn true. Bằng chứng: `test-results/logo-deploy-2026-12-25/production.json`; ảnh logo local desktop/mobile cùng thư mục. Không kiểm tra được trình duyệt production vì công cụ browser báo không khả dụng. Phạm vi QA chưa bao phủ đầy đủ được ghi trong `test-results/validation-2026-12-25.md`.

**Bản trước:** `dpl_D93zfq72gRLfRekZYJcLktCGuAmD` READY. Khách hủy đơn trước khi giao, đặt lại với tồn kho mới và tự lưu địa chỉ mặc định sau lần đặt thành công đầu tiên khi chưa có địa chỉ. 100/100 test đạt, check/build đạt; HTTP Production xác nhận file giao diện khớp local, API hủy từ chối người chưa đăng nhập (401), demo giữ bật. Chi tiết: `test-results/customer-cancel-2026-12-24.md` và `customer-cancel-production.json`.

**Bản trước:** `dpl_Hp7HibVxUiQmbiURuhMDzgu8VEa4` READY. Đã gỡ trang giới thiệu: `/` mở thẳng cửa hàng, `/shop` vẫn hoạt động, `/gioi-thieu` chuyển về `/`, tài nguyên trang giới thiệu đã gỡ. Check/build đạt, kiểm thử account đạt 7/7. HTTP Production xác nhận `/` và `/shop` khớp catalog local, trang giới thiệu cũ trả 404, demo vẫn bật.

**Bản trước (trang giới thiệu đã được gỡ theo yêu cầu):** `dpl_911jgh4eUs3MaTHGLisqphVoreyY` READY. Trang chủ `/` giới thiệu shop, có nút vào cửa hàng `/shop` và các liên kết Nam/Nữ/Thể thao. Đã kiểm tra giao diện local desktop/390px, liên kết lọc Đồ nữ và HTTP Production khớp bản local; demo vẫn bật, 44 sản phẩm. Build đạt; test account/cloud chạy lại đạt 21/21 sau cập nhật đường dẫn và lỗi cleanup tệp tạm. Chi tiết: `test-results/home-intro-2026-12-24/REPORT.md` và `production.json`.

Bản trước: `dpl_8Z6k1AMpzDcneqCnnfKcJJXokA1Q` READY. Đã sửa cả ba lỗi checkout BUG-05/06/07 từng ghi bên dưới; 90/90 test đạt, check/build đạt, kiểm chứng HTTP Production đạt. Chi tiết: `test-results/checkout-fixes-2026-12-24/REPORT.md`. Các đoạn lịch sử bên dưới nói “chưa sửa” mô tả trạng thái trước bản này. Chế độ demo giữ nguyên; dịch vụ thật và browser E2E bổ sung vẫn chưa được xác nhận.

Cập nhật mới nhất: `dpl_5bMsccFByef4qQdc448SsKQ6aiQm` READY, đã tách bộ lọc thành Size chữ (XS–XXL, Freesize) và Size số (28–38 theo danh sách hiện có). Build đạt; kiểm thử bộ lọc đạt. Lần chạy DOM đầu có timeout ở kịch bản quick panel/logout không liên quan thay đổi; chạy lại toàn bộ file đạt 11/11. Trình duyệt đã xác nhận hai nhóm trên URL Production.

Bản mới nhất sau cập nhật bộ lọc: `dpl_3eikeSZdC57q5wB8hfWE3Xyo513X`, READY và gắn alias chính. Bộ lọc dùng dialog trượt từ phải trên mọi kích thước, chọn nhiều size/màu có tên, khoảng giá, xóa tất cả và nút xem số kết quả. Đã kiểm tra cú pháp, 11 kiểm thử DOM tích hợp đạt, build thành công; kiểm tra trình duyệt local 1280px/390px và mở dialog trên Production thành công. Bằng chứng ảnh: `test-results/filter-drawer-2026-12-24/desktop.jpg`. Ba lỗi nghiệp vụ QA trước đó chưa sửa trong thay đổi giao diện này.

Cập nhật thanh khuyến mãi sau bản sửa QA bên dưới: `dpl_BbDcDpHpjeQcqg84g6N4Rec1WGA2` hiện là bản mới nhất, đã READY và gắn alias chính. Chữ chạy vòng liền mạch trái → phải, chu kỳ 28 giây; nút lấy mã đứng cố định. Dừng khi hover/focus, tôn trọng cài đặt giảm chuyển động. Build thành công; trình duyệt local và Production xác nhận animation đang chạy và không tràn ngang ở viewport 1280px. Không thay đổi nghiệp vụ hoặc dữ liệu; ba lỗi QA bổ sung bên dưới vẫn chưa sửa.

Bản mới nhất: `dpl_CB283rF6PCDiEQnEJXBxgzhTQ3eL` đã READY, alias Production đã cập nhật. Bao gồm bốn bản sửa QA: phục hồi checkout khi giá/tồn thay đổi, bắt buộc phiên khách tại API tạo đơn, hoàn kho có giới hạn và ảnh đơn theo màu đã mua. Kiểm tra 75/75 test đạt, build thành công. Kiểm chứng trực tiếp sau deploy: health/trang chủ/account/admin trả 200, danh mục 44 sản phẩm, demo bật, ba file giao diện khớp local và POST đơn không đăng nhập trả 401. Bằng chứng: `test-results/deploy-2026-12-24/verification.json`.

Ba lỗi mới của đợt khảo sát bổ sung chưa được sửa: có thể trùng đơn sau mất phản hồi và ghé trang tài khoản; checkout cũ giữ thông tin của tài khoản trước khi đổi người đăng nhập; giỏ cho tăng quá giới hạn API 99. Xem `test-results/qa-followup-2026-12-24/REPORT.md`. Website vẫn chỉ chạy thử, chưa mở bán. Không chuyển lại dữ liệu local lên cloud trong lần deploy này.

Website chạy thử: **https://anh-tiktok-store.vercel.app**. Quản trị: **https://anh-tiktok-store.vercel.app/admin**; xem đơn tại **/admin#orders**.

- Đã liên kết project với thư mục mã nguồn.
- Đã tạo Vercel Blob `anh-tiktok-store-images`, public, vùng `hnd1`, gắn với môi trường Production.
- Đã đặt `STORE_DEMO_MODE=true` và một `CRON_SECRET` ngẫu nhiên trong môi trường Production.
- Turso `anh-tiktok-store-db`, gói Starter $0/tháng, đã tạo và kết nối Production sau khi chủ tài khoản xác nhận điều khoản.
- Đã chuyển 1 admin, 1 khách hàng, 20 sản phẩm, 0 đơn hàng từ bản sao local. Không có ảnh tải lên cần chuyển; ảnh catalog đi kèm tài nguyên tĩnh. Tài khoản cũ giữ nguyên mật khẩu; phải đăng nhập lại trên domain mới.
- Vercel đã build thành công và công bố website. Kiểm tra HTTPS thực tế: health, danh mục 20 sản phẩm, cấu hình demo, trang khách/admin và chatbot đều hoạt động; đường dẫn dữ liệu, môi trường và mã backend trả 404.
- 63 kiểm thử tự động đã đạt trước khi triển khai. Banner được cập nhật tự chuyển mỗi 5 giây, có nút tạm dừng/phát và điều khiển thủ công.
- Cập nhật danh mục ngày 23/12/2026: đã thêm 24 mẫu tham khảo (16 nam, 8 nữ), 41 biến thể màu và 56 ảnh trên Blob. Tổng cộng 44 sản phẩm; 20 sản phẩm cũ được giữ nguyên. Kiểm thử sau cập nhật: 64/64 đạt; API online và cả 56 ảnh đã được xác nhận hoạt động.

## Danh mục tham khảo mới

Cập nhật tiếp theo theo yêu cầu chủ shop: đã đưa cùng 24 mẫu vào SQLite local và tải đủ 56 ảnh về `assets/catalog/season-2026-12/`; local hiện có 44 sản phẩm. Lần cập nhật local này không deploy hoặc ghi dữ liệu cloud. Local và cloud vẫn là hai cơ sở dữ liệu độc lập.

Danh sách chọn lọc và URL nguồn nằm trong `scripts/catalog/season-2026-12.json`. Nguồn: danh mục hàng mới ICONDENIM và sản phẩm nữ Coolmate đang hiển thị ngày 23/12/2026; đây không phải bảng xếp hạng doanh số hoặc xác nhận độ phổ biến. Tên, ảnh và size tham khảo mẫu gốc; giá/tồn kho phục vụ chạy thử, mỗi biến thể có 8 sản phẩm giả lập. Không thêm đánh giá hoặc gắn nhãn bán chạy giả cho các mẫu này.

Đã bổ sung màu indigo, xanh nhạt, xanh dương, đỏ, hồng, tím, ngọc lục; hỗ trợ size XS, XXL và size số cho jeans trong admin, bộ lọc, giỏ hàng và chatbot. Chi tiết sản phẩm dẫn tới nguồn ảnh và bảng size gốc. Các mẫu tham khảo dùng bảng size của nhà sản xuất, không áp dụng bảng unisex chung.

Lệnh nhập đã chạy: `node --env-file=.env.local scripts/import-season-catalog.mjs --apply`. Script chỉ dùng khi bật demo, chặn ID trùng và không ghi đè sản phẩm. Snapshot trước nhập, ánh xạ ảnh và kết quả nằm trong `backups/catalog-import-2026-12-23/`. Danh mục cloud hiện độc lập với 20 sản phẩm seed/local. Ảnh tham khảo cần được thay bằng ảnh hàng thực tế hoặc có quyền sử dụng phù hợp trước khi mở bán.
- Bản sao dữ liệu trước chuyển đổi: `backups/2026-12-23T06-59-13-481Z/`. Nguồn hiện có 1 admin, 1 khách hàng, 20 sản phẩm, 0 đơn hàng.

Không dùng các gói deploy Railway cũ để triển khai Vercel.

## Kiến trúc

Cập nhật đã triển khai ngày 23/12/2026: `dpl_FmDE4gPKPcJXHDxGPQEGRKmR4CFV`, URL chính vẫn là https://anh-tiktok-store.vercel.app. Giao diện yêu cầu đăng nhập khách hàng khi thêm giỏ, tăng số lượng, mua lại hoặc mở checkout; đăng nhập/đăng ký xong quay về danh mục. Banner tiếp tục tự chuyển, đã bỏ ba nút tạm dừng/trước/sau. Cả 68 kiểm thử đạt; kiểm tra trực tiếp xác nhận nguồn giao diện đúng bản local, trang tài khoản hoạt động và 23 ảnh mới tải đủ.

Sau khi deploy READY và xác nhận ảnh, đã chạy `node --env-file=.env.local scripts/publish-photo-replacements.mjs --apply`: cập nhật đúng 12 mẫu minh họa, có đối chiếu phiên bản và sao lưu trước tại `backups/cloud-photo-replacements/`. Cloud hiện có 44 sản phẩm dùng ảnh chụp; 32 sản phẩm còn lại được đối chiếu không thay đổi. Không ghi lại dữ liệu tài khoản hoặc đơn hàng. Chế độ chạy thử vẫn bật. Script này dành cho lần chuyển đổi đã hoàn tất; không chạy lại hoặc bỏ kiểm tra phiên bản.

Trang HTML/CSS/JS được dựng vào `public-build` bằng danh sách file cho phép. `api/index.mjs` chạy Node.js 24 tại `hnd1`, truy cập Turso qua HTTPS/libSQL. Sản phẩm, tài khoản, đơn hàng, phiên đăng nhập và giới hạn yêu cầu được lưu trong cơ sở dữ liệu dùng chung giữa các instance. Ảnh tải lên nằm ở Vercel Blob; giới hạn 3 MB/ảnh, JPG/PNG/WebP. Runtime không ghi SQLite hoặc ảnh vào ổ đĩa tạm của Vercel.

Phiên đăng nhập cloud hết hạn sau 8 giờ, được lưu bằng mã băm và dùng được qua các lần khởi động instance. Khách hàng và admin vẫn dùng hai loại phiên riêng. Đổi mật khẩu hoặc đăng xuất thu hồi phiên trong cơ sở dữ liệu. API tạo admin lần đầu qua web bị khóa.

Chế độ thử nghiệm hiện thông báo trên trang chủ và checkout, tắt SMTP và chuyển khoản ngay cả khi đã cấu hình chúng. Đơn thử nghiệm vẫn lưu và thay đổi tồn kho để kiểm tra quy trình. Chỉ nhập thông tin giả lập; chưa thực hiện thanh toán/giao hàng thật.

## Quy trình dùng khi triển khai lại

**Migration đã thực hiện. Không chạy lại bước chuyển dữ liệu trên database hiện có.** Các bước migration dưới đây dùng để tái lập trên một database mới, rỗng khi cần.

Sau khi Turso được tạo và kết nối với Production, tải biến môi trường bằng CLI đã đăng nhập; không chép khóa vào chat hoặc Git:

```powershell
npx --yes vercel@latest env pull .env.local --environment production --scope anhtiktok
```

Cần có `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BLOB_READ_WRITE_TOKEN` (hoặc cấu hình Blob OIDC phù hợp), `STORE_DEMO_MODE` và `CRON_SECRET` trên Vercel. CLI không tải lại giá trị của biến được đánh dấu Sensitive; bản placeholder trong file local không dùng để kiểm tra cron.

Chuyển dữ liệu từ bản sao vào cơ sở dữ liệu cloud **rỗng**:

```powershell
$env:MIGRATION_SOURCE_FILE = (Resolve-Path 'backups/2026-12-23T06-59-13-481Z/store.sqlite').Path
npm run cloud:migrate
Remove-Item Env:MIGRATION_SOURCE_FILE
```

Lệnh giữ tài khoản/mật khẩu đã băm, sản phẩm, đơn, hồ sơ; chuyển ảnh được tham chiếu sang Blob và thay URL trong dữ liệu. Không mang theo phiên cũ, token khôi phục/xác minh hoặc hàng đợi email cũ. Từ chối ghi đè cơ sở dữ liệu có dữ liệu. Nếu chuyển ảnh thành công nhưng giao dịch DB thất bại, ảnh đã tải có thể còn trên Blob; đối chiếu trước khi dọn thủ công. Không chạy `cloud:setup` trước khi migrate: lệnh setup chỉ dành cho cửa hàng cloud hoàn toàn mới.

Sau khi đối chiếu số bản ghi và ảnh:

```powershell
npm run check
npm test
npm run build:vercel
npx --yes vercel@latest deploy --prod --yes --scope anhtiktok
```

CLI `vercel build --prod` trên máy Windows hiện gặp lỗi quyền tạo symlink trong cache builder. Build tài nguyên của ứng dụng vẫn thành công; lần deploy sẽ build trên Vercel. Không dùng `--prebuilt` với thư mục `.vercel/output` chưa hoàn tất.

Nguồn tải lên loại trừ `.env*`, dữ liệu, backup, ZIP, test và file riêng. `vercel.json` chỉ xuất bản `public-build` cùng API được đóng gói. Không đưa file SQLite vào thư mục công khai.

Kiểm tra URL chính thức sau deploy: `/health`, `/api/products`, `/api/store/config`, `/account`, `/admin` và chatbot. Admin tiếp tục dùng tài khoản đã tạo trên máy; xem đơn ở `/admin#orders`. Kiểm tra cookie Secure, hiển thị chế độ thử nghiệm và không cho truy cập file dữ liệu. Dùng domain Production chuẩn; runtime từ chối Host khác. Khi gắn tên miền riêng, đặt `APP_ORIGIN=https://ten-mien` và deploy lại.

## Email, sao lưu và vận hành

Email chưa hoạt động trong chế độ thử nghiệm. Khi cấu hình SMTP và tắt demo sau này, API xử lý tối đa 3 email mỗi lượt nền bằng `waitUntil`; cron `/api/mail-worker` chạy mỗi ngày lúc 01:00 UTC để thử lại thư tồn. Worker có khóa nhận việc và thời hạn 120 giây; không cam kết gửi đúng một lần nếu tiến trình mất sau khi SMTP đã nhận thư. Theo dõi hàng đợi trong báo cáo admin; lượng email lớn cần worker/lịch chạy phù hợp hơn.

`npm run backup` chỉ sao lưu dữ liệu SQLite **trên máy**, không sao lưu Turso hoặc Blob. Sau chuyển đổi, dữ liệu cloud và local độc lập. Cần thiết lập sao lưu/khôi phục Turso và lưu bản sao ảnh trước khi mở bán; không chép lại snapshot local đè dữ liệu cloud.

Trước mở bán cần chọn gói hosting cho phép thương mại, thay ảnh/chính sách/thông tin liên hệ mẫu, thiết lập SMTP, kiểm tra quy trình thanh toán/vận chuyển, sao lưu và kiểm thử khôi phục. Không chỉ tắt thông báo demo để mở bán.

Tài liệu nhà cung cấp: [Node.js runtime](https://vercel.com/docs/functions/runtimes/node-js), [Turso Marketplace](https://vercel.com/marketplace/tursocloud), [Blob](https://vercel.com/docs/vercel-blob), [CLI](https://vercel.com/docs/cli).
