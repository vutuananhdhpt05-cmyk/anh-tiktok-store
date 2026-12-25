import { colors, stockFor, productImage, productSizes } from '../src/data.js';
import { fail } from './validation.mjs';

const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const money = value => new Intl.NumberFormat('vi-VN').format(value) + 'đ';
const includes = (text, phrase) => (` ${text.replace(/[^a-z0-9 ]/g, ' ')} `).includes(` ${phrase} `);
const topics = ['Tìm áo dưới 300k', 'Tư vấn size', 'Phí giao hàng', 'Đơn hàng của tôi'];
const types = [['ao thun', 'thun'], ['ao phong', 'thun'], ['t shirt', 'thun'], ['polo', 'polo'], ['hoodie', 'hoodie'], ['ao khoac', 'khoac'], ['ao phao', 'phao'], ['quan short', 'short'], ['quan dui', 'short'], ['jogger', 'jogger'], ['cargo', 'cargo'], ['jeans', 'jeans'], ['chan vay', 'vay'], ['tui', 'tui'], ['mu', 'mu'], ['tat', 'tat']];
function contextFrom(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const result = {};
  for (const [key, choices] of Object.entries({ category: ['ao', 'quan', 'phukien'], audience: ['men', 'women', 'unisex'], color: Object.keys(colors), size: productSizes, term: types.map(([, term]) => term) })) {
    if (choices.includes(source[key])) result[key] = source[key];
  }
  if (Number.isInteger(source.maxPrice) && source.maxPrice > 0 && source.maxPrice <= 100000000) result.maxPrice = source.maxPrice;
  if (source.sport === true) result.sport = true;
  if (source.shopping === true) result.shopping = true;
  if (typeof source.productId === 'string' && /^[a-z0-9-]{1,100}$/.test(source.productId)) result.productId = source.productId;
  return result;
}

