import { escapeHTML as esc } from './html.js';
export async function enhanceCheckout(form) {
  async function get(path) { const res = await fetch(path, { credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000) }); return res.ok ? res.json() : null; }
  const [config, result] = await Promise.all([get('/api/store/config').catch(()=>null),get('/api/account/profile').catch(()=>null)]);
  if (!form.isConnected) return;
  if(result?.profile && result.profile.id !== form.dataset.customerId) {
    form.reset();
    form.dataset.customerId = '';
    form.querySelector('#checkout-error').textContent = 'Tài khoản đã thay đổi. Vui lòng đóng và mở lại thanh toán.';
    return;
  }
  if(config?.demoMode){const notice=document.createElement('p');notice.className='deployment-notice';notice.textContent='Đây là đơn thử nghiệm, không thu tiền hoặc giao hàng. Chỉ nhập thông tin giả lập.';form.prepend(notice);form.querySelector('[type=submit]').textContent='Tạo đơn thử nghiệm';}
  if(config?.bankTransfer){
    const label=document.createElement('label');label.className='radio-label';
    label.innerHTML='<input type="radio" name="payment" value="bank_transfer">Chuyển khoản ngân hàng';form.querySelector('.payment-options').append(label);
  }
  if(result?.profile){
    const p=result.profile;
    if(!form.elements.name.value)form.elements.name.value=p.name;
    if(!form.elements.email.value)form.elements.email.value=p.email;
    if(!form.elements.phone.value)form.elements.phone.value=p.phone;
    if(!p.addresses.length){const notice=document.createElement('p');notice.className='small-note';notice.textContent='Địa chỉ giao hàng đầu tiên sẽ tự lưu vào tài khoản khi đặt hàng thành công để dùng cho lần sau. Bạn có thể sửa hoặc xóa trong Tài khoản.';form.elements.address.closest('label').after(notice);}
    if(p.addresses.length){
      const label=document.createElement('label');label.className='field';label.innerHTML=`Địa chỉ đã lưu<select name="savedAddress"><option value="">Nhập địa chỉ khác</option>${p.addresses.map(a=>`<option value="${a.id}">${esc(a.label)}${a.isDefault?' · Mặc định':''}</option>`).join('')}</select>`;form.prepend(label);
      const apply=id=>{const a=p.addresses.find(a=>a.id===id);if(a)for(const key of ['name','phone','address'])form.elements[key].value=a[key];};
      label.querySelector('select').addEventListener('change',e=>apply(e.target.value));
      const def=p.addresses.find(a=>a.isDefault);if(def&&!form.elements.address.value){label.querySelector('select').value=def.id;apply(def.id);}
    }
  }
}
export function bankInstructions(order){
  const b=order.bankTransfer;if(order.payment!=='bank_transfer'||!b||order.status==='cancelled'||order.returnRequest?.status==='received')return '';
  return `<div class="qr-notice"><strong>Thông tin chuyển khoản</strong><p>${esc(b.bank)}<br>Số tài khoản: <b>${esc(b.account)}</b><br>Chủ tài khoản: ${esc(b.holder)}<br>Nội dung: <b style="overflow-wrap:anywhere">${esc(order.id)}</b></p><p>Cửa hàng kiểm tra giao dịch và xác nhận đã nhận tiền. Đơn chưa được đánh dấu thanh toán chỉ vì bạn đã mở thông tin này.</p></div>`;
}
