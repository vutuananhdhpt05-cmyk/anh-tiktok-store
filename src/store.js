import { products, findProduct, stockFor, categories } from './data.js';
import { MAX_ITEM_QUANTITY } from './order-limits.js';
export { MAX_ITEM_QUANTITY } from './order-limits.js';
export const CART_KEY = 'anh-store:cart:v1';
export const ORDERS_KEY = 'anh-store:orders:v1';
export const COUPON_KEY = 'anh-store:coupon:v1';
export const money = value => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);
export const normalizeText = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
export const variantKey = item => `${item.id}|${item.size}|${item.color}`;
export function normalizeCart(value) {
  if (!Array.isArray(value)) return [];
  const merged = new Map();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const p = findProduct(item.id);
    const stock = stockFor(p, item.size, item.color);
    if (!stock || !Number.isInteger(item.quantity) || item.quantity < 1) continue;
    const key = variantKey(item);
    const quantity = Math.min(stock, MAX_ITEM_QUANTITY, (merged.get(key)?.quantity || 0) + item.quantity);
    merged.set(key, { id: p.id, size: item.size, color: item.color, quantity });
  }
  return [...merged.values()];
}
export function totals(cart, coupon = '') {
  const items = normalizeCart(cart);
  const subtotal = items.reduce((sum, item) => sum + findProduct(item.id).price * item.quantity, 0);
  const discount = coupon.toUpperCase() === 'HELLO10' ? Math.round(subtotal * .1) : 0;
  const shipping = subtotal === 0 || subtotal >= 499000 ? 0 : 30000;
  return { subtotal, discount, shipping, total: subtotal - discount + shipping, count: items.reduce((sum, item) => sum + item.quantity, 0) };
}
export function filterProducts({ query = '', category = 'all', audience = 'all', sport = false, sizes = [], selectedColors = [], price = 'all', sort = 'newest' } = {}) {
  const term = normalizeText(query);
  return products.filter(p => {
    const matchCategory = category === 'all' || (category === 'new' ? p.isNew : category === 'sale' ? p.originalPrice > p.price : category === 'bestseller' ? p.bestSeller : p.category === category);
    const matchQuery = !term || normalizeText(`${p.name} ${categories[p.category]}`).includes(term);
    const matchVariant = p.sizes.some(s => (!sizes.length || sizes.includes(s)) && p.colors.some(c => (!selectedColors.length || selectedColors.includes(c)) && stockFor(p, s, c) > 0));
    const matchPrice = price === 'all' || (price === 'under200' && p.price < 200000) || (price === '200to400' && p.price >= 200000 && p.price <= 400000) || (price === 'over400' && p.price > 400000);
    return p.active !== false && matchCategory && matchQuery && matchVariant && matchPrice && (audience === 'all' || p.audience === audience || p.audience === 'unisex') && (!sport || p.sport);
  }).sort((a, b) => sort === 'price-asc' ? a.price - b.price : sort === 'price-desc' ? b.price - a.price : b.createdAt - a.createdAt);
}
export function readStorage(key, fallback) {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}
export function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
