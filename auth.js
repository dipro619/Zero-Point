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
  render();
})();
