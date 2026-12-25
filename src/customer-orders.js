import { escapeHTML as esc } from './html.js';
import { money } from './store.js';
import { orderStatuses } from './order-status.js';
import { bankInstructions } from './checkout-extras.js';

export function renderCustomerOrders(container) {
  const root = document.createElement('div'); container.replaceChildren(root);
  async function load(page = 1) {
    root.innerHTML = '<p role="status">Đang tải đơn hàng…</p>';
    try {
      const response = await fetch(`/api/orders?page=${page}`, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Không tải được đơn hàng.');
      if (!root.isConnected) return;
      root.innerHTML = `<p class="small-note" style="text-align:left;margin:0 0 20px">Đơn đã gửi đến cửa hàng. Khi đăng nhập, bạn xem được đơn đã đặt bằng tài khoản đó; đơn đặt không đăng nhập được theo dõi trên trình duyệt đã đặt.</p>${data.orders.length ? data.orders.map(o => `<article class="order-history-card"><header><strong style="overflow-wrap:anywhere">${esc(o.id)}</strong><time>${new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short' }).format(new Date(o.createdAt))}</time></header><span class="order-status">${orderStatuses[o.status]}</span><ul>${o.items.map(i => `<li>${esc(i.name)} — ${esc(i.colorName)} / ${esc(i.size)} × ${i.quantity}</li>`).join('')}</ul><div class="summary-line"><span>${o.payment === 'bank_transfer' ? 'Chuyển khoản' : 'Thanh toán khi nhận hàng'}</span><strong>${money(o.total)}</strong></div></article>`).join('') : '<div class="empty-state"><h3>Chưa có đơn hàng nào</h3><p>Đơn hàng sẽ xuất hiện tại đây sau khi đặt.</p></div>'}<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;margin-top:20px"><button class="button outline" data-previous ${page <= 1 ? 'disabled' : ''}>Trang trước</button><span>${page}/${data.pages}</span><button class="button outline" data-next ${page >= data.pages ? 'disabled' : ''}>Trang sau</button></div>`;
      root.querySelector('[data-previous]').addEventListener('click', () => load(page - 1));
      root.querySelector('[data-next]').addEventListener('click', () => load(page + 1));
      const returnLabels={requested:'Đang chờ cửa hàng duyệt trả hàng',approved:'Đã duyệt trả hàng, vui lòng làm theo hướng dẫn cửa hàng',rejected:'Cửa hàng đã từ chối yêu cầu trả hàng',received:'Cửa hàng đã nhận lại hàng'};
      root.querySelectorAll('.order-history-card').forEach((card,index)=>{
        const order=data.orders[index];
        card.insertAdjacentHTML('beforeend', `${order.shipment?`<p>Vận chuyển: ${esc(order.shipment.carrier)} · Mã: ${esc(order.shipment.trackingCode)}${order.shipment.trackingUrl?` · <a href="${esc(order.shipment.trackingUrl)}" target="_blank" rel="noopener noreferrer">Theo dõi vận đơn</a>`:''}</p>`:''}<p>Đã thu: ${money((order.payments||[]).reduce((n,p)=>n+p.amount,0))} · Đã hoàn: ${money((order.refunds||[]).reduce((n,p)=>n+p.amount,0))}</p>${bankInstructions(order)}${order.returnRequest?`<p><strong>${returnLabels[order.returnRequest.status]}</strong></p><p>${esc(order.returnRequest.response||'')}</p>`:''}<button type="button" class="button outline" data-reorder>Đặt lại đơn này</button>${order.status==='delivered'&&(!order.returnRequest||order.returnRequest.status==='rejected')?'<details class="customer-return"><summary>Yêu cầu trả toàn bộ đơn</summary><form><label class="field">Lý do trả hàng<textarea name="reason" required minlength="5" maxlength="500"></textarea></label><p class="small-note">Đây là yêu cầu trả toàn bộ sản phẩm của đơn. Cửa hàng sẽ duyệt và hướng dẫn gửi trả; chưa tự động hoàn tiền.</p><button class="button outline">Gửi yêu cầu</button><p role="status" class="form-error"></p></form></details>':''}`);
        card.querySelector('[data-reorder]').addEventListener('click',()=>document.dispatchEvent(new CustomEvent('store:reorder',{detail:order.items.map(({id,size,color,quantity})=>({id,size,color,quantity}))})));
        if (['new','confirmed'].includes(order.status)) {
          const button=document.createElement('button');button.type='button';button.className='button outline';button.dataset.cancelOrder='';button.textContent='Hủy đơn hàng';button.style.margin='12px 0 0 12px';
          const feedback=document.createElement('p');feedback.className='form-error';feedback.setAttribute('role','status');
          card.querySelector('[data-reorder]').after(button,feedback);
          button.addEventListener('click',async()=>{
            if(!confirm('Hủy đơn hàng này? Bạn có thể đặt lại sau khi hủy. Nếu đã thanh toán, cửa hàng sẽ xử lý hoàn tiền riêng.'))return;
            button.disabled=true;feedback.textContent='Đang hủy đơn…';
            try {
              const response=await fetch(`/api/orders/${order.id}/cancel`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:order.version}),signal:AbortSignal.timeout(20000)});
              const result=await response.json();
              if(!response.ok)throw new Error(result.error||'Không hủy được đơn hàng.');
              await load(page);
            } catch(error) {
              feedback.textContent=error instanceof TypeError||error.name==='TimeoutError'?'Chưa nhận được phản hồi. Hãy tải lại danh sách để kiểm tra trạng thái trước khi thử lại.':error.message;
              const retry=document.createElement('button');retry.type='button';retry.className='text-button';retry.textContent='Tải lại đơn hàng';retry.addEventListener('click',()=>load(page));feedback.append(' ',retry);
            } finally { if(button.isConnected)button.disabled=false; }
          });
        } else if(order.status==='cancelled') {
          const notice=document.createElement('p');notice.className='small-note';notice.textContent='Đơn đã hủy. Bấm “Đặt lại đơn này” để kiểm tra sản phẩm, giá và đặt đơn mới.';
          if((order.payments||[]).reduce((n,p)=>n+p.amount,0)>(order.refunds||[]).reduce((n,p)=>n+p.amount,0))notice.textContent+=' Đơn còn tiền đã thanh toán; cửa hàng cần xử lý hoàn tiền riêng.';
          card.querySelector('[data-reorder]').before(notice);
        }
        card.querySelector('.customer-return form')?.addEventListener('submit',async event=>{
          event.preventDefault();const form=event.currentTarget,button=form.querySelector('button');button.disabled=true;
          try{const res=await fetch(`/api/orders/${order.id}/return`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason:form.elements.reason.value,version:order.version}),signal:AbortSignal.timeout(20000)});const data=await res.json();if(!res.ok)throw new Error(data.error);await load(page);}
          catch(error){form.querySelector('[role=status]').textContent=error.message||'Chưa gửi được yêu cầu.';}finally{if(button.isConnected)button.disabled=false;}
        });
      });
    } catch {
      if (!root.isConnected) return;
      root.innerHTML = '<p role="alert">Không tải được đơn hàng. Vui lòng kiểm tra kết nối.</p><button class="button outline" data-retry>Thử lại</button>';
      root.querySelector('[data-retry]').addEventListener('click', () => load(page));
    }
  }
  load();
}
