# Vận hành cửa hàng

## Chạy trên máy

Cần Node.js 24 trở lên. Chạy `npm ci` lần đầu, rồi `npm run dev`.
Trang khách: `http://localhost:5173`; tài khoản: `/account`; quản trị: `/admin`.
Website chưa được deploy. `HOST=127.0.0.1` chỉ cho truy cập trên máy cục bộ.

## Chat tư vấn trên cửa hàng

Nút **CHAT TƯ VẤN** ở góc dưới trang chủ mở trợ lý tự động. Khách có thể nhập “áo thun nam dưới 300k”, rồi “màu đen size M”; bot nhớ tiêu chí trong cuộc trò chuyện và chỉ gợi ý biến thể còn hàng trong danh mục hiện tại. **Cuộc trò chuyện mới** xóa nội dung và tiêu chí trong khung chat. Khi mở sản phẩm từ gợi ý, màu/size được chọn nếu vẫn còn hàng.

Bot hỗ trợ bảng size unisex tham khảo, chất liệu theo mô tả sản phẩm, phí giao hàng, mã HELLO10, phương thức thanh toán đã cấu hình, và nút dẫn đến lịch sử đơn/giỏ hàng/tài khoản. Bot không đọc dữ liệu đơn riêng tư, không tạo/hủy đơn, không tự duyệt hoàn tiền và không giả nhận có nhân viên đang trực. Chính sách đổi trả đang là nội dung minh họa nên bot yêu cầu cửa hàng xác nhận.

Đây là bot theo quy tắc, không phải mô hình AI tổng quát; chạy ngay trên máy, không cần API key hay phí dịch vụ AI. Nội dung chat không được lưu vào SQLite/localStorage và không gửi sang dịch vụ AI bên ngoài; tải lại trang sẽ mất cuộc trò chuyện. Máy chủ nhận từng câu để xử lý, chỉ đọc danh mục công khai. API `/api/chat` giới hạn 600 ký tự/câu và 120 yêu cầu/15 phút cho mỗi địa chỉ IP trực tiếp. Nếu chạy sau reverse proxy, nhiều khách có thể dùng chung giới hạn này; cần cấu hình giới hạn phù hợp khi triển khai. Tư vấn nằm trong `backend/chat.mjs`, giao diện trong `src/chat.js` và `src/chat.css`.

## Xử lý đơn hàng

Admin → **Đơn hàng** tự kiểm tra đơn mới và yêu cầu trả hàng mỗi 20 giây khi tab đang hiển thị. Số cạnh menu là tổng đơn chờ xác nhận và yêu cầu trả hàng chờ duyệt. Danh sách tự cập nhật khi có đơn mới nếu không mở cửa sổ chi tiết; vẫn có nút Tải lại.

Mở **Xem đơn** để xử lý:

1. Xác nhận đơn.
2. Nhập đơn vị vận chuyển, mã vận đơn, link tra cứu HTTPS (không bắt buộc), phí giao thực tế.
3. Chuyển sang Đang giao, sau đó Đã giao.
4. Ghi nhận số tiền đã thực nhận và mã giao dịch/ghi chú. Đã giao không có nghĩa đã thu COD.

Phí giao thực tế là chi phí của cửa hàng dùng trong báo cáo, không làm thay đổi số tiền khách đã chấp nhận. Tích hợp API hãng vận chuyển chưa được bật; vận đơn được nhập thủ công.

## Thanh toán và trả hàng

COD hoạt động mặc định. Sao chép `.env.example` thành `.env` và điền đủ `BANK_NAME`, `BANK_ACCOUNT`, `BANK_HOLDER` để bật lựa chọn chuyển khoản. Khởi động lại máy chủ sau khi sửa cấu hình. Thông tin ngân hàng của từng đơn được lưu cùng đơn đó.