// A bounded store assistant: public catalog only, no account, payment or order access.
export function answerChat(body, catalog, { bankTransfer = null } = {}) {
  if (typeof body.message !== 'string' || !body.message.trim() || body.message.length > 600) fail('Tin nhắn cần có từ 1 đến 600 ký tự.');
  const q = normalize(body.message), context = contextFrom(body.context);
  const products = catalog.filter(p => p.active !== false);
  const answer = (text, extra = {}) => ({ text, products: [], actions: [], suggestions: topics, context, ...extra });
  if (/\b(mat khau|password|otp|so the|cvv)\b/.test(q)) return answer('Bạn không cần gửi mật khẩu, mã OTP hay thông tin thẻ vào chat. Để đăng nhập hoặc khôi phục mật khẩu, hãy mở trang Tài khoản.', { actions: [{ type: 'account', label: 'Mở tài khoản' }] });
  if (/\b(don hang|van don|ma don|huy don|don cua|don toi|don dang)\b/.test(q)) return answer('Mở “Đơn hàng của tôi” để xem trạng thái và mã vận đơn của bạn. Đơn đã đăng nhập gắn với tài khoản; đơn mua không đăng nhập chỉ hiển thị trên trình duyệt đã đặt. Bot không tự hủy hay thay đổi đơn.', { actions: [{ type: 'orders', label: 'Đơn hàng của tôi' }] });
  if (/\b(doi tra|tra hang|hoan tien|doi size|doi hang|hang loi)\b/.test(q)) return answer('Bạn có thể gửi yêu cầu trả toàn bộ đơn đã giao trong “Đơn hàng của tôi”; cửa hàng sẽ xem xét yêu cầu. Chính sách đổi size 30 ngày hiện trên web là nội dung minh họa, cần cửa hàng xác nhận trước khi áp dụng. Bot không tự duyệt trả hàng hoặc hoàn tiền.', { actions: [{ type: 'orders', label: 'Gửi yêu cầu trả hàng' }, { type: 'returns', label: 'Xem chính sách' }] });
  if (/\b(giao hang|van chuyen|ship|freeship|bao lau|khi nao nhan)\b/.test(q)) return answer('Phí giao hàng hiện được tính là 30.000đ/đơn. Miễn phí khi tiền hàng trước giảm giá từ 499.000đ. Thời gian nhận hàng cần cửa hàng xác nhận; bot chưa có lịch giao dự kiến.', { actions: [{ type: 'shipping', label: 'Giao hàng & thanh toán' }] });
  if (/\b(thanh toan|chuyen khoan|cod|ngan hang|tra gop)\b/.test(q)) return answer(`Bạn có thể thanh toán khi nhận hàng (COD). ${bankTransfer ? 'Chuyển khoản ngân hàng cũng đã bật: thông tin nhận tiền xuất hiện sau khi đặt đơn; cửa hàng xác nhận giao dịch thủ công.' : 'Chuyển khoản ngân hàng chưa được cấu hình.'} Web chưa hỗ trợ trả góp hoặc thanh toán thẻ tự động.`);
  if (/\b(giam gia|khuyen mai|ma giam|voucher|coupon|hello10)\b/.test(q)) return answer('Nhập HELLO10 trong giỏ hàng để giảm 10% tiền hàng. Mã không giảm phí giao hàng; đơn từ 499.000đ tiền hàng trước giảm giá được miễn phí vận chuyển.', { actions: [{ type: 'cart', label: 'Mở giỏ hàng' }] });
  if (/\b(nhan vien|nguoi that|lien he|hotline|zalo|facebook|tu van vien)\b/.test(q)) return answer('Mình là trợ lý tự động của cửa hàng. Kênh liên hệ chính thức đang chờ chủ shop cấu hình, nên hiện chưa thể chuyển cuộc trò chuyện cho nhân viên. Bạn vẫn có thể xem sản phẩm hoặc theo dõi đơn trên web.');
  if (/\b(dat hang|mua the nao|cach mua|mua hang the nao)\b/.test(q)) return answer('Mở sản phẩm → chọn màu, size và số lượng → thêm vào giỏ → nhập thông tin giao hàng → xác nhận đặt hàng. Bạn có thể mua không đăng nhập hoặc tạo tài khoản để theo dõi đơn ở nhiều thiết bị.', { actions: [{ type: 'cart', label: 'Mở giỏ hàng' }, { type: 'account', label: 'Tài khoản khách hàng' }] });
  if (/^(xin chao|chao|hello|hi|alo|cam on|thanks|ok)[! .]*$/.test(q)) return answer('Mình có thể tìm sản phẩm theo loại, màu, size và ngân sách. Thử nhắn “áo thun nam dưới 300k”, rồi “màu đen size M” nhé.');
  if (/\b(tim lai|bat dau lai|xoa bo loc|goi y moi)\b/.test(q)) return { ...answer('Mình đã bỏ các tiêu chí trước đó. Bạn đang tìm áo, quần hay phụ kiện?'), context: {} };

  if (context.productId && /\b(con size|con mau|con hang)\b/.test(q)) {
    const selected = products.find(p => p.id === context.productId);
    if (!selected) return { ...answer('Mẫu bạn đang hỏi hiện đã ngừng bán. Bạn có thể tìm mẫu khác.'), context: {} };
    const product = publicProduct(selected, {});
    return answer(product.variants.length ? `Các màu / size hiện còn của ${selected.name} ở bên dưới. Mở sản phẩm để kiểm tra đầy đủ trước khi đặt.` : `Hiện ${selected.name} đã hết hàng.`, { products: [product], suggestions: ['Tư vấn size', 'Bắt đầu lại'] });
  }

  const height = q.match(/\b(1\d{2})\s*cm\b/) || q.match(/\b1m(\d{1,2})\b/);
  const weight = q.match(/\b(\d{2,3})\s*(?:kg|ky|can)\b/);
  const sizeAdvice = /\b(tu van size|chon size|size gi|size nao|bang size|mac size|kich thuoc)\b/.test(q) || height || weight;
  if (sizeAdvice) {
    if (!height || !weight) return answer('Bạn cho mình chiều cao và cân nặng, ví dụ “170cm 65kg”. Bảng size unisex chỉ mang tính tham khảo; size phù hợp còn tùy số đo và phom từng sản phẩm.', { suggestions: ['170cm 65kg', 'Tìm áo', 'Tìm quần'] });
    const cm = height[0].includes('1m') ? 100 + Number(height[1].padEnd(2, '0')) : Number(height[1]);
    const kg = Number(weight[1]);
    const guide = [['S',155,165,45,54],['M',163,172,55,64],['L',170,178,65,74],['XL',175,185,75,85]];
    const match = guide.find(([,minH,maxH,minW,maxW]) => cm >= minH && cm <= maxH && kg >= minW && kg <= maxW);
    if (!match) return answer(`Với ${cm}cm / ${kg}kg, chiều cao và cân nặng chưa cùng khớp một size trong bảng tham khảo của shop. Mình chưa thể chốt size; bạn nên kiểm tra số đo/phom trong chi tiết sản phẩm.`, { suggestions: ['Tìm áo', 'Tìm quần', 'Bắt đầu lại'] });
    context.size = match[0];
    return answer(`Với ${cm}cm / ${kg}kg, bạn có thể tham khảo size ${match[0]} theo bảng unisex của shop. Đây không phải cam kết vừa; hãy đối chiếu phom và số đo sản phẩm trước khi đặt. Mình đã nhớ size ${match[0]} để lọc sản phẩm tiếp theo.`, { suggestions: ['Tìm áo', 'Tìm quần', 'Bắt đầu lại'] });
  }

  const explicit = products.find(p => q === normalize(p.name) || q === p.id);
  if (explicit) context.productId = explicit.id;
  if (/\b(chat lieu|mo ta|vai gi|form|phom)\b/.test(q) || explicit) {
    const selected = products.find(p => p.id === context.productId);
    if (selected) return answer(`${selected.name}: ${selected.description}`, { products: [publicProduct(selected, context)], suggestions: ['Còn size nào?', 'Còn màu nào?', 'Bắt đầu lại'] });
    return answer('Bạn chọn “Hỏi về mẫu này” trên một sản phẩm mình gợi ý để xem chất liệu và phom đúng theo mô tả của mẫu đó.', { suggestions: ['Tìm áo', 'Tìm quần'] });
  }

  const nextCategory = /\b(phu kien|tui|mu|tat)\b/.test(q) ? 'phukien' : /\b(quan|chan vay)\b/.test(q) ? 'quan' : /\b(ao|hoodie|polo)\b/.test(q) ? 'ao' : null;
  if (nextCategory) { context.category = nextCategory; delete context.term; delete context.productId; }
  const type = types.find(([phrase]) => includes(q, phrase));
  if (type) context.term = type[1];
  if (includes(q, 'nam')) context.audience = 'men';
  if (includes(q, 'nu')) context.audience = 'women';
  if (includes(q, 'unisex')) context.audience = 'unisex';
  if (includes(q, 'the thao')) context.sport = true;
  const color = Object.entries(colors).find(([key, value]) => {
    // Accent folding must not turn "tìm" into purple or "đồ" into red.
    if (key === 'purple') return includes(q, 'mau tim') || includes(q, key) || /(^|[^\p{L}])tím(?=$|[^\p{L}])/iu.test(body.message);
    if (key === 'red') return includes(q, 'mau do') || includes(q, key) || /(^|[^\p{L}])đỏ(?=$|[^\p{L}])/iu.test(body.message);
    return includes(q, normalize(value.name)) || includes(q, key) || (key === 'green' && includes(q, 'xanh olive')) || (key === 'mocha' && includes(q, 'nau'));
  });
  if (color) context.color = color[0];
  if (includes(q, 'xanh') && !color) return answer('Bạn muốn xanh navy, olive, indigo, xanh dương hay xanh nhạt? Shop phân màu theo từng mẫu.', { suggestions: ['Màu navy', 'Màu xanh olive', 'Màu xanh nhạt'] });
  const size = q.match(new RegExp('\\bsize\\s+(' + productSizes.join('|') + ')\\b', 'i'));
  if (size) context.size = size[1] === 'freesize' ? 'Freesize' : size[1].toUpperCase();
  const budget = q.match(/\b(?:duoi|toi da|khong qua|ngan sach|tam)\s+([\d.,]+)\s*(trieu|tr|nghin|ngan|k|vnd|d|dong)?\b/);
  if (budget) {
    const unit = budget[2] || '';
    const number = /^(trieu|tr|nghin|ngan|k)$/.test(unit) ? Number(budget[1].replace(',', '.')) : Number(budget[1].replace(/[.,]/g, ''));
    const amount = Math.round(number * (/^(trieu|tr)$/.test(unit) ? 1000000 : /^(nghin|ngan|k)$/.test(unit) ? 1000 : 1));
    if (!Number.isFinite(amount) || amount < 1000 || amount > 100000000) return answer('Bạn ghi rõ ngân sách giúp mình, ví dụ “dưới 300k” hoặc “dưới 1 triệu”.');
    context.maxPrice = amount;
  }
  if (/\b(bo gioi han gia|khong gioi han gia)\b/.test(q)) delete context.maxPrice;
  const recognized = nextCategory || type || color || size || budget || /\b(nam|nu|unisex|the thao|goi y|san pham|con size|con mau|con hang|bo gioi han gia|khong gioi han gia)\b/.test(q);
  if (!recognized) return answer('Mình chưa hiểu rõ câu này. Mình hỗ trợ tìm quần áo, tư vấn size, phí giao hàng, thanh toán và hướng dẫn xem đơn. Bạn thử nói cụ thể, ví dụ “quần nam màu đen dưới 500k”.');
  context.shopping = true;
  const matched = products.filter(p => (!context.productId || p.id === context.productId) && (!context.category || p.category === context.category) && (!context.term || includes(normalize(p.name), context.term)) && (!context.audience || p.audience === context.audience || p.audience === 'unisex') && (!context.sport || p.sport) && (!context.maxPrice || p.price <= context.maxPrice) && p.colors.some(c => (!context.color || c === context.color) && p.sizes.some(s => (!context.size || s === context.size) && stockFor(p, s, c) > 0))).sort((a,b) => a.price - b.price);
  const criteria = [context.category && {ao:'áo',quan:'quần',phukien:'phụ kiện'}[context.category], context.audience && {men:'nam',women:'nữ',unisex:'unisex'}[context.audience], context.color && `màu ${colors[context.color].name}`, context.size && `size ${context.size}`, context.maxPrice && `tối đa ${money(context.maxPrice)}`, context.sport && 'thể thao'].filter(Boolean).join(', ');
  if (!matched.length) return answer(`Hiện chưa có sản phẩm còn hàng khớp ${criteria || 'yêu cầu này'}. Bạn có thể đổi màu, size hoặc bắt đầu tìm lại.`, { suggestions: ['Bỏ giới hạn giá', 'Bắt đầu lại'] });
  return answer(`Mình tìm được ${matched.length} mẫu còn hàng${criteria ? `: ${criteria}` : ''}. ${matched.length > 3 ? 'Đây là 3 mẫu giá thấp nhất. ' : ''}Giá chưa gồm phí giao hàng; tồn kho được kiểm tra lại khi đặt.`, { products: matched.slice(0,3).map(p => publicProduct(p, context)), suggestions: ['Màu đen', 'Size M', 'Phí giao hàng', 'Bắt đầu lại'] });
}

function publicProduct(p, context) {
  const variants = p.colors.flatMap(color => p.sizes.filter(size => stockFor(p, size, color) > 0 && (!context.color || color === context.color) && (!context.size || size === context.size)).map(size => `${colors[color].name} / ${size}`));
  const color = p.colors.includes(context.color) ? context.color : p.colors[0];
  return { id: p.id, name: p.name, price: p.price, image: productImage(p, color), variants: variants.slice(0, 12), selection: { color: context.color || '', size: context.size || '' } };
}
