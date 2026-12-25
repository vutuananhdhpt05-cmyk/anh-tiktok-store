import { initAccountExtras } from './account-extras.js';
const $ = selector => document.querySelector(selector);
const extras = initAccountExtras();
const form = $('#customer-form');
let registering = new URLSearchParams(location.search).get('mode') === 'register';
const returnToShopping = new URLSearchParams(location.search).get('next') === 'shopping';
let busy = false;

async function request(route, body) {
  const response = await fetch(`/api/account/${route}`, {
    method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Không thể thực hiện thao tác. Vui lòng thử lại.');
  return data;
}
function resetPasswordVisibility() {
  form.elements.password.type = 'password';
  $('#customer-toggle').textContent = 'Hiện';
  $('#customer-toggle').setAttribute('aria-label', 'Hiện mật khẩu');
  $('#customer-toggle').setAttribute('aria-pressed', 'false');
}
function setBusy(value) {
  busy = value;
  $('#account-fields').disabled = value;
  for (const id of ['login-tab', 'register-tab', 'account-switch']) $(`#${id}`).disabled = value;
  form.setAttribute('aria-busy', String(value));
  $('#customer-submit').textContent = value ? 'Đang xử lý…' : registering ? 'Tạo tài khoản' : 'Đăng nhập';
}
function setMode(register, focus = false) {
  if (busy) return;
  registering = register;
  $('#account-auth').hidden = false; $('#customer-profile').hidden = true;
  $('#account-title').textContent = register ? 'Tạo tài khoản của bạn' : 'Chào mừng bạn trở lại';
  $('#account-description').textContent = register ? 'Đăng ký để cùng Anh TikTok Store khám phá phong cách của bạn.' : 'Đăng nhập tài khoản để tiếp tục mua sắm cùng chúng tôi.';
  $('#customer-name-field').hidden = !register; $('#customer-confirm-field').hidden = !register;
  form.elements.name.disabled = !register; form.elements.name.required = register;
  form.elements.confirm.disabled = !register; form.elements.confirm.required = register;
  form.elements.password.minLength = register ? 10 : 1;
  form.elements.password.autocomplete = register ? 'new-password' : 'current-password';
  form.elements.password.value = ''; form.elements.confirm.value = '';
  resetPasswordVisibility();
  $('#password-hint').hidden = !register;
  $('#customer-error').textContent = '';
  $('#login-tab').toggleAttribute('aria-current', !register);
  $('#register-tab').toggleAttribute('aria-current', register);
  (register ? $('#register-tab') : $('#login-tab')).setAttribute('aria-current', 'page');
  $('#customer-submit').textContent = register ? 'Tạo tài khoản' : 'Đăng nhập';
  $('#account-switch-label').textContent = register ? 'Bạn đã có tài khoản?' : 'Bạn chưa có tài khoản?';
  $('#account-switch').textContent = register ? 'Đăng nhập ngay' : 'Đăng ký ngay';
  const query = new URLSearchParams();
  if (register) query.set('mode', 'register');
  if (returnToShopping) query.set('next', 'shopping');
  history.replaceState(null, '', '/account' + (query.size ? `?${query}` : ''));
  if (focus) (register ? form.elements.name : form.elements.email).focus();
}
function showProfile(customer) {
  // Visiting the account must preserve an unresolved order's retry key.
  // Checkout scopes that key to the customer and clears it after confirmation.
  if (returnToShopping) { location.assign('/#products'); return; }
  form.reset(); resetPasswordVisibility();
  $('#account-auth').hidden = true; $('#customer-profile').hidden = false;
  $('#account-status').hidden = true; $('#logout-error').textContent = '';
  $('#account-title').textContent = 'Tài khoản của bạn';
  $('#account-description').textContent = 'Chào mừng bạn đến với Anh TikTok Store.';
  $('#customer-name').textContent = customer.name; $('#customer-email').textContent = customer.email;
  $('#customer-avatar').textContent = customer.name.slice(0, 1).toUpperCase();
  history.replaceState(null, '', '/account');
  extras.loadProfile();
}
$('#login-tab').addEventListener('click', () => setMode(false, true));
$('#register-tab').addEventListener('click', () => setMode(true, true));
$('#account-switch').addEventListener('click', () => setMode(!registering, true));
$('#customer-toggle').addEventListener('click', () => {
  const visible = form.elements.password.type === 'password';
  form.elements.password.type = visible ? 'text' : 'password';
  $('#customer-toggle').textContent = visible ? 'Ẩn' : 'Hiện';
  $('#customer-toggle').setAttribute('aria-label', visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
  $('#customer-toggle').setAttribute('aria-pressed', String(visible));
});
form.addEventListener('submit', async event => {
  event.preventDefault(); if (busy) return;
  $('#customer-error').textContent = '';
  const values = Object.fromEntries(new FormData(form));
  if (registering && values.password !== values.confirm) {
    $('#customer-error').textContent = 'Hai mật khẩu chưa trùng khớp.'; form.elements.confirm.focus(); return;
  }
  const register = registering; setBusy(true);
  try {
    const result = await request(register ? 'register' : 'login', { name: values.name, email: values.email, password: values.password });
    showProfile(result.customer);
  } catch (error) {
    $('#customer-error').textContent = error instanceof TypeError || error.name === 'TimeoutError' ? 'Không kết nối được cửa hàng. Vui lòng thử lại.' : error.message;
  } finally { setBusy(false); }
});
$('#customer-logout').addEventListener('click', async () => {
  $('#customer-logout').disabled = true; $('#logout-error').textContent = '';
  try { await request('logout', {}); setMode(false, true); }
  catch { $('#logout-error').textContent = 'Chưa đăng xuất được. Vui lòng thử lại.'; }
  finally { $('#customer-logout').disabled = false; }
});
setMode(registering); setBusy(true);
try {
  const result = await request('session');
  if (result.authenticated) showProfile(result.customer);
} catch {
  $('#customer-error').textContent = 'Không kết nối được cửa hàng. Vui lòng thử lại.';
} finally { $('#account-status').hidden = true; setBusy(false); }
extras.openLink();