Khách chỉ được hiển thị hướng dẫn chuyển khoản. Cửa hàng kiểm tra sao kê/đối soát rồi bấm **Ghi nhận đã thu**. Website không tự nhận thông báo ngân hàng, không tạo QR thanh toán và chưa kết nối VNPay/MoMo hoặc cổng thanh toán khác.

Khách mở **Đơn hàng của tôi**, chọn **Yêu cầu trả toàn bộ đơn** đối với đơn đã giao. Admin duyệt hoặc từ chối và ghi hướng dẫn. Sau khi thực nhận đủ hàng, chọn có hoàn kho hay không (không hoàn kho nếu hàng hỏng). Hệ thống chỉ hoàn kho một lần.

Sau khi hủy đơn hoặc nhận hàng trả, admin có thể **ghi nhận** số tiền đã hoàn thực tế; tổng hoàn không vượt số đã thu. Nút này không chuyển tiền. Chưa có trả một phần đơn hoặc tự tạo đơn đổi hàng; khách có thể đặt lại sau khi xử lý trả hàng.

## Hồ sơ, địa chỉ và tài khoản

Khách có thể sửa họ tên/số điện thoại, thêm/sửa/xóa tối đa 10 địa chỉ, chọn một địa chỉ mặc định. Checkout tự điền địa chỉ mặc định khi đã đăng nhập và cho phép chọn địa chỉ khác. Email đăng nhập hiện không đổi trong hồ sơ.

Mục **Đặt lại đơn này** thêm các sản phẩm còn bán vào giỏ theo giá và tồn kho hiện tại. Hàng ngừng bán/hết hàng sẽ không được thêm.

## Email

