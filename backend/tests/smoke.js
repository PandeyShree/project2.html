// Run with the server started: node tests/smoke.js
const BASE = process.env.BASE || 'http://localhost:5000/api';
let cookie = '';
const call = async (path, { method = 'GET', body, token } = {}) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = r.headers.getSetCookie?.().find(c => c.startsWith('rt='));
  if (sc) cookie = sc.split(';')[0];
  return { status: r.status, ...(await r.json()) };
};
let fails = 0;
const check = (name, cond, extra) => { console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : JSON.stringify(extra)); if (!cond) fails++; };

(async () => {
  const email = `u${Date.now()}@test.com`, pw = 'Secret123';
  let r = await call('/auth/register', { method: 'POST', body: { name: 'T', email, password: 'weak' } });
  check('weak password rejected', r.status === 400, r);
  r = await call('/auth/register', { method: 'POST', body: { name: 'T', email, password: pw } });
  check('register', r.status === 201 && r.accessToken, r);
  r = await call('/auth/login', { method: 'POST', body: { email, password: 'Wrong123' } });
  check('wrong password -> "Password is incorrect"', r.status === 401 && r.message === 'Password is incorrect', r);
  r = await call('/auth/login', { method: 'POST', body: { email, password: pw } });
  check('right password -> "Valid"', r.status === 200 && r.message === 'Valid', r);
  const tok = r.accessToken;
  r = await call('/auth/me', { token: tok });
  check('/me with token', r.status === 200 && r.user.email === email, r);
  r = await call('/auth/me');
  check('/me without token = 401', r.status === 401, r);
  r = await call('/admin/users', { token: tok });
  check('normal user blocked from admin = 403', r.status === 403, r);
  r = await call('/auth/refresh', { method: 'POST' });
  check('refresh rotates', r.status === 200 && r.accessToken, r);
  r = await call('/auth/login', { method: 'POST', body: { email: 'nobody@test.com', password: pw } });
  check('unknown user', r.status === 404, r);
  r = await call('/auth/login', { method: 'POST', body: { email: { $gt: '' }, password: pw } });
  check('NoSQL injection rejected', r.status === 400, r);
  for (let i = 0; i < 5; i++) r = await call('/auth/login', { method: 'POST', body: { email, password: 'Bad12345' } });
  r = await call('/auth/login', { method: 'POST', body: { email, password: pw } });
  check('account locks after 5 failures', r.status === 423, r);
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})();
