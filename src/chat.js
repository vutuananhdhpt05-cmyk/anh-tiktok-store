const initialSuggestions = ['Tìm áo dưới 300k', 'Tư vấn size', 'Phí giao hàng', 'Đơn hàng của tôi'];
const greeting = 'Chào bạn! Mình là trợ lý tự động của Anh TikTok Store. Bạn đang tìm món đồ nào? Mình có thể gợi ý theo ngân sách, màu và size.';
const money = value => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);

export function initChat({ onProduct, onAction }) {
  const trigger = document.querySelector('#chat-trigger');
  if (!trigger) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'shop-chat';
  dialog.className = 'shop-chat';
  dialog.setAttribute('aria-labelledby', 'chat-title');
  dialog.innerHTML = `<header class="chat-header"><span class="chat-avatar" aria-hidden="true">at.</span><div><h2 id="chat-title">Bạn cần tìm gì?</h2><p>Trợ lý tự động · Anh TikTok Store</p></div><button type="button" class="chat-close" aria-label="Đóng chat">×</button></header><div class="chat-intro"><span>TƯ VẤN MUA SẮM</span><button type="button" id="chat-reset">Cuộc trò chuyện mới</button></div><div id="chat-messages" class="chat-messages" role="log" aria-label="Cuộc trò chuyện" aria-live="polite" aria-relevant="additions"></div><p id="chat-status" class="chat-status" role="status"></p><div id="chat-suggestions" class="chat-suggestions" aria-label="Câu hỏi gợi ý"></div><form id="chat-form" class="chat-form"><label for="chat-input" class="sr-only">Tin nhắn tư vấn</label><input id="chat-input" name="message" autocomplete="off" maxlength="600" placeholder="Ví dụ: áo nam dưới 300k" required><button type="submit" aria-label="Gửi tin nhắn">Gửi <span aria-hidden="true">↗</span></button></form><p class="chat-privacy">Không gửi mật khẩu, OTP hoặc thông tin thẻ.</p>`;
  document.body.append(dialog);
  const $ = selector => dialog.querySelector(selector);
  const log = $('#chat-messages'), input = $('#chat-input'), form = $('#chat-form'), status = $('#chat-status');
  let context = {}, controller, busy = false, generation = 0;
  function node(tag, text, className) { const el = document.createElement(tag); if (text) el.textContent = text; if (className) el.className = className; return el; }
  function scroll() { log.scrollTop = log.scrollHeight; }
  function addMessage(text, kind = 'bot') {
    const article = node('article', '', `chat-message chat-${kind}`);
    article.append(node('span', kind === 'user' ? 'Bạn' : 'Anh TikTok', 'chat-speaker'), node('p', text));
    log.append(article);
    while (log.children.length > 40) log.firstElementChild.remove();
    scroll(); return article;
  }
  function button(text, callback, parent) { const b = node('button', text); b.type = 'button'; b.addEventListener('click', callback); parent.append(b); return b; }
  function suggestions(items) {
    const target = $('#chat-suggestions'); target.replaceChildren();
    for (const text of items) button(text, () => send(text), target);
  }
  function setBusy(value) {
    busy = value; form.querySelector('button').disabled = value;
    $('#chat-suggestions').querySelectorAll('button').forEach(b => { b.disabled = value; });
    status.textContent = value ? 'Đang tìm thông tin cho bạn…' : '';
  }
  function close() { dialog.close(); trigger.setAttribute('aria-expanded', 'false'); }
  async function action(type, id, selection) {
    if (busy) return;
    try {
      if (type === 'product') {
        setBusy(true); await onProduct(id, selection); setBusy(false); close();
      } else { close(); onAction(type); }
    } catch { setBusy(false); status.textContent = 'Chưa mở được sản phẩm. Có thể mẫu đã ngừng bán hoặc kết nối bị gián đoạn. Hãy thử tìm lại.'; }
  }
  function renderReply(reply) {
    const article = addMessage(reply.text);
    for (const p of reply.products || []) {
      const card = node('div', '', 'chat-product');
      const image = node('img'); image.alt = ''; image.loading = 'lazy';
      const url = new URL(p.image, location.origin);
      if (url.origin === location.origin || url.protocol === 'https:') image.src = url.href;
      const details = node('div'); details.append(node('strong', p.name), node('b', money(p.price)), node('small', p.variants.length ? `Còn: ${p.variants.join(' · ')}` : 'Hiện đã hết hàng'));
      const actions = node('div', '', 'chat-product-actions');
      button('Xem sản phẩm', () => action('product', p.id, p.selection), actions);
      button('Hỏi về mẫu này', () => { if (!busy) send(p.name, { ...context, productId: p.id }); }, actions);
      details.append(actions); card.append(image, details); article.append(card);
    }
    if (reply.actions?.length) {
      const actions = node('div', '', 'chat-actions');
      for (const item of reply.actions) button(item.label, () => action(item.type), actions);
      article.append(actions);
    }
    suggestions(reply.suggestions || initialSuggestions); scroll();
  }
  async function send(text, selectedContext = context, retry = false) {
    if (busy || !text.trim() || text.length > 600) return;
    const run = generation;
    if (!retry) addMessage(text, 'user');
    input.value = ''; setBusy(true);
    const requestController = new AbortController(); controller = requestController;
    const timeout = setTimeout(() => requestController.abort(), 15000);
    try {
      const response = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text, context: selectedContext }), signal: requestController.signal });
      const reply = await response.json();
      if (run !== generation) return;
      if (!response.ok) throw new Error(reply.error || 'Chưa thể trả lời. Vui lòng thử lại.');
      context = reply.context || {}; renderReply(reply);
    } catch (error) {
      if (run !== generation) return;
      const article = addMessage(error.name === 'AbortError' || error instanceof TypeError ? 'Kết nối đang gián đoạn. Bạn có thể thử gửi lại câu hỏi.' : error.message);
      const retryButton = button('Thử lại', () => { if (!busy) { retryButton.remove(); send(text, selectedContext, true); } }, article);
    } finally { clearTimeout(timeout); if (run === generation) { setBusy(false); scroll(); } }
  }
  function reset() { generation++; controller?.abort(); context = {}; log.replaceChildren(); addMessage(greeting); suggestions(initialSuggestions); setBusy(false); input.value = ''; }
  trigger.addEventListener('click', () => { if (dialog.open) { close(); return; } dialog.showModal(); trigger.setAttribute('aria-expanded', 'true'); input.focus(); });
  $('.chat-close').addEventListener('click', close);
  dialog.addEventListener('close', () => trigger.setAttribute('aria-expanded', 'false'));
  dialog.addEventListener('click', event => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close(); } });
  $('#chat-reset').addEventListener('click', () => { reset(); input.focus(); });
  form.addEventListener('submit', event => { event.preventDefault(); send(input.value.trim()); });
  reset();
}
