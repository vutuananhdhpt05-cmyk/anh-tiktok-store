import { colors, categories, productSizes } from '../src/data.js';

export function fail(message, status = 400) { const error = new Error(message); error.status = status; throw error; }
function text(value, label, min, max) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) fail(`${label} phải có từ ${min} đến ${max} ký tự.`);
  return value.trim();
}
function integer(value, label, min = 0, max = 1000000000) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`${label} phải là số nguyên từ ${min} đến ${max}.`);
  return value;
}
function option(value, allowed, label) { if (!allowed.includes(value)) fail(`${label} không hợp lệ.`); return value; }
function choices(value, allowed, label) {
  if (!Array.isArray(value) || !value.length || value.length > allowed.length || value.some(v => !allowed.includes(v)) || new Set(value).size !== value.length) fail(`Vui lòng chọn ${label} hợp lệ.`);
  return value;
}
export function imagePath(value, optional = false) {
  if (optional && !value) return '';
  const clean = text(value, 'Đường dẫn ảnh', 1, 1500);
  if (/[<>"'\\\s]/.test(clean)) fail('Đường dẫn ảnh chứa ký tự không hợp lệ.');
  if (/^\/?(?:assets|uploads)\/[a-zA-Z0-9_./-]+\.(?:jpg|jpeg|png|webp|svg)$/i.test(clean) && !clean.includes('..')) return clean.replace(/^\//, '');
  try {
    const url = new URL(clean);
    if (url.protocol !== 'https:' || url.username || url.password) fail('Ảnh bên ngoài phải dùng URL HTTPS.');
    return url.href;
  } catch { fail('Nhập đường dẫn ảnh trong assets/uploads hoặc URL HTTPS hợp lệ.'); }
}
export function validateCredentials(body, setup = false, nameLabel = 'Tên quản trị') {
  const email = text(body.email, 'Email', 3, 180).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Email không hợp lệ.');
  if (typeof body.password !== 'string' || body.password.length < (setup ? 10 : 1) || body.password.length > 128) fail(setup ? 'Mật khẩu cần từ 10 đến 128 ký tự.' : 'Email hoặc mật khẩu không đúng.', setup ? 400 : 401);
  return { email, password: body.password, ...(setup ? { name: text(body.name, nameLabel, 2, 80) } : {}) };
}
export function validateProduct(body, previous, id) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Dữ liệu sản phẩm không hợp lệ.');
  const selectedSizes = choices(body.sizes, productSizes, 'ít nhất một size');
  const selectedColors = choices(body.colors, Object.keys(colors), 'ít nhất một màu');
  const price = integer(body.price, 'Giá bán', 1000);
  const originalPrice = integer(body.originalPrice, 'Giá niêm yết');
  if (originalPrice && originalPrice < price) fail('Giá niêm yết phải bằng hoặc lớn hơn giá bán.');
  const stock = {};
  for (const color of selectedColors) {
    stock[color] = {};
    for (const size of selectedSizes) stock[color][size] = integer(body.stock?.[color]?.[size], `Tồn kho ${colors[color].name} / ${size}`, 0, 100000);
  }
  for (const key of ['active', 'isNew', 'bestSeller', 'sport']) if (typeof body[key] !== 'boolean') fail(`Trạng thái ${key} không hợp lệ.`);
  const image = imagePath(body.image);
  const hoverImage = imagePath(body.hoverImage, true) || image;
  // Keep existing per-color illustrations only while their base pictures are unchanged.
  const keepVariants = previous && image === previous.image && hoverImage === previous.hoverImage;
  const imageVariants = Object.fromEntries(selectedColors.map(c => [c, keepVariants && previous.imageVariants?.[c] ? previous.imageVariants[c] : { front: image, back: hoverImage }]));
  return {
    id, name: text(body.name, 'Tên sản phẩm', 2, 160), description: text(body.description, 'Mô tả', 10, 4000),
    category: option(body.category, Object.keys(categories), 'Danh mục'), audience: option(body.audience, ['men', 'women', 'unisex'], 'Đối tượng'),
    price, originalPrice, sizes: selectedSizes, colors: selectedColors, stock, image, hoverImage, imageVariants,
    active: body.active, isNew: body.isNew, bestSeller: body.bestSeller, sport: body.sport,
    photo: true, type: previous?.type || 'tee', badge: body.isNew ? 'NEW' : '',
    createdAt: previous?.createdAt || Date.now(), rating: previous?.rating || '0', reviews: previous?.reviews || 0,
    ...(previous?.source ? { source: previous.source } : {}),
  };
}
