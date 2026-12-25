// Recheck the customer session for every purchase action, including after logout in another tab.
export async function requireCustomer(notify, button) {
  if (button?.dataset.checkingSession === 'true') return false;
  if (button) { button.dataset.checkingSession = 'true'; button.disabled = true; }
  try {
    const response = await fetch('/api/account/session', {
      credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('Session unavailable');
    const session = await response.json();
    if (session.authenticated === true && session.customer?.id) return session.customer;
    location.assign('/account?next=shopping');
    return false;
  } catch {
    notify('Chưa kiểm tra được đăng nhập. Vui lòng kiểm tra kết nối và thử lại.');
    return false;
  } finally {
    if (button) { delete button.dataset.checkingSession; button.disabled = false; }
  }
}
