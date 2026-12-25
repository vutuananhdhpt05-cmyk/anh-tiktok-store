import { escapeHTML as esc } from './html.js';
import { money } from './store.js';
export function initAdminReports({api, toast, orders}) {
  const $ = selector=>document.querySelector(selector);
  let timer, latest = null, previousReturns = 0, polling=false, generation=0;
  function today() { const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-'); }
  $('#report-to').value=today(); $('#report-from').value=today().slice(0,8)+'01';
  async function render() {
    const button=$('#report-load');button.disabled=true;$('#report-error').textContent='';
    const current=generation;
    try {
      const query=new URLSearchParams({from:$('#report-from').value,to:$('#report-to').value});
      const [r,c]=await Promise.all([api(`/api/admin/reports?${query}`),api('/api/admin/connections')]);
      if(current!==generation||$('#dashboard').hidden)return;
      $('#report-export').href=`/api/admin/reports.csv?${query}`;
      $('#report-metrics').innerHTML=[['Số đơn',r.totals.orders],['Đã giao',r.totals.delivered],['Đã hủy',r.totals.cancelled],['Giá trị đơn chưa hủy',money(r.totals.ordered)],['Đã thu',money(r.totals.collected)],['Đã hoàn',money(r.totals.refunded)],['Thu ròng',money(r.totals.net)],['Phí giao thực tế',money(r.totals.shippingCost)]].map(([title,value])=>`<article><span>${title}</span><strong>${value}</strong></article>`).join('');
      $('#report-bestsellers').innerHTML=r.bestsellers.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.quantity}</td><td>${money(p.subtotal)}</td></tr>`).join('')||'<tr><td colspan="3">Chưa có dữ liệu.</td></tr>';
      $('#report-stock').innerHTML=r.lowStock.map(p=>`<tr><td>${esc(p.name)}</td><td>${esc(p.color)} / ${esc(p.size)}</td><td class="stock-low">${p.quantity}</td></tr>`).join('')||'<tr><td colspan="3">Không có biến thể sắp hết.</td></tr>';
      $('#connection-status').textContent=`Email: ${c.email.configured?'Đã cấu hình':'Chưa cấu hình SMTP'} · Đang chờ: ${c.email.pending} · Gửi lỗi: ${c.email.failed}. Chuyển khoản: ${c.bankTransfer?'Đã cấu hình':'Chưa cấu hình ngân hàng'}. Môi trường: ${c.production?'Production':'Máy cục bộ'}.`;
    }catch(error){if(current===generation)$('#report-error').textContent=error.message;}finally{button.disabled=false;}
  }
  function activate(){
    $('#products-view').hidden=true;$('#orders-view').hidden=true;$('#reports-view').hidden=false;
    for(const id of ['products-nav','orders-nav','reports-nav'])$(`#${id}`).classList.toggle('selected',id==='reports-nav');
    $('#workspace-section').textContent='Báo cáo';history.replaceState(null,'','/admin#reports');render();
  }
  async function poll(){
    if(polling||document.hidden||$('#dashboard').hidden)return;polling=true;const current=generation;
    try{const result=await api('/api/admin/notifications');if(current!==generation)return;
      const count=result.newCount+(result.returnCount||0);$('#new-orders-count').textContent=count?String(count):'';
      $('#new-orders-count').title=`${result.newCount} đơn mới, ${result.returnCount||0} yêu cầu trả hàng`;
      if(latest!==null&&(result.returnCount||0)>previousReturns)toast('Có yêu cầu trả hàng mới. Mở mục Đơn hàng để xử lý.');
      previousReturns=result.returnCount||0;
      if(latest!==null&&result.latest&&result.latest!==latest){toast('Có đơn hàng mới. Mở mục Đơn hàng để xử lý.');if(!$('#orders-view').hidden&&!$('#order-detail').open)orders.refresh();}
      latest=result.latest;
    }catch{/* Authentication handler stops polling when session expires. */}finally{polling=false;}
  }
  $('#reports-nav').addEventListener('click',activate);$('#report-filter').addEventListener('submit',event=>{event.preventDefault();render();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&timer)poll();});
  return{activate,start(){clearInterval(timer);latest=null;poll();timer=setInterval(poll,20000);},stop(){generation++;clearInterval(timer);timer=null;latest=null;$('#new-orders-count').textContent='';$('#report-metrics').innerHTML='';}};
}
