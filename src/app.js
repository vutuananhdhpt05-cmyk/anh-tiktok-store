import { renderCustomerOrders } from './customer-orders.js';
import { initChat } from './chat.js';
import { enhanceCheckout, bankInstructions } from './checkout-extras.js';
import { products, colors, categories, productSizes, findProduct, stockFor, productImage, loadProducts } from './data.js';
import { cardHTML } from './cards.js';
import { initStorefront } from './storefront.js';
import { requireCustomer } from './cart-auth.js';
import { MAX_ITEM_QUANTITY, CART_KEY, COUPON_KEY, money, normalizeCart, totals, filterProducts, variantKey, readStorage, writeStorage } from './store.js';

let catalogLoadError = '';
let demoMode = false;
try {
  const response=await fetch('/api/store/config',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(response.ok)demoMode=(await response.json()).demoMode===true;
} catch {}
try { await loadProducts(); } catch { products.splice(0); catalogLoadError = 'Chưa tải được sản phẩm. Vui lòng kiểm tra kết nối máy chủ và thử lại.'; }

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
if(demoMode){const notice=document.createElement('div');notice.className='deployment-notice';notice.textContent='BẢN CHẠY THỬ · Đơn thử nghiệm, không thanh toán hoặc giao hàng thật. Vui lòng dùng thông tin giả lập.';document.body.prepend(notice);}
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const paths = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  bag: '<path d="M5 7h14l1 14H4L5 7Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  truck: '<path d="M2 5h12v12H2zM14 9h4l4 5v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  refresh: '<path d="M20 8a8 8 0 0 0-14-3L3 8m0-5v5h5M4 16a8 8 0 0 0 14 3l3-3m0 5v-5h-5"/>',
  shield: '<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4Z"/><path d="m8 12 3 3 5-6"/>',
  message: '<path d="M21 11a9 9 0 0 1-9 9H3l1.5-5A9 9 0 1 1 21 11Z"/><path d="M8 11h8M8 7h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  sliders: '<path d="M4 7h4m4 0h8M4 17h8m4 0h4"/><circle cx="10" cy="7" r="2"/><circle cx="14" cy="17" r="2"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  'chevron-up': '<path d="m6 15 6-6 6 6"/>', check: '<path d="m5 12 4 4L19 6"/>',
};
function icon(name) { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.bag}</svg>`; }
$$('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); });
let cart = normalizeCart(readStorage(CART_KEY, []));
let coupon = readStorage(COUPON_KEY, '') === 'HELLO10' ? 'HELLO10' : '';
const filters = { query: '', category: 'all', audience: 'all', sport: false, sizes: [], selectedColors: [], price: 'all', sort: 'newest' };
const landingFilters = new URLSearchParams(location.search);
if (['men', 'women'].includes(landingFilters.get('audience'))) filters.audience = landingFilters.get('audience');
filters.sport = landingFilters.get('sport') === 'true';
const storefront = initStorefront();
let selected = null;
let toastTimer;
let cartFeedbackTimer;
let triggerElement;

function hideToast() {
  clearTimeout(toastTimer);
  $('#toast').classList.remove('visible');
  $('#toast').inert = true;
}
function scheduleToastHide() {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6000);
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').classList.remove('cart-feedback');
  $('#toast').inert = false;
  $('#toast').classList.add('visible');
  scheduleToastHide();
}
$('#toast').addEventListener('mouseenter', () => clearTimeout(toastTimer));
$('#toast').addEventListener('mouseleave', () => { if (!$('#toast').contains(document.activeElement)) scheduleToastHide(); });
$('#toast').addEventListener('focusin', () => clearTimeout(toastTimer));
$('#toast').addEventListener('focusout', scheduleToastHide);
function showCartFeedback(product, item) {
  toast('');
  const notice = $('#toast');
  notice.classList.add('cart-feedback');
  notice.innerHTML = `<span class="cart-feedback-check">${icon('check')}</span><div class="cart-feedback-copy"><strong>Đã thêm vào giỏ hàng</strong><span>${escapeHTML(product.name)} · ${escapeHTML(colors[item.color].name)} / ${escapeHTML(item.size)} · ×${item.quantity}</span><button type="button" data-view-cart>Xem giỏ hàng (${totals(cart).count}) →</button></div><button type="button" class="cart-feedback-close" aria-label="Đóng thông báo">${icon('close')}</button>`;
  notice.querySelector('[data-view-cart]').addEventListener('click', () => { renderCart(); openDialog('#cart-dialog'); });
  notice.querySelector('.cart-feedback-close').addEventListener('click', () => { $('#cart-button').focus({ preventScroll: true }); hideToast(); });
  const button = $('#cart-button');
  clearTimeout(cartFeedbackTimer);
  button.classList.remove('cart-added');
  void button.offsetWidth;
  button.classList.add('cart-added');
  cartFeedbackTimer = setTimeout(() => button.classList.remove('cart-added'), 700);
}
function openDialog(id) {
  if (!$('dialog[open]')) triggerElement = $('#toast').contains(document.activeElement) ? $('#cart-button') : document.activeElement;
  hideToast();
  $$('dialog[open]').forEach(d => d.close());
  $(id).showModal();
}
function closeDialog(dialog) { dialog.close(); if (triggerElement?.isConnected) triggerElement.focus(); }
$$('dialog').forEach(dialog => {
  dialog.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) closeDialog(dialog);
    else if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog(dialog);
    }
  });
});
function persistCart() {
  cart = normalizeCart(cart);
  if (!writeStorage(CART_KEY, cart)) toast('Trình duyệt không cho phép lưu. Giỏ hàng chỉ được giữ trong phiên này.');
  updateBadge();
}
function updateBadge() {
  const count = totals(cart).count;
  $('#cart-count').textContent = count;
  $('#cart-button').setAttribute('aria-label', `Mở giỏ hàng, ${count} sản phẩm`);
  $('#drawer-count').textContent = `(${count})`;
}
function selectCategory(category, audience = 'all', sport = false) {
  Object.assign(filters, { category, audience, sport, query: '', sizes: [], selectedColors: [], price: 'all' });
  $('#search').value = ''; $('#price-filter').value = 'all';
  storefront.closeMenus(); storefront.setSearchOpen(false);
  renderProducts();
  $('#products').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
$$('[data-category]').forEach(button => button.addEventListener('click', () => selectCategory(button.dataset.category, button.dataset.audience || 'all', button.dataset.sport === 'true')));
$$('[data-tab]').forEach(button => button.addEventListener('click', () => { filters.category = button.dataset.tab; renderProducts(); }));
$('#search').addEventListener('input', e => {
  Object.assign(filters, { query: e.target.value, category: 'all', audience: 'all', sport: false, sizes: [], selectedColors: [], price: 'all' });
  $('#price-filter').value = 'all'; renderProducts();
});
$('#search').addEventListener('keydown', e => { if (e.key === 'Enter') { storefront.setSearchOpen(false); $('#products').scrollIntoView({ behavior: 'smooth' }); $('#filter-toggle').focus({ preventScroll: true }); } });
$$('[data-audience-filter]').forEach(b => b.addEventListener('click', () => { filters.audience = b.dataset.audienceFilter; renderProducts(); }));
$('#sport-filter').addEventListener('click', () => { filters.sport = !filters.sport; renderProducts(); });
document.addEventListener('keydown', e => {
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !$('dialog[open]')) { e.preventDefault(); storefront.setSearchOpen(true); }
});
$('#sort').addEventListener('change', e => { filters.sort = e.target.value; renderProducts(); });
$('#price-filter').addEventListener('change', e => { filters.price = e.target.value; renderProducts(); });
const filterDialog = $('#filter-dialog');
filterDialog.addEventListener('close', () => {
  $('#filter-toggle').setAttribute('aria-expanded', 'false');
  $('#filter-toggle').focus({ preventScroll: true });
});
$('#filter-toggle').addEventListener('click', () => {
  openDialog('#filter-dialog');
  $('#filter-toggle').setAttribute('aria-expanded', 'true');
});
$('#size-filters').innerHTML = [
  ['Size chữ', productSizes.filter(size => !/^\d+$/.test(size))],
  ['Size số', productSizes.filter(size => /^\d+$/.test(size))],
].map(([label, sizes]) => `<div class="size-filter-group" role="group" aria-label="${label}"><h3>${label}</h3><div class="choice-group">${sizes.map(size => `<button class="choice" data-size-filter="${size}" aria-pressed="false">${size}</button>`).join('')}</div></div>`).join('');
$('#color-filters').innerHTML = Object.entries(colors).map(([key, color]) => `<button class="filter-color" style="--color:${color.hex}" data-color-filter="${key}" aria-label="Lọc màu ${color.name}" aria-pressed="false"><span class="filter-color-dot" aria-hidden="true"></span><span>${color.name}</span></button>`).join('');
function toggleValue(array, value) { const index = array.indexOf(value); index < 0 ? array.push(value) : array.splice(index, 1); }
$$('[data-size-filter]').forEach(b => b.addEventListener('click', () => { toggleValue(filters.sizes, b.dataset.sizeFilter); renderProducts(); }));
$$('[data-color-filter]').forEach(b => b.addEventListener('click', () => { toggleValue(filters.selectedColors, b.dataset.colorFilter); renderProducts(); }));
function resetFilters() {
  Object.assign(filters, { query: '', category: 'all', audience: 'all', sport: false, sizes: [], selectedColors: [], price: 'all', sort: 'newest' });
  $('#search').value = ''; $('#price-filter').value = 'all'; $('#sort').value = 'newest'; renderProducts();
}
$('#reset-filters').addEventListener('click', resetFilters);

function renderProducts() {
  const found = filterProducts(filters);
  $('#result-count').textContent = `${found.length} sản phẩm`;
  $('#filter-apply').textContent = `Xem ${found.length} sản phẩm`;
  $$('[data-audience-filter]').forEach(b => { const active = b.dataset.audienceFilter === filters.audience; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); });
  $('#sport-filter').classList.toggle('active', filters.sport); $('#sport-filter').setAttribute('aria-pressed', String(filters.sport));
  $$('[data-tab]').forEach(b => { const active = b.dataset.tab === filters.category; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); });
  $$('[data-size-filter]').forEach(b => { const active = filters.sizes.includes(b.dataset.sizeFilter); b.classList.toggle('selected', active); b.setAttribute('aria-pressed', String(active)); });
  $$('[data-color-filter]').forEach(b => { const active = filters.selectedColors.includes(b.dataset.colorFilter); b.classList.toggle('selected', active); b.setAttribute('aria-pressed', String(active)); });
  const count = filters.sizes.length + filters.selectedColors.length + (filters.price !== 'all' ? 1 : 0);
  $('#filter-count').textContent = count ? `(${count})` : '';
  const chips = [];
  if (filters.query) chips.push(`<button class="active-chip" data-clear="query">Tìm: ${escapeHTML(filters.query)} ${icon('close')}</button>`);
  filters.sizes.forEach(s => chips.push(`<button class="active-chip" data-clear="size" data-value="${s}">Size ${s} ${icon('close')}</button>`));
  filters.selectedColors.forEach(c => chips.push(`<button class="active-chip" data-clear="color" data-value="${c}">${colors[c].name} ${icon('close')}</button>`));
  if (filters.price !== 'all') chips.push(`<button class="active-chip" data-clear="price">${$('#price-filter').selectedOptions[0].textContent} ${icon('close')}</button>`);
  $('#active-filters').innerHTML = chips.join('');
  $('#product-grid').innerHTML = found.length ? found.map(p => cardHTML(p)).join('') : `<div class="empty-state">${icon('search')}<h3>Chưa tìm thấy món đồ phù hợp</h3><p>Thử từ khóa khác hoặc bớt một vài bộ lọc nhé.</p><button class="button dark" id="empty-reset">Xóa tất cả bộ lọc</button></div>`;
  $('#empty-reset')?.addEventListener('click', resetFilters);
}
$('#active-filters').addEventListener('click', e => {
  const b = e.target.closest('[data-clear]'); if (!b) return;
  if (b.dataset.clear === 'query') { filters.query = ''; $('#search').value = ''; }
  if (b.dataset.clear === 'size') toggleValue(filters.sizes, b.dataset.value);
  if (b.dataset.clear === 'color') toggleValue(filters.selectedColors, b.dataset.value);
  if (b.dataset.clear === 'price') { filters.price = 'all'; $('#price-filter').value = 'all'; }
  renderProducts();
});
function refreshQuickStock(card) {
  const p = findProduct(card.dataset.product);
  card.querySelectorAll('[data-quick-size]').forEach(b => {
    const item = { id: p.id, color: card.dataset.selectedColor, size: b.dataset.quickSize };
    const remaining = Math.min(MAX_ITEM_QUANTITY, stockFor(p, item.size, item.color)) - (cart.find(i => variantKey(i) === variantKey(item))?.quantity || 0);
    b.disabled = remaining <= 0;
    b.title = remaining > 0 ? `Còn ${remaining} sản phẩm` : 'Hết số lượng có thể thêm';
  });
}
$('main').addEventListener('click', async e => {
  const b = e.target.closest('button');
  const card = b?.closest('[data-product]'); if (!card) return;
  const p = findProduct(card.dataset.product);
  if (b.dataset.open) { showProduct(b.dataset.open, card.dataset.selectedColor); return; }
  const panel = card.querySelector('.quick-add-panel');
  const trigger = card.querySelector('[data-quick-toggle]');
  if (b.hasAttribute('data-quick-toggle')) {
    if (panel.hidden && !await requireCustomer(toast, b)) return;
    if (!card.isConnected) return;
    const open = panel.hidden;
    $$('.quick-add-panel').forEach(el => { el.hidden = true; });
    $$('[data-quick-toggle]').forEach(el => el.setAttribute('aria-expanded', 'false'));
    panel.hidden = !open; trigger.setAttribute('aria-expanded', String(open));
    refreshQuickStock(card);
    if (open) panel.querySelector('[data-quick-size]:not(:disabled)')?.focus({ preventScroll: true });
  }
  if (b.hasAttribute('data-quick-close')) { panel.hidden = true; trigger.setAttribute('aria-expanded', 'false'); trigger.focus({ preventScroll: true }); }
  if (b.dataset.cardColor) {
    card.dataset.selectedColor = b.dataset.cardColor;
    card.querySelector('.card-front').src = productImage(p, b.dataset.cardColor);
    card.querySelector('.card-front').alt = `${p.name} — ${colors[b.dataset.cardColor].name}`;
    card.querySelector('.hover-image').src = productImage(p, b.dataset.cardColor, true);
    card.querySelectorAll('[data-card-color]').forEach(el => { const active = el === b; el.classList.toggle('selected', active); el.setAttribute('aria-pressed', String(active)); });
    refreshQuickStock(card);
  }
  if (b.dataset.quickSize) {
    const item = { id: p.id, color: card.dataset.selectedColor, size: b.dataset.quickSize, quantity: 1 };
    if (!await requireCustomer(toast, b) || !card.isConnected) return;
    const existing = cart.find(i => variantKey(i) === variantKey(item))?.quantity || 0;
    if (existing >= Math.min(MAX_ITEM_QUANTITY, stockFor(p, item.size, item.color))) { refreshQuickStock(card); toast('Bạn đã thêm hết số lượng còn lại của size này.'); return; }
    cart.push(item); persistCart(); panel.hidden = true; trigger.setAttribute('aria-expanded', 'false'); trigger.focus({ preventScroll: true });
    renderCart(); showCartFeedback(p, item);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('dialog[open]')) {
    const panel = $('.quick-add-panel:not([hidden])');
    if (panel) { panel.hidden = true; const trigger = panel.closest('[data-product]').querySelector('[data-quick-toggle]'); trigger.setAttribute('aria-expanded', 'false'); trigger.focus(); }
  }
});

function showProduct(id, color) {
  const p = findProduct(id);
  selected = { product: p, size: '', color: color || p.colors[0], quantity: 1, back: false };
  $('#product-detail').innerHTML = `<div class="detail-layout"><div class="detail-images"><img id="detail-image" src="${escapeHTML(p.image)}" alt="${escapeHTML(p.name)}"><div class="image-switch"><button class="active" data-image="${escapeHTML(p.image)}" data-side="front">${p.photo ? 'Ảnh 1' : 'Mặt trước'}</button><button data-image="${escapeHTML(p.hoverImage)}" data-side="back">${p.photo ? 'Ảnh 2' : 'Mặt sau'}</button></div></div><div class="detail-info"><span class="eyebrow muted">${categories[p.category].toUpperCase()} / EVERYDAY COLLECTION</span><h2>${escapeHTML(p.name)}</h2><p class="rating">${p.reviews ? `★ ${p.rating} · ${p.reviews} đánh giá mẫu` : 'Chưa có đánh giá'}</p><div class="detail-price"><strong>${money(p.price)}</strong>${p.originalPrice ? `<del>${money(p.originalPrice)}</del>` : ''}</div><p id="stock-status" class="stock-status"></p><div class="variant-group"><label>Màu sắc: <strong id="selected-color-name"></strong></label><div class="color-filters">${p.colors.map(c => `<button class="swatch" data-product-color="${c}" style="--color:${colors[c].hex}" title="${colors[c].name}" aria-label="Màu ${colors[c].name}" aria-pressed="false"></button>`).join('')}</div></div><div class="variant-group"><div class="variant-heading"><span>Kích thước: <strong id="selected-size-name">Chọn size</strong></span><button class="text-button" id="show-size-guide">Hướng dẫn chọn size</button></div><div class="choice-group">${p.sizes.map(s => `<button class="choice" data-product-size="${s}" aria-pressed="false">${s}</button>`).join('')}</div></div><div class="quantity-row"><span>Số lượng</span><div class="quantity-control"><button id="detail-minus" aria-label="Giảm số lượng">−</button><output id="detail-quantity">1</output><button id="detail-plus" aria-label="Tăng số lượng">+</button></div></div><button class="button dark full" id="add-to-cart">${icon('bag')} Thêm vào giỏ hàng</button><p class="small-note">Miễn phí vận chuyển từ 499K · Đổi size trong 30 ngày</p><div class="detail-description"><h3>Chất liệu & phom dáng</h3><p>${escapeHTML(p.description)}</p><p>Giặt nhẹ dưới 30°C, lộn trái khi giặt. Không dùng chất tẩy mạnh.</p></div><details class="size-guide" id="size-guide"><summary>Bảng quy đổi size</summary>${p.category === 'phukien' ? '<p>Freesize: xem kích thước cụ thể trong phần mô tả sản phẩm.</p>' : `<table><caption class="sr-only">Bảng size tham khảo cho thiết kế unisex</caption><thead><tr><th>Size</th><th>Cao (cm)</th><th>Nặng (kg)</th></tr></thead><tbody><tr><td>S</td><td>155–165</td><td>45–54</td></tr><tr><td>M</td><td>163–172</td><td>55–64</td></tr><tr><td>L</td><td>170–178</td><td>65–74</td></tr><tr><td>XL</td><td>175–185</td><td>75–85</td></tr></tbody></table><p>Bảng tham khảo cho form unisex. Nếu ở giữa hai size, chọn size lớn hơn để mặc rộng.</p>`}</details></div></div>`;
  if (p.source && /^https:\/\/(?:icondenim\.com\/products\/|160store\.com\/products\/|www\.coolmate\.me\/product\/)/.test(p.source.url)) {
    const note = document.createElement('p');
    note.className = 'small-note';
    note.append('Mẫu tham khảo · Ảnh và thiết kế: ');
    const link = document.createElement('a');
    link.href = p.source.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = p.source.brand; link.style.textDecoration = 'underline'; note.append(link);
    $('#product-detail .detail-description').append(note);
    $('#size-guide').innerHTML = '<summary>Bảng quy đổi size</summary><p>Size theo mẫu gốc. Đối chiếu số đo và bảng size của nhà sản xuất; không quy đổi size quần jeans sang S/M/L.</p>';
    $('#size-guide').append(note.cloneNode(true));
  }
  const sizeChoices = $('[data-product-size]').parentElement;
  sizeChoices.id = 'product-size-choices';
  sizeChoices.setAttribute('role', 'group');
  sizeChoices.setAttribute('aria-label', 'Chọn kích thước');
  const sizeError = document.createElement('p');
  sizeError.id = 'product-size-error';
  sizeError.className = 'product-size-error';
  sizeError.setAttribute('role', 'alert');
  sizeError.setAttribute('aria-atomic', 'true');
  sizeError.tabIndex = -1;
  sizeError.hidden = true;
  sizeChoices.after(sizeError);
  if (p.sizes.length === 1) selected.size = p.sizes[0];
  updateVariant();
  $('#show-size-guide').addEventListener('click', () => { $('#size-guide').open = true; $('#size-guide').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
  openDialog('#product-dialog');
}
function remainingStock() {
  const key = variantKey({ id: selected.product.id, ...selected });
  return Math.max(0, Math.min(MAX_ITEM_QUANTITY, stockFor(selected.product, selected.size, selected.color)) - (cart.find(i => variantKey(i) === key)?.quantity || 0));
}
function updateVariant() {
  const { product: p, size, color } = selected;
  const remaining = remainingStock();
  $('#detail-image').src = productImage(p, color, selected.back);
  $('#detail-image').alt = `${p.name}, màu ${colors[color].name}, ${selected.back ? 'mặt sau' : 'mặt trước'}`;
  $('#selected-color-name').textContent = colors[color].name;
  $('#selected-size-name').textContent = size || 'Chọn size';
  if (size) {
    $('#product-size-error').hidden = true;
    $('#product-size-error').textContent = '';
    $('#product-size-choices').classList.remove('needs-size');
    $$('[data-product-size]').forEach(b => b.removeAttribute('aria-describedby'));
  }
  $$('[data-product-color]').forEach(b => { const active = b.dataset.productColor === color; b.classList.toggle('selected', active); b.setAttribute('aria-pressed', String(active)); });
  $$('[data-product-size]').forEach(b => {
    const active = b.dataset.productSize === size;
    b.classList.toggle('selected', active); b.setAttribute('aria-pressed', String(active));
    b.disabled = stockFor(p, b.dataset.productSize, color) === 0;
    b.title = b.disabled ? 'Hết hàng ở màu này' : `Size ${b.dataset.productSize}`;
  });
  selected.quantity = Math.max(1, Math.min(selected.quantity, remaining));
  $('#detail-quantity').textContent = selected.quantity;
  $('#detail-minus').disabled = selected.quantity <= 1;
  $('#detail-plus').disabled = !size || selected.quantity >= remaining;
  $('#stock-status').textContent = !size ? 'Chọn kích thước để xem tình trạng còn hàng' : remaining ? `Còn ${remaining} sản phẩm có thể thêm` : stockFor(p, size, color) ? 'Bạn đã thêm hết số lượng còn lại vào giỏ' : 'Biến thể này hiện đã hết hàng';
  $('#stock-status').classList.toggle('out', Boolean(size && !remaining));
  $('#add-to-cart').disabled = Boolean(size && !remaining);
}
$('#product-detail').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !selected) return;
  if (b.dataset.productColor) { selected.color = b.dataset.productColor; if (!stockFor(selected.product, selected.size, selected.color)) selected.size = ''; updateVariant(); }
  if (b.dataset.productSize) { selected.size = b.dataset.productSize; updateVariant(); }
  if (b.dataset.image) { selected.back = b.dataset.side === 'back'; updateVariant(); $$('[data-image]').forEach(el => el.classList.toggle('active', el === b)); }
  if (b.id === 'detail-minus') { selected.quantity--; updateVariant(); }
  if (b.id === 'detail-plus') { selected.quantity++; updateVariant(); }
  if (b.id === 'add-to-cart') {
    const selection = JSON.stringify(selected);
    if (!await requireCustomer(toast, b) || !b.isConnected || !$('#product-dialog').open) return;
    if (JSON.stringify(selected) !== selection) { toast('Bạn vừa đổi lựa chọn. Vui lòng bấm thêm vào giỏ lần nữa.'); return; }
    if (!selected.size) {
      hideToast();
      const error = $('#product-size-error');
      error.hidden = false;
      error.textContent = 'Bạn hãy chọn size trước khi thêm vào giỏ nhé.';
      $('#product-size-choices').classList.add('needs-size');
      $$('[data-product-size]').forEach(button => button.setAttribute('aria-describedby', error.id));
      ($('[data-product-size]:not(:disabled)') || error).focus({ preventScroll: true });
      error.scrollIntoView({ block: 'nearest', behavior: 'auto' });
      return;
    }
    if (remainingStock() < selected.quantity) { updateVariant(); toast('Số lượng còn lại đã thay đổi. Vui lòng kiểm tra lại.'); return; }
    const item = { id: selected.product.id, size: selected.size, color: selected.color, quantity: selected.quantity };
    cart.push(item);
    persistCart(); closeDialog($('#product-dialog')); renderCart(); showCartFeedback(selected.product, item);
  }
});

function summaryHTML(t) {
  return `<div class="summary-line"><span>Tạm tính</span><span>${money(t.subtotal)}</span></div>${t.discount ? `<div class="summary-line discount-line"><span>Ưu đãi HELLO10</span><span>−${money(t.discount)}</span></div>` : ''}<div class="summary-line"><span>Phí vận chuyển</span><span>${t.shipping ? money(t.shipping) : 'Miễn phí'}</span></div><div class="summary-line summary-total"><span>Tổng cộng</span><span>${money(t.total)}</span></div>`;
}
function renderCart() {
  updateBadge();
  if (!cart.length) {
    $('#cart-content').innerHTML = `<div class="empty-state">${icon('bag')}<h3>Giỏ hàng đang chờ bạn</h3><p>Khám phá những món đồ làm nên chất riêng.</p><button class="button dark" data-continue>Tiếp tục mua sắm</button></div>`; return;
  }
  const t = totals(cart, coupon);
  $('#cart-content').innerHTML = `<div class="shipping-progress">${t.subtotal >= 499000 ? 'Tuyệt! Đơn hàng được miễn phí vận chuyển.' : `Thêm <strong>${money(499000 - t.subtotal)}</strong> để được miễn phí giao hàng.`}<div class="progress-track"><span style="width:${Math.min(100, t.subtotal / 499000 * 100)}%"></span></div></div><div class="cart-items">${cart.map((item, index) => {
    const p = findProduct(item.id);
    return `<article class="cart-item"><img src="${escapeHTML(productImage(p, item.color))}" alt="${escapeHTML(p.name)}"><div><h3>${escapeHTML(p.name)}</h3><p>${colors[item.color].name} / ${item.size}</p><strong>${money(p.price)}</strong><div class="cart-item-actions"><div class="quantity-control"><button data-cart-minus="${index}" aria-label="Giảm số lượng ${escapeHTML(p.name)}" ${item.quantity <= 1 ? 'disabled' : ''}>−</button><output>${item.quantity}</output><button data-cart-plus="${index}" aria-label="Tăng số lượng ${escapeHTML(p.name)}" ${item.quantity >= Math.min(MAX_ITEM_QUANTITY, stockFor(p, item.size, item.color)) ? 'disabled' : ''}>+</button></div><button class="text-button" data-cart-remove="${index}" aria-label="Xóa ${escapeHTML(p.name)} khỏi giỏ">Xóa</button></div></div></article>`;
  }).join('')}</div><div class="cart-summary"><form class="coupon-form" id="coupon-form"><label class="sr-only" for="coupon-input">Mã giảm giá</label><input id="coupon-input" placeholder="Nhập mã giảm giá" value="${coupon}" autocomplete="off"><button type="submit">Áp dụng</button></form><p class="coupon-feedback" id="coupon-feedback" role="status">${coupon ? 'Đã áp dụng HELLO10 · Giảm 10% tạm tính.' : 'Gợi ý cho bạn: HELLO10 giảm 10%.'}</p>${coupon ? '<button class="text-button" data-remove-coupon>Bỏ mã giảm giá</button>' : ''}${summaryHTML(t)}<button class="button dark full" id="checkout-button">Đặt hàng ${icon('bag')}</button><p class="small-note">Thanh toán an tâm · Đổi trả dễ dàng<br>Đơn hàng được gửi đến cửa hàng. Thanh toán khi nhận hàng.</p></div>`;
  $('#coupon-form').addEventListener('submit', e => {
    e.preventDefault();
    const value = $('#coupon-input').value.trim().toUpperCase();
    if (value !== 'HELLO10') { $('#coupon-feedback').textContent = 'Mã chưa hợp lệ. Bạn có thể thử HELLO10.'; $('#coupon-feedback').classList.add('error'); return; }
    coupon = value; writeStorage(COUPON_KEY, coupon); renderCart(); toast('Đã áp dụng mã giảm 10%.');
  });
  $('#checkout-button').addEventListener('click', showCheckout);
}
$('#cart-button').addEventListener('click', () => { renderCart(); openDialog('#cart-dialog'); });
$('#cart-content').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-continue')) { closeDialog($('#cart-dialog')); $('#products').scrollIntoView({ behavior: 'smooth' }); }
  const action = ['cartMinus', 'cartPlus', 'cartRemove'].find(key => b.dataset[key] !== undefined);
  if (action) {
    if (action === 'cartPlus' && (!await requireCustomer(toast, b) || !b.isConnected)) return;
    const index = Number(b.dataset[action]); const item = cart[index]; if (!item) return;
    const oldScroll = $('#cart-content').scrollTop;
    if (action === 'cartRemove') cart.splice(index, 1);
    else item.quantity = Math.max(1, Math.min(MAX_ITEM_QUANTITY, stockFor(findProduct(item.id), item.size, item.color), item.quantity + (action === 'cartPlus' ? 1 : -1)));
    persistCart(); renderCart(); $('#cart-content').scrollTop = oldScroll;
    const attribute = action.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`);
    $(`[data-${attribute}="${index}"]`)?.focus({ preventScroll: true });
  }
  if (b.hasAttribute('data-remove-coupon')) { coupon = ''; writeStorage(COUPON_KEY, ''); renderCart(); }
});

