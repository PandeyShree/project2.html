const API = location.protocol === 'file:' ? 'http://localhost:5000' : '';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let accessToken = null;          // memory only — never stored in localStorage
let mode = 'login';

/* ---------- theme ---------- */
const applyTheme = t => { document.documentElement.dataset.theme = t; $('theme').textContent = t === 'light' ? '☀️' : '🌙'; try { localStorage.setItem('theme', t); } catch {} };
let saved = null; try { saved = localStorage.getItem('theme'); } catch {}
applyTheme(saved || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
$('theme').onclick = () => applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');

/* ---------- helpers ---------- */
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600); }
function say(text, good) { const m = $('msg'); m.textContent = text || ''; m.className = 'msg ' + (text ? 'show ' + (good ? 'ok' : 'err') : ''); }
function busy(btn, on, label) {
  btn.disabled = on;
  btn.innerHTML = on ? '<span class="spin"></span><span>Please wait…</span>' : `<span>${label}</span>`;
}
async function api(path, { method = 'GET', body, auth = true, retry = true } = {}) {
  const res = await fetch(API + '/api' + path, {
    method, credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(auth && accessToken ? { Authorization: 'Bearer ' + accessToken } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && auth && retry && path !== '/auth/refresh' && await refresh()) return api(path, { method, body, auth, retry: false });
  return { ok: res.ok, status: res.status, ...data };
}
async function refresh() {
  try {
    const r = await api('/auth/refresh', { method: 'POST', auth: false, retry: false });
    if (r.ok) { accessToken = r.accessToken; return true; }
  } catch {}
  accessToken = null; return false;
}
function strength(pw) {
  let s = 0;
  if (pw.length >= 8) s++; if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(s, 4);
}
function drawMeter(bar, pw, hint) {
  const s = pw ? strength(pw) : 0, c = ['#fb7185', '#fb7185', '#fbbf24', '#34d399', '#22d3ee'][s], l = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][s];
  bar.style.width = (pw ? (s + 1) * 20 : 0) + '%'; bar.style.background = c;
  if (hint) hint.textContent = pw ? `${l} — use 8+ chars with upper, lower & a number` : '';
}

/* ---------- auth form ---------- */
const MODES = {
  login:    { title: 'Welcome back', sub: 'Sign in to continue to your account.', btn: 'Sign in', a: 'Create an account', b: 'Forgot password?' },
  register: { title: 'Create account', sub: 'Join in seconds — your data stays protected.', btn: 'Create account', a: 'I already have an account', b: '' },
  forgot:   { title: 'Forgot password', sub: "Enter your email and we'll send a reset token.", btn: 'Send reset token', a: 'Back to sign in', b: '' },
  reset:    { title: 'Reset password', sub: 'Paste your token and choose a new password.', btn: 'Reset password', a: 'Back to sign in', b: '' },
};
function setMode(m) {
  mode = m; const c = MODES[m];
  $('title').textContent = c.title; $('sub').textContent = c.sub; $('submitText').textContent = c.btn;
  $('linkA').textContent = c.a; $('linkB').textContent = c.b; $('linkB').classList.toggle('hide', !c.b);
  $('fName').classList.toggle('hide', m !== 'register');
  $('fToken').classList.toggle('hide', m !== 'reset');
  $('fPass').classList.toggle('hide', m === 'forgot');
  $('fEmail').classList.toggle('hide', m === 'reset');
  $('strengthBox').classList.toggle('hide', !(m === 'register' || m === 'reset'));
  $('password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  $('pwLabel').textContent = m === 'reset' ? 'New password' : 'Password';
  say(''); drawMeter($('meterBar'), $('password').value, $('meterHint'));
}
$('linkA').onclick = () => setMode(mode === 'login' ? 'register' : 'login');
$('linkB').onclick = () => setMode('forgot');
$('eye').onclick = () => { const p = $('password'); const show = p.type === 'password'; p.type = show ? 'text' : 'password'; $('eye').textContent = show ? 'Hide' : 'Show'; };
$('password').oninput = () => drawMeter($('meterBar'), $('password').value, $('meterHint'));
$('newPw').oninput = () => drawMeter($('meter2'), $('newPw').value);

$('authForm').onsubmit = async e => {
  e.preventDefault();
  const email = $('email').value.trim(), password = $('password').value;
  if (mode !== 'reset' && !email) return say('Please enter your email');
  if (mode !== 'forgot' && !password) return say('Please enter your password');
  const map = {
    login: ['/auth/login', { email, password }],
    register: ['/auth/register', { name: $('name').value, email, password }],
    forgot: ['/auth/forgot-password', { email }],
    reset: ['/auth/reset-password', { token: $('token').value.trim(), password }],
  };
  const [path, body] = map[mode];
  busy($('submit'), true);
  let r;
  try { r = await api(path, { method: 'POST', body, auth: false }); }
  catch { busy($('submit'), false, MODES[mode].btn); return say('Cannot reach the server. Is the backend running at localhost:5000?'); }
  busy($('submit'), false, MODES[mode].btn);

  let text = r.message || 'Something went wrong';
  if (r.attemptsLeft !== undefined) text += ` (${r.attemptsLeft} attempt${r.attemptsLeft === 1 ? '' : 's'} left)`;
  if (!r.ok) return say(text);

  if (r.accessToken) { accessToken = r.accessToken; say(text, true); setTimeout(() => showDash(r.user), 450); }
  else if (mode === 'forgot') { if (r.devResetToken) $('token').value = r.devResetToken; setMode('reset'); say(r.message, true); }
  else if (mode === 'reset') { setMode('login'); say('Password updated — please sign in.', true); }
};

/* ---------- dashboard ---------- */
const fmtDate = d => d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
function selectTab(t) {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  document.querySelectorAll('[data-p]').forEach(p => p.classList.toggle('hide', p.dataset.p !== t));
}
$('tabs').onclick = e => { if (e.target.dataset.t) selectTab(e.target.dataset.t); };

async function showDash(user) {
  if (!user) { const me = await api('/auth/me'); if (!me.ok) return; user = me.user; }
  $('authForm').classList.add('hide'); $('dash').classList.remove('hide');
  $('avatar').textContent = (user.name || user.email)[0].toUpperCase();
  $('uName').textContent = user.name; $('uRole').textContent = user.role; $('uEmail').textContent = user.email;
  const v = $('uVerified'); v.textContent = user.emailVerified ? 'verified' : 'unverified'; v.className = 'badge ' + (user.emailVerified ? 'ok' : 'warn');
  $('sSince').textContent = fmtDate(user.createdAt); $('sLast').textContent = fmtDate(user.lastLoginAt);
  const isStaff = user.role !== 'user';
  document.querySelector('[data-t="admin"]').classList.toggle('hide', !isStaff);
  selectTab('overview'); loadSessions();
  if (isStaff) loadAdmin(user.role === 'admin');
}
async function loadSessions() {
  const r = await api('/auth/sessions'); const box = $('sessions'); box.innerHTML = '';
  const list = r.sessions || []; $('sDevices').textContent = list.length;
  list.forEach(s => {
    const d = document.createElement('div'); d.className = 'item';
    d.innerHTML = `<div>${s.current ? '🟢 This device' : '💻 Device'}<small>${esc((s.userAgent || 'unknown').slice(0, 46))}</small><small>${esc(s.ip || '')} · ${new Date(s.lastUsedAt).toLocaleString()}</small></div>`;
    if (!s.current) { const b = document.createElement('button'); b.className = 'btn ghost sm'; b.textContent = 'Revoke';
      b.onclick = async () => { await api('/auth/sessions/' + s.id, { method: 'DELETE' }); toast('Device signed out'); loadSessions(); }; d.append(b); }
    box.append(d);
  });
}
async function loadAdmin(isAdmin) {
  if (isAdmin) {
    const s = await api('/admin/stats');
    if (s.ok) $('adminStats').innerHTML = `<div class="stat"><b>${s.stats.users}</b><span>Users</span></div><div class="stat"><b>${s.stats.active}</b><span>Active</span></div><div class="stat"><b>${s.stats.activeSessions}</b><span>Sessions</span></div>`;
  }
  const r = await api('/admin/users'); const box = $('users'); box.innerHTML = '';
  (r.users || []).forEach(u => {
    const d = document.createElement('div'); d.className = 'item';
    d.innerHTML = `<div>${esc(u.name)} <span class="badge">${esc(u.role)}</span><small>${esc(u.email)}${u.active ? '' : ' · disabled'}</small></div>`;
    if (isAdmin) { const b = document.createElement('button'); b.className = 'btn ghost sm'; b.textContent = u.active ? 'Disable' : 'Enable';
      b.onclick = async () => { const x = await api('/admin/users/' + u.id, { method: 'PATCH', body: { active: !u.active } }); toast(x.ok ? 'Updated' : x.message); loadAdmin(true); }; d.append(b); }
    box.append(d);
  });
}
$('chg').onclick = async () => {
  const btn = $('chg'); busy(btn, true);
  const r = await api('/auth/change-password', { method: 'POST', body: { currentPassword: $('curPw').value, newPassword: $('newPw').value } });
  busy(btn, false, 'Change password');
  if (r.accessToken) accessToken = r.accessToken;
  toast(r.message || 'Error');
  if (r.ok) { $('curPw').value = $('newPw').value = ''; drawMeter($('meter2'), ''); loadSessions(); }
};
function backToLogin(m) {
  accessToken = null; $('dash').classList.add('hide'); $('authForm').classList.remove('hide');
  $('password').value = ''; setMode('login'); if (m) say(m, true);
}
$('logout').onclick = async () => { await api('/auth/logout', { method: 'POST', auth: false }); backToLogin('You have been signed out.'); };
$('logoutAll').onclick = async () => { await api('/auth/logout-all', { method: 'POST' }); backToLogin('Signed out of all devices.'); };

/* ---------- boot: auto sign-in from refresh cookie ---------- */
setMode('login');
(async () => { try { if (await refresh()) showDash(); } catch {} })();

/* ---------- backend connection status ---------- */
async function ping() {
  const el = $('status');
  try { const r = await fetch(API + '/health'); const d = await r.json();
    el.innerHTML = d.ok ? '<span style="color:var(--ok)">●</span> Backend connected' : '<span style="color:var(--err)">●</span> Backend error';
  } catch { el.innerHTML = '<span style="color:var(--err)">●</span> Backend offline — run start.bat'; }
}
ping(); setInterval(ping, 15000);
