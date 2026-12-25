import { colors, categories, productSizes } from './data.js';
import { money, normalizeText } from './store.js';
import { escapeHTML as esc } from './html.js';
import { initAdminOrders } from './admin-orders.js';
import { initAdminReports } from './admin-reports.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const authForm = $('#auth-form');
const form = $('#product-form');
const editor = $('#product-editor');
let needsSetup = false;
let items = [];
let draft = null;
let dirty = false;
let saving = false;
let uploading = 0;
let maxUploadBytes = 3 * 1024 * 1024;
let toastTimer;
let returnFocus = null;
const orderManager = initAdminOrders({ api, refreshProducts });
const reports = initAdminReports({ api, toast, orders: orderManager });

function toast(message) {
  clearTimeout(toastTimer); $('#admin-toast').textContent = message; $('#admin-toast').classList.add('visible');
  toastTimer = setTimeout(() => $('#admin-toast').classList.remove('visible'), 4500);
}
function imageURL(value) { return value?.startsWith('https://') ? value : value ? `/${value.replace(/^\//, '')}` : '/assets/hero-fallback.svg'; }
document.addEventListener('error', e => {
  if (e.target instanceof HTMLImageElement && !e.target.src.endsWith('/assets/hero-fallback.svg')) e.target.src = '/assets/hero-fallback.svg';
}, true);
async function api(url, options = {}) {
  const response = await fetch(url, { ...options, credentials: 'same-origin', cache: 'no-store', headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }, signal: AbortSignal.timeout(20000) });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !$('#dashboard').hidden) {
      if (editor.open) editor.close();
      showAuth(false); $('#auth-error').textContent = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    }
    const error = new Error(data.error || 'Không thể thực hiện thao tác.'); error.status = response.status; throw error;
  }
  return data;
}
function showAuth(setup) {
  reports.stop();
  orderManager.clear();
  needsSetup = setup;
  $('#loading').hidden = true; $('#auth-view').hidden = false; $('#dashboard').hidden = true;
  $('#setup-name').hidden = !setup; $('#setup-confirm').hidden = !setup;
  authForm.elements.name.required = setup; authForm.elements.confirm.required = setup;
  authForm.elements.password.minLength = setup ? 10 : 1;
  authForm.elements.password.autocomplete = setup ? 'new-password' : 'current-password';
  authForm.elements.password.value = ''; authForm.elements.confirm.value = '';
  authForm.elements.password.type = 'password';
  $('#toggle-password').textContent = 'Hiện';
  $('#toggle-password').setAttribute('aria-label', 'Hiện mật khẩu');
  $('#toggle-password').setAttribute('aria-pressed', 'false');
  $('#auth-title').textContent = setup ? 'Tạo tài khoản quản trị' : 'Đăng nhập';
  $('#auth-description').textContent = setup ? 'Thiết lập tài khoản đầu tiên để bắt đầu quản lý cửa hàng của bạn.' : 'Chào bạn trở lại. Đăng nhập để quản lý sản phẩm.';
  $('#auth-submit').textContent = setup ? 'Tạo tài khoản & bắt đầu' : 'Đăng nhập';
  $('#auth-note').textContent = setup ? 'Sử dụng mật khẩu từ 10 ký tự để bảo vệ tài khoản của bạn.' : 'Dành cho quản trị viên Anh TikTok Store.';
}
async function showDashboard(admin) {
  $('#loading').hidden = true; $('#auth-view').hidden = true; $('#dashboard').hidden = false;
  $('#sidebar-name').textContent = admin.name; $('#admin-email').textContent = admin.email; $('#admin-avatar').textContent = admin.name.slice(0, 1).toUpperCase();
  await refreshProducts();
  const config = await api('/api/store/config').catch(() => null);
  if (Number.isInteger(config?.maxUploadBytes)) maxUploadBytes = config.maxUploadBytes;
  $('#upload-limit').textContent = `JPG, PNG, WebP · Tối đa ${maxUploadBytes / 1024 / 1024} MB`;
  if (location.hash === '#reports') reports.activate(); else orderManager.activate(location.hash === '#orders');
  reports.start();
}
$('#toggle-password').addEventListener('click', () => {
  const hidden = $('#auth-password').type === 'password'; $('#auth-password').type = hidden ? 'text' : 'password';
  $('#toggle-password').textContent = hidden ? 'Ẩn' : 'Hiện'; $('#toggle-password').setAttribute('aria-label', hidden ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
  $('#toggle-password').setAttribute('aria-pressed', String(hidden));
});
authForm.addEventListener('submit', async e => {
  e.preventDefault(); $('#auth-error').textContent = '';
  const values = Object.fromEntries(new FormData(authForm));
  if (needsSetup && values.password !== values.confirm) { $('#auth-error').textContent = 'Hai mật khẩu chưa trùng khớp.'; authForm.elements.confirm.focus(); return; }
  const setup = needsSetup; $('#auth-submit').disabled = true; $('#auth-submit').textContent = 'Đang xử lý…';
  try {
    const result = await api(`/api/admin/${setup ? 'setup' : 'login'}`, { method: 'POST', body: JSON.stringify({ name: values.name, email: values.email, password: values.password }) });
    authForm.reset(); await showDashboard(result.admin); toast(setup ? 'Đã tạo tài khoản. Chào mừng bạn đến trang quản trị!' : 'Đăng nhập thành công.');
  } catch (error) {
    $('#auth-error').textContent = error.message;
    if (error.status === 409) { const status = await api('/api/admin/session').catch(() => null); if (status) showAuth(status.needsSetup); }
  } finally { $('#auth-submit').disabled = false; $('#auth-submit').textContent = needsSetup ? 'Tạo tài khoản & bắt đầu' : 'Đăng nhập'; }
});
$('#logout').addEventListener('click', async () => {
  $('#logout').disabled = true;
  try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); items = []; showAuth(false); $('#auth-error').textContent = ''; toast('Đã đăng xuất.'); }
  catch (error) { toast(error.message); }
  finally { $('#logout').disabled = false; }
});