let checkoutDraft = null;
async function showCheckout() {
  const customer = await requireCustomer(toast, $('#checkout-button'));
  if (!customer) return;
  try {
    const response = await fetch('/api/orders/session', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error();
  } catch { toast('Chưa kết nối được cửa hàng. Vui lòng thử lại.'); return; }
  cart = normalizeCart(cart); if (!cart.length) { renderCart(); return; }
  const t = totals(cart, coupon);
  $('#checkout-content').innerHTML = `<div class="checkout-layout"><form class="checkout-form" id="checkout-form"><label class="field">Họ và tên *<input name="name" autocomplete="name" required minlength="2" maxlength="80" placeholder="Nguyễn Minh Anh"></label><label class="field">Email nhận thông báo (không bắt buộc)<input name="email" type="email" autocomplete="email" maxlength="180" placeholder="Email của bạn"></label><label class="field">Số điện thoại *<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="18" placeholder="0912 345 678"></label><label class="field">Địa chỉ giao hàng *<textarea name="address" autocomplete="street-address" required minlength="10" maxlength="300" placeholder="Số nhà, tên đường, phường/xã, tỉnh/thành phố"></textarea></label><label class="field">Ghi chú cho đơn hàng<textarea name="note" maxlength="500" placeholder="Điều bạn muốn nhắn với chúng tôi (không bắt buộc)"></textarea></label><fieldset class="payment-options"><legend>Phương thức thanh toán</legend><label class="radio-label"><input type="radio" name="payment" value="cod" checked>Thanh toán khi nhận hàng (COD)</label></fieldset><p class="form-error" id="checkout-error" role="alert"></p><button type="submit" class="button dark full">Xác nhận đặt hàng · ${money(t.total)}</button><p class="small-note">Đơn hàng được gửi đến cửa hàng để xác nhận. Bạn thanh toán khi nhận hàng.</p></form><aside class="order-preview"><h3>Đơn hàng của bạn (${t.count})</h3><div class="preview-items">${cart.map(item => { const p = findProduct(item.id); return `<div class="preview-item"><span>${escapeHTML(p.name)}<small>${colors[item.color].name} / ${item.size} × ${item.quantity}</small></span><strong>${money(p.price * item.quantity)}</strong></div>`; }).join('')}</div>${summaryHTML(t)}<p class="small-note">Miễn phí vận chuyển tính trên tạm tính từ 499.000đ, trước giảm giá.</p></aside></div>`;
  $('#checkout-form').dataset.customerId = customer.id;
  $('#checkout-form').addEventListener('submit', placeOrder);
  if (checkoutDraft?.customerId !== customer.id) checkoutDraft = null;
  if (checkoutDraft) for (const key of ['name', 'email', 'phone', 'address', 'note']) $('#checkout-form').elements[key].value = checkoutDraft.values[key] || '';
  enhanceCheckout($('#checkout-form'));
  openDialog('#checkout-dialog');
}
let placingOrder = false;
let pendingOrder = null;
async function placeOrder(e) {
  e.preventDefault(); if (placingOrder) return;
  const form = e.currentTarget;
  if (!form.dataset.customerId) { $('#checkout-error').textContent = 'Vui lòng đóng và mở lại thanh toán để xác nhận tài khoản.'; return; }
  const values = Object.fromEntries(new FormData(form));
  const phone = values.phone.replace(/[\s().-]/g, '');
  if (!/^0[35789]\d{8}$/.test(phone) && !/^\+84[35789]\d{8}$/.test(phone)) { $('#checkout-error').textContent = 'Vui lòng nhập số di động Việt Nam hợp lệ.'; form.elements.phone.focus(); return; }
  if (!cart.length) { $('#checkout-error').textContent = 'Giỏ hàng trống.'; return; }
  const submittedCart = JSON.stringify(cart);
  const payload = { expectedCustomerId: form.dataset.customerId, customer: { name: values.name, phone, address: values.address, note: values.note, email: values.email || '' }, payment: values.payment, coupon, items: structuredClone(cart), expectedTotal: totals(cart, coupon).total };
  const signature = JSON.stringify(payload);
  const retryStorageKey = `anh-store:pending-order:${form.dataset.customerId}`;
  let requestKey = pendingOrder?.signature === signature ? pendingOrder.requestKey : crypto.randomUUID();
  try {
    const pending = JSON.parse(sessionStorage.getItem(retryStorageKey) || 'null');
    if (pending?.signature === signature) requestKey = pending.requestKey;
    sessionStorage.setItem(retryStorageKey, JSON.stringify({ signature, requestKey }));
  } catch { /* Keep the retry key in memory when browser storage is unavailable. */ }
  pendingOrder = { signature, requestKey };
  placingOrder = true; const submit = form.querySelector('[type=submit]'); submit.disabled = true; submit.textContent = 'Đang gửi đơn…';
  $('#checkout-error').textContent = '';
  try {
    const response = await fetch('/api/orders', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, requestKey }), signal: AbortSignal.timeout(20000) });
    const result = await response.json();
    if (!response.ok) {
      if (response.status === 401) {
        location.assign('/account?next=shopping');
        return;
      }
      if (result.code === 'CHECKOUT_ACCOUNT_CHANGED') {
        checkoutDraft = null;
        form.reset();
        form.querySelector('[name=savedAddress]')?.closest('label')?.remove();
        form.dataset.customerId = '';
        $('#checkout-error').textContent = result.error;
        return;
      }
      if (response.status === 409) {
        checkoutDraft = { customerId: form.dataset.customerId, values };
        // Reload authoritative prices/stock, then require a fresh customer confirmation.
        // Keep the retry key: a replay after a lost response must never create a duplicate order.
        try {
          await loadProducts();
          cart = normalizeCart(cart); persistCart(); renderProducts(); storefront.refreshProducts(); renderCart();
          openDialog('#cart-dialog');
          toast('Đã cập nhật giỏ hàng. Vui lòng kiểm tra lại giá và số lượng trước khi đặt.');
        } catch {
          $('#checkout-error').textContent = 'Chưa tải được giá và tồn kho mới. Vui lòng kiểm tra kết nối rồi thử lại.';
        }
        return;
      }
      throw new Error(result.error || 'Không gửi được đơn hàng.');
    }
    const order = result.order;
    checkoutDraft = null;
    pendingOrder = null;
    try { sessionStorage.removeItem(retryStorageKey); } catch { /* Optional retry storage. */ }
    if (JSON.stringify(cart) === submittedCart) { cart = []; coupon = ''; writeStorage(COUPON_KEY, ''); persistCart(); }
    $('#info-title').textContent = 'Đặt hàng thành công';
    $('#info-content').innerHTML = '<div class="success-state"><div class="success-mark">' + icon('check') + '</div><h3>Cảm ơn ' + escapeHTML(order.customer.name) + '!</h3><p>Cửa hàng đã nhận được đơn của bạn.<br>Thanh toán khi nhận hàng (COD).</p><div class="order-code"><span>Mã đơn hàng<br><strong style="overflow-wrap:anywhere">' + escapeHTML(order.id) + '</strong></span><button id="copy-order" aria-label="Sao chép mã đơn">' + icon('copy') + '</button></div><div class="summary-line"><span>Tổng đơn hàng</span><strong>' + money(order.total) + '</strong></div><p class="small-note">Trạng thái: Chờ xác nhận. Cửa hàng sẽ liên hệ để xác nhận và giao hàng.</p><button class="button dark full" id="success-orders" style="margin-top:20px">Xem đơn hàng của tôi</button></div>';
    $('#copy-order').addEventListener('click', () => copyText(order.id));
    if(order.payment === 'bank_transfer') {
      $('#info-content .success-state>p').textContent = 'Cửa hàng đã nhận đơn. Vui lòng chuyển khoản theo thông tin bên dưới.';
      $('#success-orders').insertAdjacentHTML('beforebegin', bankInstructions(order));
    }
    $('#success-orders').addEventListener('click', showOrders);
    openDialog('#info-dialog');
    await refreshCatalog();
  } catch (error) {
    const target = $('#checkout-error');
    if (target) target.textContent = error instanceof TypeError || error.name === 'TimeoutError' ? 'Chưa nhận được phản hồi. Bạn có thể bấm xác nhận lại; hệ thống sẽ tránh tạo trùng đơn.' : error.message;
  } finally { placingOrder = false; if (submit.isConnected) { submit.disabled = false; submit.textContent = 'Xác nhận đặt hàng'; } }
}
function showOrders() {
  $('#info-title').textContent = 'Đơn hàng của tôi';
  renderCustomerOrders($('#info-content'));
  openDialog('#info-dialog');
}
if (location.hash === '#orders') showOrders();
window.addEventListener('hashchange', () => { if (location.hash === '#orders') showOrders(); });
$('#footer-orders').addEventListener('click', showOrders);
document.addEventListener('store:reorder', async event => {
  const requested = Array.isArray(event.detail) ? event.detail : [];
  if (!await requireCustomer(toast)) return;
  try { await loadProducts(); } catch { toast('Chưa tải được tồn kho mới. Vui lòng thử đặt lại sau.'); return; }
  const available = normalizeCart(requested);
  if(!available.length){toast('Các sản phẩm trong đơn hiện đã hết hàng hoặc ngừng bán.');return;}
  cart=normalizeCart([...cart,...available]);persistCart();renderCart();openDialog('#cart-dialog');
  toast('Đã thêm sản phẩm còn hàng. Giá và số lượng theo danh mục hiện tại.');
});
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast(`Đã sao chép: ${text}`); } catch { toast(`Bạn có thể dùng mã: ${text}`); }
}
$$('[data-copy-code]').forEach(b => b.addEventListener('click', () => copyText('HELLO10')));
const policies = {
  about: ['Mặc chất. Sống thật.', '<p>Anh TikTok Store dành cho những người yêu sự thoải mái và phong cách tối giản. Chúng tôi chọn những món đồ cơ bản dễ phối, để bạn tự do thể hiện bản thân mỗi ngày.</p><p>Đây là website mẫu. Sản phẩm, đánh giá và thông tin thương hiệu được tạo để minh họa trải nghiệm mua sắm.</p>'],
  returns: ['Chính sách đổi trả', '<p>Chính sách minh họa: hỗ trợ đổi size trong 30 ngày kể từ ngày nhận hàng. Sản phẩm còn nguyên tem, chưa giặt và chưa qua sử dụng.</p><p>Phụ kiện cá nhân đã sử dụng không áp dụng đổi trả. Sản phẩm lỗi sản xuất được hỗ trợ đổi miễn phí.</p><p>Vui lòng liên hệ cửa hàng để xác nhận điều kiện và cách thức đổi trả.</p>'],
  shipping: ['Giao hàng & thanh toán', '<p>Phí vận chuyển mẫu: 30.000đ toàn quốc. Miễn phí khi tạm tính trước giảm giá từ 499.000đ.</p><p>Mã HELLO10 giảm 10% tạm tính, không áp dụng trên phí giao hàng. Thanh toán khi nhận hàng (COD).</p><p>Cửa hàng sẽ liên hệ xác nhận đơn và thời gian giao hàng. Website chưa tích hợp thanh toán trực tuyến.</p>'],
  privacy: ['Thông tin của bạn', '<p>Giỏ hàng lưu trên trình duyệt. Đơn hàng cùng họ tên, số điện thoại, địa chỉ và ghi chú được lưu trên máy chủ để cửa hàng xử lý và giao hàng.</p><p>Hãy đăng xuất khi dùng thiết bị chung. Xóa dữ liệu trình duyệt không xóa đơn đã gửi đến cửa hàng.</p><p>Font chữ có thể tải từ Google Fonts. Hình sản phẩm và QR minh họa được phục vụ từ thư mục dự án.</p>'],
  social: ['Kết nối với Anh TikTok', '<p>Các kênh TikTok, Instagram và Facebook đang chờ cấu hình đường dẫn chính thức của shop.</p><p>Email minh họa: hello@anhtiktok.example. Hãy thay thông tin này bằng thông tin thật trước khi kinh doanh.</p>'],
};
$$('[data-policy]').forEach(b => b.addEventListener('click', () => { const [title, body] = policies[b.dataset.policy]; $('#info-title').textContent = title; $('#info-content').innerHTML = body; openDialog('#info-dialog'); }));
window.addEventListener('storage', e => {
  if (e.key === 'anh-store:catalog-revision') { refreshCatalog(); return; }
  if (e.key !== CART_KEY && e.key !== COUPON_KEY && e.key !== null) return;
  cart = normalizeCart(readStorage(CART_KEY, [])); coupon = readStorage(COUPON_KEY, '') === 'HELLO10' ? 'HELLO10' : '';
  updateBadge(); if ($('#cart-dialog').open) renderCart(); if ($('#product-dialog').open) updateVariant();
  if ($('#checkout-dialog').open) { renderCart(); openDialog('#cart-dialog'); toast('Giỏ hàng đã thay đổi ở tab khác. Vui lòng kiểm tra trước khi đặt.'); }
});
let refreshingCatalog = false;
async function refreshCatalog() {
  if (refreshingCatalog) return;
  refreshingCatalog = true;
  try {
    const changed = await loadProducts();
    $('#catalog-error').hidden = true;
    if (!changed) return;
    cart = normalizeCart(cart); persistCart(); renderProducts(); storefront.refreshProducts();
    if ($('#cart-dialog').open) renderCart();
    if ($('#product-dialog').open) {
      const updated = findProduct(selected.product.id);
      if (updated) { const id = updated.id; const color = updated.colors.includes(selected.color) ? selected.color : updated.colors[0]; showProduct(id, color); }
      else closeDialog($('#product-dialog'));
    }
    if ($('#checkout-dialog').open) { renderCart(); openDialog('#cart-dialog'); toast('Sản phẩm hoặc giá đã cập nhật. Vui lòng kiểm tra lại giỏ hàng.'); }
  } catch { $('#catalog-error').hidden = false; }
  finally { refreshingCatalog = false; }
}
window.addEventListener('focus', () => refreshCatalog());
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshCatalog(); });
$('#retry-catalog').addEventListener('click', refreshCatalog);
document.addEventListener('error', e => {
  if (e.target instanceof HTMLImageElement && !e.target.src.endsWith('/assets/hero-fallback.svg')) e.target.src = '/assets/hero-fallback.svg';
}, true);
$('#catalog-error').hidden = !catalogLoadError;
renderProducts(); updateBadge();
initChat({
  async onProduct(id, selection = {}) {
    await loadProducts();
    const product = findProduct(id);
    if (!product) throw new Error('Sản phẩm đã ngừng bán.');
    const color = product.colors.includes(selection.color) ? selection.color : product.colors[0];
    showProduct(id, color);
    if (stockFor(product, selection.size, color) > 0) { selected.size = selection.size; updateVariant(); }
  },
  onAction(type) {
    if (type === 'orders') showOrders();
    else if (type === 'account') location.href = '/account';
    else if (type === 'cart') { renderCart(); openDialog('#cart-dialog'); }
    else if (['returns', 'shipping'].includes(type)) {
      const [title, body] = policies[type];
      $('#info-title').textContent = title; $('#info-content').innerHTML = body; openDialog('#info-dialog');
    }
  },
});
