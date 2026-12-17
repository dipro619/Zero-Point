/* Login / Register. Node server thakle API use kore; GitHub Pages-e (static) browser-e demo account rakhe. */
// Show / hide password
function addEye(input) {
  const wrap = document.createElement('div'), b = document.createElement('button');
  wrap.style.position = 'relative';
  b.type = 'button'; b.textContent = '👁'; b.setAttribute('aria-label', 'Show password');
  b.style.cssText = 'position:absolute;right:6px;top:50%;transform:translateY(-50%);width:auto;margin:0;padding:4px 8px;border:0;background:none;color:inherit;cursor:pointer;opacity:.5';
  b.onclick = () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password'; b.style.opacity = show ? 1 : 0.5;
    b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  };
  input.before(wrap); wrap.append(input, b);
}

(function () {
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const set = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  const hash = async (s) => {
    if (!window.crypto?.subtle) return btoa(unescape(encodeURIComponent(s)));
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
  };

  async function localAuth(mode, d) {
    const users = get('zp_users', []);
    const email = d.email.toLowerCase(), pass = await hash(d.password);
    let u = users.find(x => x.email === email);
    if (mode === 'register') {
      if (u) throw new Error('An account with this email already exists');
      u = { name: d.name, email, pass };
      set('zp_users', [...users, u]);
    } else if (!u || u.pass !== pass) throw new Error(email === 'admin' ? 'Server is not running. Run npm start and open http://localhost:3000' : 'Wrong email or password');
    return { user: { name: u.name, email, role: 'user' } };
  }

  async function auth(mode, d) {
    let res;
    try {
      res = await fetch('/api/auth/' + mode, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
    } catch { return localAuth(mode, d); }
    if (!(res.headers.get('content-type') || '').includes('json')) return localAuth(mode, d);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Something went wrong');
    return body;
  }

  const box = document.createElement('div');
  box.className = 'auth-overlay';
  box.innerHTML = `<div class="auth-box" role="dialog" aria-modal="true">
    <button type="button" class="auth-x" aria-label="Close">&times;</button>
    <h3></h3>
    <p class="auth-who"></p>
    <form>
      <input name="name" placeholder="Your name" autocomplete="name">
      <input name="email" placeholder="Email or admin ID" required autocomplete="email">
      <input name="password" type="password" placeholder="Password (min 6)" required autocomplete="current-password">
      <p class="auth-err" aria-live="polite"></p>
      <button class="btn btn-gold"></button>
      <a href="#" class="auth-switch"></a>
    </form>
    <a href="admin/index.html" class="btn btn-gold auth-admin">Admin Panel</a>
    <button type="button" class="btn auth-out">Logout</button>
  </div>`;
  document.body.appendChild(box);

  const $ = s => box.querySelector(s);
  addEye($('[name=password]'));
  const form = $('form');
  let mode = 'login';

  function render() {
    const s = get('zp_session', null), reg = mode === 'register';
    $('h3').textContent = s ? 'My Account' : reg ? 'Create Account' : 'Login';
    $('.auth-who').textContent = s ? `${s.user.name} (${s.user.email})` : '';
    form.hidden = !!s;
    $('.auth-admin').hidden = s?.user.role !== 'admin';
    $('.auth-out').hidden = !s;
    form.elements.name.hidden = !reg;
    form.elements.name.required = reg;
    form.elements.email.type = reg ? 'email' : 'text';
    form.elements.password.minLength = reg ? 6 : 0;
    $('form .btn').textContent = reg ? 'Register' : 'Login';
    $('.auth-switch').textContent = reg ? 'Have an account? Login' : 'New? Create account';
    $('.auth-err').textContent = '';
    document.querySelectorAll('.drawer-account').forEach(a => a.textContent = s ? 'My Account' : 'Login');
    document.getElementById('accountIcon')?.setAttribute('class', (s ? 'fas' : 'far') + ' fa-user');
  }

  // Header icon ar mobile menu-te login button
  document.querySelector('.header-icons')?.insertAdjacentHTML('afterbegin', '<i class="far fa-user" id="accountIcon" role="button" tabindex="0" aria-label="Login / Account"></i>');
  document.getElementById('mobileDrawer')?.insertAdjacentHTML('beforeend', '<a href="#" class="drawer-account">Login</a>');

  const open = () => {
    mode = 'login'; form.reset(); render(); box.classList.add('open');
    document.getElementById('mobileDrawer')?.classList.remove('open');
    document.getElementById('drawerOverlay')?.classList.remove('active');
  };
  const close = () => box.classList.remove('open');

  document.addEventListener('click', e => {
    if (e.target.closest('#accountIcon, .drawer-account')) { e.preventDefault(); open(); }
    if (e.target === box || e.target.closest('.auth-x')) close();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter' && e.target.id === 'accountIcon') open();
  });
  $('.auth-switch').addEventListener('click', e => { e.preventDefault(); mode = mode === 'login' ? 'register' : 'login'; render(); });
  $('.auth-out').addEventListener('click', () => { localStorage.removeItem('zp_session'); render(); close(); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      set('zp_session', await auth(mode, Object.fromEntries(new FormData(form))));
      render(); close();
      const me = get('zp_session', null);
      if (me?.user.role === 'admin' && me.token) {
        sessionStorage.setItem('zpAdmin', me.token); // panel-e abar login lagbe na
        location.href = 'admin/index.html';
      }
    } catch (err) { $('.auth-err').textContent = err.message; }
  });
  const token = () => get('zp_session', null)?.token;
  window.zpApi = async (url, body) => {
    const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: body && JSON.stringify(body) });
    if (r.status === 401) { localStorage.removeItem('zp_session'); open(); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    return data;
  };
  // Login chara cart, wishlist, order bondho
  window.addEventListener('click', e => {
    if (token() || !e.target.closest('.quick-add, .heart, .fa-heart, .add-to-cart-btn, #cartIcon, #wishlistIcon, #pdCart, #pdBuy, #checkoutBtn')) return;
    e.preventDefault(); e.stopImmediatePropagation(); open();
  }, true);

  // Notifications
  document.head.insertAdjacentHTML('beforeend', '<style>.zp-pop{margin:auto;width:min(380px,92vw);max-height:80vh;border:0;border-radius:12px;padding:20px}.zp-pop input,.zp-pop textarea{width:100%;margin:8px 0;padding:10px;font-size:16px}.zp-pop li{list-style:none;padding:10px 0;border-bottom:1px solid #ddd}#bell{position:relative;cursor:pointer}#bell[data-n]::after{content:attr(data-n);position:absolute;top:-8px;right:-9px;background:#c00;color:#fff;font:11px sans-serif;border-radius:9px;padding:1px 5px}</style>');
  document.querySelector('.header-icons')?.insertAdjacentHTML('afterbegin', '<i class="far fa-bell" id="bell" role="button" tabindex="0" aria-label="Notifications"></i>');
  const bell = document.getElementById('bell');
  let notes = [];
  const key = () => 'zp_seen_' + get('zp_session', null)?.user.email;
  async function poll() {
    try { notes = token() ? await zpApi('/api/notifications') : []; } catch { return; }
    const n = notes.filter(x => x.ts > get(key(), 0)).length;
    if (n) bell?.setAttribute('data-n', n); else bell?.removeAttribute('data-n');
  }
  bell?.addEventListener('click', async () => {
    if (!token()) return open();
    await poll();
    const d = document.createElement('dialog');
    d.className = 'zp-pop';
    d.innerHTML = '<h3>Notifications</h3><ul></ul><form method="dialog"><button class="btn">Close</button></form>';
    d.querySelector('ul').append(...(notes.length ? notes : [{ text: 'No notifications yet' }]).map(x => Object.assign(document.createElement('li'), { textContent: x.text + (x.ts ? ' · ' + new Date(x.ts).toLocaleString() : '') })));
    d.onclose = () => d.remove();
    document.body.append(d); d.showModal();
    set(key(), Date.now()); bell.removeAttribute('data-n');
  });
  setTimeout(poll); setInterval(poll, 30000);
  render();
})();