const totalStock = p => Object.values(p.stock || {}).reduce((sum, sizes) => sum + Object.values(sizes).reduce((n, value) => n + value, 0), 0);
async function refreshProducts() {
  $('#list-error').textContent = ''; $('#refresh-products').disabled = true;
  try { const result = await api('/api/admin/products'); items = result.products; renderProducts(); }
  catch (error) { $('#list-error').textContent = error.message; }
  finally { $('#refresh-products').disabled = false; }
}
function renderProducts() {
  $('#stat-total').textContent = items.length;
  $('#stat-active').textContent = items.filter(p => p.active).length;
  $('#stat-empty').textContent = items.filter(p => !totalStock(p)).length;
  $('#stat-stock').textContent = new Intl.NumberFormat('vi-VN').format(items.reduce((sum, p) => sum + totalStock(p), 0));
  $('#table-count').textContent = items.length;
  const query = normalizeText($('#admin-search').value); const category = $('#admin-category').value; const status = $('#admin-status').value;
  const visible = items.filter(p => (!query || normalizeText(p.name).includes(query)) && (category === 'all' || p.category === category) && (status === 'all' || (status === 'active' && p.active) || (status === 'hidden' && !p.active) || (status === 'empty' && !totalStock(p))));
  $('#products-table').innerHTML = visible.map(p => `<tr><td><div class="product-cell"><img src="${esc(imageURL(p.image))}" alt="${esc(p.name)}" loading="lazy"><div><strong>${esc(p.name)}</strong><small>${p.colors.length} màu · ${p.sizes.map(esc).join(', ')}</small></div></div></td><td>${esc(categories[p.category])}<small>${{ men: 'Nam', women: 'Nữ', unisex: 'Unisex' }[p.audience]}</small></td><td><strong>${money(p.price)}</strong>${p.originalPrice ? `<small><del>${money(p.originalPrice)}</del></small>` : ''}</td><td><strong class="${totalStock(p) < 10 ? 'stock-low' : ''}">${totalStock(p)}</strong><small>${p.colors.length * p.sizes.length} biến thể</small></td><td><span class="status ${p.active ? '' : 'hidden'}">${p.active ? 'Đang hiển thị' : 'Đang ẩn'}</span>${!totalStock(p) ? '<small class="stock-low">Hết hàng</small>' : ''}</td><td><button class="edit-button" data-edit="${esc(p.id)}" aria-label="Sửa ${esc(p.name)}">Sửa</button></td></tr>`).join('');
  $('#admin-empty').hidden = visible.length > 0;
  $('#result-summary').textContent = `Hiển thị ${visible.length} / ${items.length} sản phẩm`;
}
$('#refresh-products').addEventListener('click', refreshProducts);
$('#products-nav').addEventListener('click', () => { $('#admin-search').value = ''; $('#admin-category').value = 'all'; $('#admin-status').value = 'all'; renderProducts(); });
$('#admin-search').addEventListener('input', renderProducts);
$('#admin-category').addEventListener('change', renderProducts);
$('#admin-status').addEventListener('change', renderProducts);
$('#products-table').addEventListener('click', e => { const b = e.target.closest('[data-edit]'); if (b) openEditor(items.find(p => p.id === b.dataset.edit)); });
$('#add-product').addEventListener('click', () => openEditor());

