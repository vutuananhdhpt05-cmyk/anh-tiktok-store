import { escapeHTML as esc } from './html.js';
export function initAccountExtras() {
  const $ = selector => document.querySelector(selector);
  const link = new URLSearchParams(location.hash.slice(1));
  const token = link.get('reset') || link.get('verify');
  const purpose = link.has('reset') ? 'reset' : 'verify';
  const adminRecovery = new URLSearchParams(location.search).get('recovery') === 'admin';
  let profile;
  async function api(path, body, method = body === undefined ? 'GET' : 'POST') {
    const response = await fetch(path, { method, credentials: 'same-origin', cache: 'no-store', headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Không thực hiện được thao tác.'); return data;
  }
  async function loadProfile() {
    const host = $('#account-tools'); host.innerHTML = '<p role="status">Đang tải hồ sơ…</p>';
    try {
      profile = (await api('/api/account/profile')).profile;
      if ($('#customer-profile').hidden) return;
      render();
    } catch { host.innerHTML = '<p role="alert">Chưa tải được hồ sơ. Hãy tải lại trang.</p>'; }
  }
  function render() {
    $('#account-tools').innerHTML = `<section class="account-section"><h2>Hồ sơ của tôi</h2><p class="field-hint">${profile.verified ? '✓ Email đã xác minh' : 'Email chưa xác minh'}</p>${profile.verified ? '' : '<button type="button" id="send-verification" class="button outline full">Gửi email xác minh</button>'}<form id="profile-form"><label class="field">Họ và tên<input name="name" value="${esc(profile.name)}" required minlength="2" maxlength="80" autocomplete="name"></label><label class="field">Số điện thoại<input name="phone" type="tel" value="${esc(profile.phone)}" autocomplete="tel" maxlength="18"></label><button class="button primary full">Lưu hồ sơ</button></form></section><section class="account-section"><h2>Sổ địa chỉ</h2><div class="saved-addresses">${profile.addresses.map(a => `<article><strong>${esc(a.label)}${a.isDefault ? ' · Mặc định' : ''}</strong><p>${esc(a.name)} · ${esc(a.phone)}</p><p>${esc(a.address)}</p><div><button type="button" data-edit-address="${a.id}">Sửa</button><button type="button" data-remove-address="${a.id}">Xóa</button></div></article>`).join('') || '<p>Chưa có địa chỉ đã lưu.</p>'}</div><form id="address-form"><h3 id="address-form-title">Thêm địa chỉ</h3><input type="hidden" name="id"><label class="field">Tên địa chỉ<input name="label" placeholder="Nhà riêng, công ty…" required maxlength="40"></label><label class="field">Người nhận<input name="name" required minlength="2" maxlength="80" autocomplete="shipping name"></label><label class="field">Số điện thoại<input name="phone" type="tel" required maxlength="18" autocomplete="shipping tel"></label><label class="field">Địa chỉ giao hàng<textarea name="address" required minlength="10" maxlength="300" autocomplete="shipping street-address"></textarea></label><label class="address-default"><input type="checkbox" name="isDefault">Đặt làm địa chỉ mặc định</label><button class="button primary full">Lưu địa chỉ</button><button type="button" class="button outline full" id="cancel-address">Nhập địa chỉ mới</button></form></section><p id="profile-result" role="status" class="field-hint"></p>`;
    const status = text => { $('#profile-result').textContent = text; };
    async function run(button, work, success) {
      button.disabled = true; status('Đang xử lý…');
      try { await work(); status(success); } catch (error) { status(error.message); } finally { if (button.isConnected) button.disabled = false; }
    }
    $('#send-verification')?.addEventListener('click', event => run(event.currentTarget, () => api('/api/account/verify-request', {}), 'Đã xếp lịch gửi email xác minh. Vui lòng kiểm tra hộp thư và thư rác.'));
    $('#profile-form').addEventListener('submit', event => {
      event.preventDefault(); const form = event.currentTarget;
      run(form.querySelector('button'), async () => { profile = (await api('/api/account/profile', Object.fromEntries(new FormData(form)))).profile; $('#customer-name').textContent = profile.name; $('#customer-avatar').textContent = profile.name.slice(0,1).toUpperCase(); }, 'Đã lưu hồ sơ.');
    });
    $('#address-form').addEventListener('submit', event => {
      event.preventDefault(); const form = event.currentTarget, values = Object.fromEntries(new FormData(form));
      run(form.querySelector('button'), async () => { profile = (await api('/api/account/addresses', { ...values, isDefault: form.elements.isDefault.checked })).profile; render(); }, 'Đã lưu địa chỉ.');
    });
    $('#cancel-address').addEventListener('click', () => { $('#address-form').reset(); $('#address-form').elements.id.value = ''; $('#address-form-title').textContent = 'Thêm địa chỉ'; });
    document.querySelectorAll('[data-edit-address]').forEach(button => button.addEventListener('click', () => {
      const address = profile.addresses.find(a => a.id === button.dataset.editAddress), form = $('#address-form');
      for (const key of ['id','label','name','phone','address']) form.elements[key].value = address[key]; form.elements.isDefault.checked = address.isDefault;
      $('#address-form-title').textContent = 'Sửa địa chỉ'; form.elements.label.focus();
    }));
    document.querySelectorAll('[data-remove-address]').forEach(button => button.addEventListener('click', () => {
      if (!confirm('Xóa địa chỉ đã lưu này?')) return;
      run(button, async () => { profile = (await api(`/api/account/addresses/${button.dataset.removeAddress}`, undefined, 'DELETE')).profile; render(); }, 'Đã xóa địa chỉ.');
    }));
  }
  function recover(mode = 'forgot') {
    $('#account-auth').hidden = true; $('#customer-profile').hidden = true; $('#account-recovery').hidden = false;
    $('#account-title').textContent = mode === 'verify' ? 'Xác minh email' : mode === 'reset' ? 'Đặt mật khẩu mới' : 'Quên mật khẩu';
    $('#account-description').textContent = adminRecovery ? 'Khôi phục tài khoản quản trị cửa hàng.' : 'Bảo vệ và khôi phục tài khoản của bạn.';
    history.replaceState(null, '', '/account');
    $('#account-recovery').innerHTML = `<form id="recovery-form">${mode === 'forgot' ? '<label class="field">Email đã đăng ký<input name="email" type="email" required maxlength="180" autocomplete="email"></label>' : mode === 'reset' ? '<label class="field">Mật khẩu mới<input name="password" type="password" required minlength="10" maxlength="128" autocomplete="new-password"></label><label class="field">Nhập lại mật khẩu<input name="confirm" type="password" required autocomplete="new-password"></label>' : '<p>Bấm xác nhận để hoàn tất xác minh email cho tài khoản của bạn.</p>'}<button class="button primary full" type="submit">${mode === 'forgot' ? 'Gửi liên kết khôi phục' : 'Xác nhận'}</button><p id="recovery-result" class="field-hint" role="status"></p></form><a href="${adminRecovery ? '/admin' : '/account'}" class="back-store">Quay về đăng nhập</a>`;
    $('#recovery-form').addEventListener('submit', async event => {
      event.preventDefault(); const form = event.currentTarget, button = form.querySelector('button'), values = Object.fromEntries(new FormData(form));
      if (mode === 'reset' && values.password !== values.confirm) { $('#recovery-result').textContent = 'Hai mật khẩu chưa trùng khớp.'; return; }
      button.disabled = true;
      try {
        const data = await api(mode === 'forgot' ? '/api/auth/forgot' : '/api/auth/complete', mode === 'forgot' ? { email: values.email, role: adminRecovery ? 'admin' : 'customer' } : { purpose: mode, token, password: values.password });
        $('#recovery-result').textContent = data.message || (mode === 'verify' ? 'Email đã được xác minh.' : 'Đã đổi mật khẩu. Bạn có thể đăng nhập lại.');
        form.reset(); if (mode !== 'forgot') button.hidden = true;
      } catch (error) { $('#recovery-result').textContent = error.message; }
      finally { button.disabled = false; }
    });
  }
  $('#forgot-password').addEventListener('click', () => recover());
  return { loadProfile, openLink() { if (token) recover(purpose); else if (adminRecovery) recover(); } };
}