Điền `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` trong `.env`. Với cổng 587 dùng `SMTP_SECURE=false` và STARTTLS; cổng 465 dùng `SMTP_SECURE=true`. Bắt buộc TLS, không tắt xác minh chứng chỉ. Tham khảo [Nodemailer SMTP](https://nodemailer.com/smtp).

Email được xếp hàng trong SQLite và thử gửi mỗi 15 giây. Lỗi được thử lại tối đa 5 lần với khoảng chờ tăng dần. Trạng thái tổng hợp nằm ở Admin → Báo cáo → Trạng thái kết nối. Nội dung email gửi thành công được xóa khỏi hàng đợi; bản ghi hàng đợi cũ hơn 7 ngày được dọn. Không cam kết gửi đúng một lần trong trường hợp máy chủ SMTP đã nhận nhưng phản hồi bị mất.

- Xác nhận đơn và cập nhật đơn: gửi tới email khách nhập tại checkout (nếu có).
- Đơn mới: gửi tới email tài khoản quản trị.
- Xác minh email: khách bấm Gửi email xác minh trong hồ sơ; liên kết hiệu lực 24 giờ.
- Quên mật khẩu: khách hoặc quản trị yêu cầu tại trang đăng nhập; liên kết hiệu lực 30 phút, chỉ dùng một lần. Yêu cầu mới vô hiệu hóa liên kết cũ. Đổi mật khẩu vô hiệu hóa các phiên đăng nhập cũ của tài khoản đó.

Nếu chưa cấu hình SMTP, chức năng xin email báo chưa sẵn sàng; website không giả vờ đã gửi. Kiểm thử dùng hộp thư giả lập, không gửi email thật. Cấu hình `APP_ORIGIN` đúng địa chỉ website để các liên kết email dẫn về đúng nơi.

## Báo cáo

Admin → **Báo cáo**: chọn khoảng ngày theo múi giờ Việt Nam, xem số đơn, giá trị đơn chưa hủy, số đã thu, đã hoàn, thu ròng, phí giao thực tế, sản phẩm bán chạy và cảnh báo tồn kho ≤ 5 theo size/màu. Có xuất CSV.

Báo cáo lọc theo **ngày tạo đơn**; tiền thu/hoàn là tổng ghi nhận đến hiện tại của các đơn thuộc kỳ, không phải báo cáo dòng tiền theo ngày giao dịch. Thu ròng = đã thu − đã hoàn, chưa trừ vốn hàng/chi phí và không phải lợi nhuận. Bán chạy loại đơn hủy và đơn đã nhận trả toàn bộ, giá trị sản phẩm trước giảm giá và phí giao. CSV bảo vệ ô có tiền tố công thức.

## Sao lưu và khôi phục

Chạy `npm run backup`. Lệnh tạo thư mục thời gian mới trong `backups/`, sao lưu nhất quán SQLite bằng [SQLite backup API của Node.js](https://nodejs.org/api/sqlite.html#sqlitebackupsource-db-path-options) và sao chép ảnh `uploads/`. Có thể dùng khi máy chủ đang chạy. Không tự xóa bản sao cũ; chủ shop tự quản lý dung lượng và cất bản sao ở nơi riêng có kiểm soát truy cập.

Để khôi phục: dừng máy chủ, giữ nguyên một bản sao của thư mục `data` hiện tại, thay dữ liệu bằng toàn bộ `store.sqlite` và `uploads` của bản sao đã chọn, rồi khởi động lại. Không trộn file SQLite cũ với các file WAL/SHM của lần chạy khác. Sao lưu chứa thông tin khách/đơn và có thể chứa email khôi phục đang chờ gửi; không chia sẻ công khai.

## Triển khai Vercel

Bản chạy thử Vercel dùng Turso và Blob, có phiên đăng nhập dùng chung giữa các instance. Xem trạng thái và quy trình trong [VERCEL.md](VERCEL.md). Email và chuyển khoản bị tắt khi `STORE_DEMO_MODE=true`; dữ liệu thử vẫn được ghi vào cơ sở dữ liệu cloud. Lệnh sao lưu SQLite phía trên chỉ áp dụng bản local.

## Chạy trên máy chủ Node có ổ đĩa bền vững

Phần dưới áp dụng phương án tự vận hành Node/SQLite, không phải Vercel:

- Chọn máy chủ Node.js với ổ đĩa bền vững cho `data` và `backups`; không dùng hosting tĩnh hoặc ổ đĩa tạm.
- Cài dependency production bằng `npm ci --omit=dev`.
- Cấu hình `NODE_ENV=production`, `APP_ORIGIN=https://ten-mien-cua-ban` (không dấu `/` cuối), `COOKIE_SECURE=true` và HTTPS ở reverse proxy. Host không khớp bị từ chối. Chỉ cấu hình `HOST` ra ngoài khi có reverse proxy/firewall phù hợp.
- Trong production, API tạo admin lần đầu trên web bị khóa. Thiết lập admin qua `npm run setup-admin` trên máy chủ với `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` trong môi trường riêng. Lệnh từ chối thay thế admin đã có. Xóa biến mật khẩu thiết lập ngay sau khi dùng.
- `.env` và các bản sao lưu không đưa vào Git. Không gửi khóa bí mật qua chat.
- Endpoint `/health` phục vụ kiểm tra trạng thái. Phiên đăng nhập hiện nằm trong bộ nhớ, hết hạn khi khởi động lại; cấu hình này chạy một tiến trình Node, chưa dùng nhiều replica.
- Trước mở bán, thay chính sách/ảnh/thông tin liên hệ mẫu bằng nội dung thật; kết nối SMTP, kiểm tra vận chuyển và quy trình thu/hoàn tiền. Cổng thanh toán tự động và API hãng vận chuyển cần chọn nhà cung cấp và thông tin tích hợp riêng.

## Kiểm tra

`npm run check` kiểm tra cú pháp toàn bộ module. `npm test` dùng SQLite tạm và email giả lập; có kiểm thử API và DOM với jsdom. Kiểm thử DOM xác minh hành vi form, không thay thế kiểm tra hình thức trên trình duyệt/màn hình điện thoại.