function openEditor(product) {
  returnFocus = document.activeElement;
  draft = product ? structuredClone(product) : { name: '', description: '', category: 'ao', audience: 'men', price: '', originalPrice: 0, image: '', hoverImage: '', sizes: ['S', 'M', 'L', 'XL'], colors: ['black'], stock: { black: { S: 8, M: 8, L: 8, XL: 8 } }, active: true, isNew: true, bestSeller: false, sport: false };
  form.reset(); $('#save-error').textContent = ''; $('#upload-status').textContent = '';
  for (const name of ['name', 'description', 'category', 'audience', 'price', 'originalPrice', 'image', 'hoverImage']) form.elements[name].value = draft[name] ?? '';
  for (const name of ['active', 'isNew', 'bestSeller', 'sport']) form.elements[name].checked = Boolean(draft[name]);
  $('#admin-sizes').innerHTML = productSizes.map(s => `<label><input type="checkbox" data-size="${s}" ${draft.sizes.includes(s) ? 'checked' : ''}>${s}</label>`).join('');
  $('#admin-colors').innerHTML = Object.entries(colors).map(([key, color]) => `<label><input type="checkbox" data-color="${key}" ${draft.colors.includes(key) ? 'checked' : ''}><span class="color-dot" style="background:${color.hex}"></span>${color.name}</label>`).join('');
  $('#editor-title').textContent = product ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm';
  $('#save-product').textContent = product ? 'Lưu thay đổi' : 'Thêm sản phẩm';
  dirty = false; renderStock(); renderPreviews(); editor.showModal();
}
function captureStock() {
  $$('.variant-stock').forEach(input => {
    draft.stock[input.dataset.color] ||= {};
    draft.stock[input.dataset.color][input.dataset.size] = input.value === '' ? '' : Number(input.value);
  });
}
function renderStock() {
  const selectedSizes = $$('[data-size]:checked').map(el => el.dataset.size);
  const selectedColors = $$('[data-color]:checked').map(el => el.dataset.color);
  $('#stock-fields').innerHTML = selectedColors.flatMap(color => selectedSizes.map(size => `<tr><td>${colors[color].name}</td><td>${size}</td><td><input class="variant-stock" type="number" inputmode="numeric" min="0" max="100000" step="1" required value="${esc(draft.stock[color]?.[size] ?? 0)}" data-color="${color}" data-size="${size}" aria-label="Tồn kho ${colors[color].name} size ${size}"></td></tr>`)).join('');
}
function renderPreviews() {
  const main = form.elements.image.value.trim(); const alt = form.elements.hoverImage.value.trim();
  $('#main-image-preview').src = imageURL(main); $('#alt-image-preview').src = imageURL(alt || main);
}
form.addEventListener('input', () => { dirty = true; });
form.addEventListener('change', e => {
  dirty = true;
  if (e.target.matches('input[type=checkbox][data-size], input[type=checkbox][data-color]')) { captureStock(); renderStock(); }
});
form.elements.image.addEventListener('change', renderPreviews);
form.elements.hoverImage.addEventListener('change', renderPreviews);
function updateSaveState() { $('#save-product').disabled = saving || uploading > 0; }
async function upload(input, field) {
  const file = input.files?.[0]; if (!file) return;
  $('#save-error').textContent = '';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > maxUploadBytes) { $('#save-error').textContent = `Vui lòng chọn ảnh JPG, PNG hoặc WebP nhỏ hơn ${maxUploadBytes / 1024 / 1024} MB.`; input.value = ''; return; }
  uploading++; updateSaveState(); input.disabled = true; $('#upload-status').textContent = 'Đang tải ảnh lên…';
  try {
    const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Không đọc được ảnh.')); reader.readAsDataURL(file); });
    const result = await api('/api/admin/uploads', { method: 'POST', body: JSON.stringify({ data }) });
    form.elements[field].value = result.url; dirty = true; renderPreviews(); $('#upload-status').textContent = 'Ảnh đã được tải lên. Bấm lưu để cập nhật sản phẩm.';
  } catch (error) { $('#save-error').textContent = error.message; $('#upload-status').textContent = ''; }
  finally { uploading--; input.disabled = false; updateSaveState(); }
}
$('#main-image-file').addEventListener('change', e => upload(e.target, 'image'));
$('#alt-image-file').addEventListener('change', e => upload(e.target, 'hoverImage'));
function closeEditor() {
  if (saving || uploading) return;
  if (dirty && !confirm('Bạn có thay đổi chưa lưu. Đóng mà không lưu?')) return;
  editor.close(); dirty = false;
  if (returnFocus?.isConnected) returnFocus.focus();
}
$$('.close-editor').forEach(b => b.addEventListener('click', closeEditor));
editor.addEventListener('cancel', e => { e.preventDefault(); closeEditor(); });
window.addEventListener('beforeunload', e => { if (dirty && editor.open) { e.preventDefault(); e.returnValue = ''; } });
form.addEventListener('submit', async e => {
  e.preventDefault(); if (saving || uploading) return;
  $('#save-error').textContent = ''; captureStock();
  const values = Object.fromEntries(new FormData(form));
  const sizes = $$('[data-size]:checked').map(el => el.dataset.size);
  const selectedColors = $$('[data-color]:checked').map(el => el.dataset.color);
  if (!sizes.length || !selectedColors.length) { $('#save-error').textContent = 'Vui lòng chọn ít nhất một size và một màu.'; return; }
  const body = { ...values, price: Number(values.price), originalPrice: Number(values.originalPrice || 0), sizes, colors: selectedColors,
    stock: Object.fromEntries(selectedColors.map(c => [c, Object.fromEntries(sizes.map(s => [s, draft.stock[c]?.[s] ?? 0]))])),
    active: form.elements.active.checked, isNew: form.elements.isNew.checked, bestSeller: form.elements.bestSeller.checked, sport: form.elements.sport.checked,
    ...(draft.id ? { version: draft.version } : {}),
  };
  const editing = Boolean(draft.id); saving = true; updateSaveState(); $('#editor-fields').disabled = true; $('#save-product').textContent = 'Đang lưu…';
  try {
    const result = await api(editing ? `/api/admin/products/${draft.id}` : '/api/admin/products', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(body) });
    const index = items.findIndex(p => p.id === result.product.id);
    if (index < 0) items.unshift(result.product); else items[index] = result.product;
    dirty = false; editor.close(); renderProducts();
    try { localStorage.setItem('anh-store:catalog-revision', `${result.revision}:${Date.now()}`); } catch { /* Storefront also refreshes on focus. */ }
    toast(editing ? 'Đã cập nhật sản phẩm trên cửa hàng.' : 'Đã thêm sản phẩm mới.');
    $('#add-product').focus({ preventScroll: true });
  } catch (error) { $('#save-error').textContent = error.message; }
  finally { saving = false; $('#editor-fields').disabled = false; updateSaveState(); $('#save-product').textContent = editing ? 'Lưu thay đổi' : 'Thêm sản phẩm'; }
});
try {
  const status = await api('/api/admin/session');
  if (status.authenticated) await showDashboard(status.admin); else showAuth(status.needsSetup);
} catch {
  showAuth(false); $('#auth-error').textContent = 'Không kết nối được máy chủ. Hãy kiểm tra npm run dev rồi tải lại trang.';
}
