# Anh TikTok Store

Website bán quần áo với nhận diện Anh TikTok Store, logo `at.` cũ, tông xanh lá và nền kem, dành cho danh mục nam, nữ và thể thao.

Bản source ngày 25/12/2026 đã gỡ giao diện theo mùa. Giữ banner tự chuyển, bộ lọc trượt từ phải, thông báo thêm giỏ và nhắc chọn size ngay trong dialog. Đọc [Hướng dẫn chạy bản source](HUONG-DAN-SOURCE.md) trước khi sử dụng ZIP; các ghi chép lịch sử bên dưới mô tả môi trường của shop, không phải dữ liệu riêng có sẵn trong bản source.

## Chạy ngay

**Triển khai Vercel:** cấu hình, chuyển dữ liệu sang Turso/Blob và trạng thái bản chạy thử nằm trong [VERCEL.md](VERCEL.md). Các lệnh và đường dẫn localhost bên dưới dành cho bản chạy trên máy; dữ liệu local và cloud độc lập.

**Danh mục hiện tại:** local và bản chạy thử Vercel đều có 44 sản phẩm, gồm 24 mẫu bổ sung với 56 ảnh lưu tại `assets/catalog/season-2026-12/` trên máy. Mở `http://localhost:5173/#products` để xem local hoặc [bản Vercel](https://anh-tiktok-store.vercel.app). Hai cơ sở dữ liệu vẫn độc lập. Lệnh `node scripts/import-local-catalog.mjs` thêm những mẫu còn thiếu, không ghi đè sản phẩm đã có.

Đã thay 12 mẫu minh họa SVG bằng mẫu có ảnh chụp thật trên local và Vercel; hiện cả 44 sản phẩm đều dùng ảnh chụp. 23 ảnh thay thế nằm trong `assets/catalog/real-photos/`; tên, màu và size được cập nhật cùng ảnh. Nguồn và dữ liệu thay thế lưu ở `scripts/catalog/local-photo-replacements.json`. Snapshot local trước thay đổi: `backups/2026-12-23T13-51-47-702Z/`; snapshot cloud của 12 mẫu ở `backups/cloud-photo-replacements/`. Lệnh thay thế đã chạy, không chạy lại để tránh ghi đè chỉnh sửa sau này.

Cần **Node.js 24+** (dùng SQLite tích hợp). Lần đầu chạy `npm ci` để cài thư viện gửi email và công cụ kiểm thử.

```powershell
cd "C:\công việc\webbanhang"
npm run dev
```

Mở **http://localhost:5173**. Dừng bằng `Ctrl+C`. Nếu cổng đã được dùng:

```powershell
$env:PORT = 5174
npm run dev
```

Không mở `index.html` bằng `file://` hoặc dùng static server khác: trang bán hàng và quản trị cần API của `server.mjs`.

## Tài khoản khách hàng

Biểu tượng tài khoản và liên kết Đăng nhập / Đăng ký trên cửa hàng mở **http://localhost:5173/account**. Khách có thể đăng ký bằng họ tên, email và mật khẩu từ 10 ký tự; đăng nhập, xem thông tin tài khoản, tiếp tục mua sắm và đăng xuất. Email được chuẩn hóa và không thể đăng ký trùng.

Tài khoản khách lưu trong bảng `customers` của SQLite, độc lập với bảng `admins`. Cookie phiên khách hàng riêng, HttpOnly/SameSite=Strict, hết hạn sau 8 giờ hoặc khi máy chủ khởi động lại. Đăng ký khách hàng không cấp quyền quản trị. Có xác minh email và quên mật khẩu khi cấu hình SMTP; chưa tích hợp Google/Apple. API tạo đơn mới bắt buộc phiên khách hàng và gắn đơn với tài khoản đó; hết phiên ở checkout chuyển về đăng nhập, giữ giỏ. Đơn khách vãng lai cũ vẫn được theo dõi bằng cookie riêng trên trình duyệt đặt hàng (30 ngày).

## Đăng nhập và quản trị sản phẩm

1. Chủ cửa hàng mở riêng **http://localhost:5173/admin** để quản trị. Trang bán hàng chỉ dẫn tới tài khoản khách, không dẫn tới trang quản trị.
2. Lần đầu, nhập tên, email, mật khẩu từ 10 ký tự và xác nhận mật khẩu để tạo tài khoản quản trị duy nhất. Không có tài khoản/mật khẩu mặc định.
3. Những lần sau, đăng nhập bằng tài khoản đã tạo. Nút **Đăng xuất** kết thúc phiên; phiên cũng hết hạn sau 8 giờ hoặc khi máy chủ khởi động lại.
4. Bấm **Thêm sản phẩm**, điền tên, danh mục, đối tượng, mô tả, giá, size, màu và tồn kho từng biến thể. Tải ảnh JPG/PNG/WebP tối đa 5 MB hoặc nhập URL HTTPS/đường dẫn ảnh có sẵn.
5. Bấm **Sửa** ở hàng sản phẩm để chỉnh thông tin. Có thể bật/tắt hiển thị, Hàng mới, Bán chạy, Đồ thể thao. Giá niêm yết lớn hơn giá bán sẽ tạo nhãn giảm giá.
6. Lưu thay đổi rồi quay lại cửa hàng. Danh mục tự tải lại khi cửa sổ được mở lại hoặc nhận thay đổi từ tab admin cùng nguồn. Giỏ được đối chiếu với giá và tồn kho mới.

Admin có tìm kiếm, lọc danh mục/trạng thái, thống kê tổng sản phẩm và tồn kho. Form cảnh báo khi đóng mà chưa lưu; máy chủ từ chối ghi đè một phiên bản sản phẩm đã được sửa ở nơi khác (đóng form, bấm **Tải lại**, rồi mở lại để sửa).

Tài khoản và sản phẩm lưu tại `data/store.sqlite`; ảnh tải lên ở `data/uploads/`. Dữ liệu không mất khi tải lại trang hay khởi động lại máy chủ. Sao lưu toàn bộ thư mục `data/` sau khi dừng máy chủ; thư mục này không được đưa vào bản ZIP mã nguồn. `src/data.js` chỉ là dữ liệu khởi tạo lần đầu; chỉnh sản phẩm qua trang admin sau đó.

Mật khẩu được băm với scrypt và salt riêng; cookie phiên HttpOnly/SameSite=Strict. API thêm/sửa/tải ảnh kiểm tra phiên và nguồn yêu cầu ở máy chủ. Máy chủ chỉ nghe trên loopback và chấp nhận host localhost/127.0.0.1; bản hiện tại chạy trên máy của bạn. Có khôi phục mật khẩu qua email khi cấu hình SMTP.

## Chức năng vận hành bổ sung

Thông báo đơn/yêu cầu trả hàng tự kiểm tra mỗi 20 giây; hồ sơ và 10 địa chỉ khách hàng; điền địa chỉ khi checkout; đặt lại đơn; xác minh email và khôi phục mật khẩu qua SMTP; vận đơn và phí giao thực tế; ghi nhận thu/hoàn tiền; trả toàn bộ đơn; báo cáo, CSV và cảnh báo tồn kho. Có lệnh `npm run backup` và khóa tạo admin trên web khi chạy production. Chi tiết và giới hạn ở [OPERATIONS.md](OPERATIONS.md).

## Nhận và quản lý đơn hàng

Chủ shop mở **http://localhost:5173/admin#orders**, đăng nhập rồi chọn **Đơn hàng**. Danh sách có tên khách, số điện thoại, sản phẩm, số lượng, tổng tiền và trạng thái; tìm theo mã đơn/tên/số điện thoại, lọc trạng thái và phân trang 50 đơn. Bấm **Tải lại đơn hàng** để xem đơn mới; **Xem đơn** để đọc địa chỉ, ghi chú, từng size/màu và cập nhật tiến độ.

Luồng xử lý: **Chờ xác nhận → Đã xác nhận → Đang giao → Đã giao**. Có thể hủy khi chờ xác nhận hoặc đã xác nhận; hủy sẽ hoàn tồn kho đúng một lần. Đơn đã giao/đã hủy không mở lại; khách có thể yêu cầu trả toàn bộ đơn đã giao, admin duyệt/nhận lại hàng và ghi nhận hoàn tiền.

Khách bấm xác nhận đặt hàng sẽ gửi đơn tới máy chủ. Máy chủ lấy giá hiện hành, tính HELLO10 và phí vận chuyển, kiểm tra size/màu/tồn kho rồi lưu đơn và trừ kho trong cùng giao dịch SQLite. Nếu giá thay đổi hoặc thiếu hàng, đơn không được lưu và kho không bị trừ. Mỗi yêu cầu có mã chống tạo trùng khi gửi lại. Thay đổi đơn có kiểm tra phiên bản để tránh ghi đè giữa hai quản trị viên/tab.

Đơn nằm trong bảng `orders` của `data/store.sqlite`, giữ nguyên khi khởi động lại. Chỉ admin được xem tất cả đơn; khách đăng nhập chỉ xem đơn thuộc tài khoản mình, khách vãng lai chỉ xem đơn thuộc cookie trình duyệt của mình. Lịch sử đơn mẫu cũ trong localStorage không tự chuyển thành đơn thật. Bản hiện tại chạy trên máy cục bộ; khách bên ngoài chưa truy cập được cho tới khi triển khai hosting.

## Cấu trúc thư mục

```text
webbanhang/
├── index.html                 # Trang chủ, header, footer, khung modal
├── styles.css                 # Responsive layout, component và trạng thái
├── storefront.css             # Giao diện cửa hàng theo mẫu mới
├── package.json               # Lệnh chạy, kiểm tra và dependency
├── server.mjs                 # HTTP server + API, chỉ nghe trên máy cục bộ
├── admin/
│   ├── index.html             # Thiết lập, đăng nhập và quản lý sản phẩm
│   └── admin.css              # Giao diện quản trị responsive
├── backend/
│   ├── api.mjs                # Phiên đăng nhập, sản phẩm, tải ảnh
│   ├── database.mjs           # SQLite và khởi tạo 20 sản phẩm
│   └── validation.mjs         # Kiểm tra dữ liệu tại máy chủ
├── data/                      # Tự tạo khi chạy; không chia sẻ trong ZIP
│   ├── store.sqlite           # Tài khoản admin và danh mục đã lưu
│   └── uploads/               # Ảnh sản phẩm tải lên
├── src/
│   ├── data.js                # 20 sản phẩm, Nam/Nữ, màu, size, tồn kho mẫu
│   ├── store.js               # Tìm kiếm/lọc, chuẩn hóa giỏ, tính tiền, lưu trữ
│   ├── cards.js               # Thẻ sản phẩm, màu và bảng thêm nhanh
│   ├── storefront.js          # Mega menu, tìm kiếm, slideshow, dải sản phẩm
│   ├── app.js                 # Giao diện và xử lý sự kiện
│   ├── admin.js               # Đăng nhập, bảng quản lý, form thêm/sửa
│   └── html.js                # Escape nội dung trước khi hiển thị HTML
├── assets/
│   ├── favicon.svg
│   ├── hero.jpg               # Ảnh thời trang banner
│   ├── hero-fallback.svg      # Banner dự phòng
│   ├── demo-qr.svg            # QR thật chứa văn bản demo, không chuyển tiền
│   ├── collection-shirts.svg
│   ├── collection-pants.svg
│   ├── collection-accessories.svg
│   ├── reference/             # Ảnh banner/sản phẩm tham khảo và sources.json
│   └── products/              # SVG mặt trước/sau cho từng sản phẩm và màu
├── scripts/
│   ├── generate-assets.mjs    # Tạo lại minh họa SVG từ dữ liệu sản phẩm
│   └── download-reference-assets.mjs # Tải lại ảnh tham khảo khi cần
├── tests/
│   ├── store.test.js          # Kiểm tra logic giỏ hàng và bộ lọc
│   └── admin.test.js          # HTTP API, quyền truy cập, lưu dữ liệu
└── README.md
```

## Chức năng

- Header sticky, thanh thông tin và khuyến mãi xanh; tìm kiếm theo tên/danh mục không phân biệt dấu tiếng Việt; phím `/` mở tìm kiếm, Enter chuyển đến kết quả.
- Mega menu Nam/Nữ/Thể thao mở bằng hover, click hoặc bàn phím; menu điện thoại có mục thu gọn; Escape để đóng.
- Banner 3 slide tự chuyển mỗi 5 giây, có chỉ báo chọn slide; đã bỏ ba nút tạm dừng, trước và sau theo yêu cầu. Tạm dừng khi rê chuột, focus vào banner hoặc chuyển tab; mặc định tắt tự chạy nếu thiết bị bật giảm chuyển động; danh mục ảnh tròn, Flash Sale, hàng mới theo Nam/Nữ và bộ sưu tập.
- Kết hợp lọc danh mục, size, màu, khoảng giá; sắp xếp mới nhất và giá tăng/giảm; xóa từng bộ lọc.
- 20 sản phẩm: 8 mẫu ảnh chụp và 12 mẫu SVG. Thẻ có giá, tag mới/giảm giá, ảnh phụ khi hover; đổi màu ngay trên thẻ và chọn size để thêm nhanh vào giỏ.
- Lọc Nam/Nữ, thể thao, hàng mới, bán chạy cùng loại sản phẩm, size, màu, giá; tìm kiếm ở header tìm trên toàn bộ cửa hàng.
- Chi tiết sản phẩm có ảnh thay đổi theo màu, lựa chọn size, số lượng, chất liệu, bảng quy đổi size và tình trạng còn hàng.
- Giỏ slide-over, tăng/giảm/xóa, gộp đúng size–màu, giới hạn tồn kho, mã ưu đãi và tự tính phí giao hàng.
- Giao diện yêu cầu phiên khách hàng trước khi thêm nhanh, thêm ở chi tiết, tăng số lượng, mua lại hoặc mở checkout. Chưa đăng nhập chuyển tới `/account?next=shopping`; đăng nhập/đăng ký thành công quay về `/#products`. Phiên admin không thay thế phiên khách; API tạo đơn kiểm tra lại phiên tại máy chủ. Giỏ vẫn lưu ở trình duyệt; đơn guest cũ vẫn xem được, không tạo đơn guest mới.
- Khi API báo xung đột lúc đặt hàng, tải lại giá/tồn kho, đưa khách về giỏ và yêu cầu xác nhận lại; giữ thông tin giao hàng vừa nhập trong bộ nhớ. Nếu tải thất bại, giữ form và báo thử lại. Không tự gửi lại đơn theo giá mới.
- Hủy đơn và nhận hàng trả dùng chung kiểm tra giới hạn tồn 100.000, rollback toàn giao dịch nếu không hoàn được kho. Snapshot ảnh đơn được lưu theo màu đã mua.
- Checkout có họ tên, số điện thoại Việt Nam, địa chỉ, ghi chú và COD; đơn được gửi tới máy chủ với mã duy nhất.
- Lịch sử đơn từ mục Đơn hàng của tôi ở chân trang hoặc tài khoản; đơn lưu SQLite, giỏ lưu localStorage và đồng bộ giữa các tab.
- Trạng thái rỗng, thông báo thao tác, kiểm tra form; dialog hỗ trợ Escape và khóa focus; hỗ trợ reduced motion.

## Dữ liệu và quy tắc demo

- Mã **HELLO10** giảm **10% tạm tính**, không giới hạn số lần dùng trong bản demo.
- Phí giao hàng **30.000đ**, miễn phí từ **499.000đ tạm tính trước giảm giá**.
- Size S/M/L/XL cho quần áo, Freesize cho phụ kiện. Tồn kho mẫu: 8 mỗi biến thể quần áo, 15 mỗi biến thể phụ kiện.
- Áo Boxy màu trắng size XL được đặt hết hàng để thử trạng thái unavailable.
- Giỏ và mã ưu đãi: `anh-store:cart:v1`, `anh-store:coupon:v1`. Mã yêu cầu đặt hàng tạm nằm trong sessionStorage để thử gửi lại khi mất phản hồi.
- Lỗi lưu đơn không làm mất giỏ hàng. Trình duyệt bị chặn lưu giỏ sẽ báo dữ liệu chỉ còn trong phiên.
- Đơn và thông tin liên hệ được lưu trong SQLite của cửa hàng. Xóa dữ liệu trình duyệt không xóa đơn trên máy chủ. Dùng dữ liệu giả và cơ sở dữ liệu tạm khi kiểm thử.

## Phạm vi thanh toán

Đặt hàng COD và chuyển khoản thủ công (khi cấu hình ngân hàng) đã có backend nhận đơn, tính tổng tiền và trừ/hoàn tồn kho. Việc xác nhận, giao hàng và thu COD do cửa hàng thực hiện; website chưa kết nối hãng vận chuyển, cổng thanh toán hoặc xác minh giao dịch ngân hàng. QR demo không còn là lựa chọn thanh toán.

Triển khai Internet cần cấu hình hosting/domain, HTTPS, cookie Secure, thiết lập tài khoản chủ shop, khôi phục tài khoản và sao lưu phù hợp. Thay email, liên kết mạng xã hội, chính sách, ảnh và dữ liệu mẫu bằng nội dung thật của shop.

## Tùy chỉnh

- Tên shop, nội dung banner/footer: `index.html`; các nội dung modal: `src/app.js`.
- Màu chủ đạo và giao diện trang chủ: `storefront.css`. Kiểu modal/checkout dùng chung: `styles.css`.
- Sản phẩm/giá/chất liệu/tồn kho: trang `/admin`; `src/data.js` chỉ dùng khởi tạo DB lần đầu.
- Đổi sản phẩm hoặc màu rồi tạo lại SVG: `node scripts/generate-assets.mjs`.
- Ảnh ở `assets/reference/` lấy từ trang Coolmate do người dùng chỉ định để dựng bản demo sát mẫu; URL gốc của từng ảnh ghi trong `assets/reference/sources.json`. Đây là tài sản tham khảo của bên thứ ba; khi bán hàng chính thức, thay bằng ảnh sản phẩm của shop hoặc ảnh có quyền sử dụng phù hợp. Một banner phụ được tải từ [Unsplash CDN](https://images.unsplash.com/photo-1488161628813-04466f872be2?auto=format&fit=crop&w=1200&q=85). Các minh họa SVG được tạo trong dự án. QR minh họa được tạo từ API QR Server và lưu cục bộ.
- Font Be Vietnam Pro tải từ Google Fonts; khi offline tự dùng Arial/sans-serif. Toàn bộ ảnh và QR đã lưu cục bộ.

## Kiểm tra

Bản sửa checkout ngày 24/12/2026 đã deploy: giữ retry key theo tài khoản khi điều hướng, ràng buộc checkout với phiên khách và thống nhất tối đa 99 sản phẩm cho mỗi size/màu. Kết quả 90/90 kiểm thử và những phần vận hành chưa hoàn tất được ghi tại [báo cáo checkout](test-results/checkout-fixes-2026-12-24/REPORT.md).

```powershell
npm run check
npm test
```

Đã kiểm tra cú pháp toàn bộ module. `npm test` gồm kiểm thử giỏ/bộ lọc và API: từ chối chưa đăng nhập, thiết lập admin một lần, đăng nhập/đăng xuất, upload ảnh, xác thực dữ liệu, thêm/sửa/ẩn sản phẩm, chống ghi đè phiên bản cũ và dữ liệu còn sau khi khởi động lại. Kiểm thử dùng DB tạm riêng, không thay đổi dữ liệu cửa hàng thật. Bộ kiểm thử đơn hàng xác nhận tính tiền phía máy chủ, tránh tạo trùng, rollback khi thiếu hàng, xử lý hai người mua đồng thời, phân quyền lịch sử đơn, lưu sau restart và hoàn kho đúng một lần. Đã thử trực tiếp giao diện đăng nhập, thêm sản phẩm, sửa giá/tồn kho và tải lại trang trên bản thử riêng.

Kiểm tra thủ công gợi ý:

1. Tìm `ao thun`, chọn size/màu/khoảng giá; thử từ khóa không tồn tại rồi xóa lọc.
2. Mở sản phẩm, thử thêm khi chưa chọn size; chọn màu/size rồi thêm; tăng/giảm, tải lại trang và kiểm tra giỏ.
3. Thử mã sai rồi `HELLO10`; kiểm tra phí vận chuyển khi vượt mốc 499.000đ.
4. Thử số điện thoại không hợp lệ; hoàn tất đơn COD bằng dữ liệu giả, kiểm tra mã đơn và lịch sử sau reload.
5. Đặt COD, mở admin → Đơn hàng, kiểm tra địa chỉ/chi tiết và cập nhật trạng thái; thử hủy đơn chưa giao và xác nhận tồn kho được hoàn lại.
6. Kiểm tra bố cục ở 390px, 768px, 1440px; dùng Tab/Escape để kiểm tra modal.

Không dùng hosting tĩnh cho bản có quản trị này. Cần chạy Node.js 24+ và giữ ổ đĩa lưu SQLite/uploads. Không cần bước build. Xem [Hướng dẫn vận hành](OPERATIONS.md) để cấu hình email, ngân hàng, khôi phục tài khoản, sao lưu và chuẩn bị deploy sau này.
