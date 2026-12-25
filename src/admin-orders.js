import { escapeHTML as esc } from './html.js';
import { money } from './store.js';
import { orderStatuses, orderTransitions } from './order-status.js';
import { mountOrderOperations } from './admin-order-operations.js';

export function initAdminOrders({ api, refreshProducts }) {
  const $ = selector => document.querySelector(selector);
  const dialog = $('#order-detail');
  let orders = [], page = 1, pages = 1, sequence = 0, debounce, returnFocus;
  const date = value => new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  async function refresh() {
    const current = ++sequence;
    $('#refresh-orders').disabled = true; $('#orders-error').textContent = '';
    try {
      const query = new URLSearchParams({ page, status: $('#order-filter').value, q: $('#order-search').value });
      const result = await api(`/api/admin/orders?${query}`);
      if (current !== sequence) return;
      orders = result.orders; pages = result.pages;
      if (page > pages) { page = pages; await refresh(); return; }
      $('#orders-table').innerHTML = orders.map(o => `<tr><td><strong>${esc(o.id)}</strong><small>${date(o.createdAt)}</small></td><td><strong>${esc(o.customer.name)}</strong><small>${esc(o.customer.phone)}</small></td><td>${o.count} sản phẩm<small>${esc(o.items[0]?.name || '')}${o.items.length > 1 ? '…' : ''}</small></td><td><strong>${money(o.total)}</strong><small>${o.payment === 'bank_transfer' ? 'Chuyển khoản' : 'COD'}</small></td><td><span class="status order-status-${o.status}">${orderStatuses[o.status]}</span>${o.returnRequest?.status === 'requested' ? '<small class="stock-low">Có yêu cầu trả hàng</small>' : ''}</td><td><button class="edit-button" data-order="${esc(o.id)}">Xem đơn</button></td></tr>`).join('');
      $('#orders-empty').hidden = orders.length > 0;
      $('#orders-summary').textContent = `${result.total} đơn hàng · Trang ${page}/${pages}`;
      $('#orders-prev').disabled = page <= 1; $('#orders-next').disabled = page >= pages;
    } catch (error) { if (current === sequence) $('#orders-error').textContent = error.message; }
    finally { if (current === sequence) $('#refresh-orders').disabled = false; }
  }
  function activate(showOrders) {
    $('#reports-view').hidden = true; $('#reports-nav').classList.remove('selected');
    $('#products-view').hidden = showOrders; $('#orders-view').hidden = !showOrders;
    $('#products-nav').classList.toggle('selected', !showOrders); $('#orders-nav').classList.toggle('selected', showOrders);
    $('#workspace-section').textContent = showOrders ? 'Đơn hàng' : 'Sản phẩm';
    if (showOrders) { history.replaceState(null, '', '/admin#orders'); refresh(); }
    else history.replaceState(null, '', '/admin');
  }
  function detail(order) {
    const choices = orderTransitions[order.status];
    $('#order-detail-content').innerHTML = `<div class="order-detail-body"><div class="order-detail-heading"><strong>${esc(order.id)}</strong><span class="status order-status-${order.status}">${orderStatuses[order.status]}</span><span>${date(order.createdAt)}</span></div><div class="order-address"><h3>Thông tin giao hàng</h3><strong>${esc(order.customer.name)}</strong><a href="tel:${esc(order.customer.phone)}">${esc(order.customer.phone)}</a><p>${esc(order.customer.address)}</p>${order.customer.note ? `<p><b>Ghi chú:</b> ${esc(order.customer.note)}</p>` : ''}</div><div class="table-scroll"><table><thead><tr><th>Sản phẩm</th><th>Đơn giá</th><th>Số lượng</th><th>Thành tiền</th></tr></thead><tbody>${order.items.map(i => `<tr><td><strong>${esc(i.name)}</strong><small>${esc(i.colorName)} / ${esc(i.size)}</small></td><td>${money(i.price)}</td><td>${i.quantity}</td><td>${money(i.price * i.quantity)}</td></tr>`).join('')}</tbody></table></div><dl class="order-totals"><div><dt>Tạm tính</dt><dd>${money(order.subtotal)}</dd></div><div><dt>Giảm giá${order.coupon ? ` (${esc(order.coupon)})` : ''}</dt><dd>−${money(order.discount)}</dd></div><div><dt>Phí vận chuyển</dt><dd>${money(order.shipping)}</dd></div><div><dt>Tổng tiền · ${order.payment === 'bank_transfer' ? 'Chuyển khoản' : 'COD'}</dt><dd><strong>${money(order.total)}</strong></dd></div></dl>${choices.length ? `<form id="order-status-form"><label class="field">Cập nhật trạng thái<select name="status">${choices.map(s => `<option value="${s}">${orderStatuses[s]}${s === 'cancelled' ? ' (hoàn lại tồn kho)' : ''}</option>`).join('')}</select></label><button class="button primary" type="submit">Lưu trạng thái</button></form>` : '<p class="field-hint">Đơn hàng đã kết thúc xử lý.</p>'}<p class="error" id="order-update-error" role="alert"></p></div>`;
    mountOrderOperations(order, $('#order-detail-content .order-detail-body'), { api, saved: async result => { if (!dialog.open) return; detail(result.order); await Promise.all([refresh(), refreshProducts()]); } });
    $('#order-status-form')?.addEventListener('submit', async event => {
      event.preventDefault(); const form = event.currentTarget, button = form.querySelector('button');
      button.disabled = true; $('#order-update-error').textContent = '';
      try {
        const result = await api(`/api/admin/orders/${order.id}`, { method: 'PATCH', body: JSON.stringify({ status: form.elements.status.value, version: order.version }) });
        if (!dialog.open) return;
        detail(result.order); await Promise.all([refresh(), refreshProducts()]);
        try { localStorage.setItem('anh-store:catalog-revision', String(result.revision)); } catch { /* Optional cross-tab refresh. */ }
      } catch (error) { if (dialog.open) $('#order-update-error').textContent = error.message; }
      finally { if (button.isConnected) button.disabled = false; }
    });
  }
  $('#orders-nav').addEventListener('click', () => activate(true));
  $('#products-nav').addEventListener('click', () => { activate(false); refreshProducts(); });
  $('#refresh-orders').addEventListener('click', refresh);
  $('#order-filter').addEventListener('change', () => { page = 1; refresh(); });
  $('#order-search').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(() => { page = 1; refresh(); }, 250); });
  $('#orders-prev').addEventListener('click', () => { if (page > 1) { page--; refresh(); } });
  $('#orders-next').addEventListener('click', () => { if (page < pages) { page++; refresh(); } });
  $('#orders-table').addEventListener('click', event => {
    const button = event.target.closest('[data-order]'); if (!button) return;
    const order = orders.find(o => o.id === button.dataset.order); if (!order) return;
    returnFocus = button; detail(order); dialog.showModal();
  });
  $('#close-order-detail').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (returnFocus?.isConnected) returnFocus.focus(); });
  return { activate, refresh, clear() { sequence++; clearTimeout(debounce); orders = []; page = 1; if (dialog.open) dialog.close(); $('#orders-table').innerHTML = ''; $('#order-detail-content').innerHTML = ''; } };
}
