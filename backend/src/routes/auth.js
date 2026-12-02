const express = require('express');
const env = require('../config/env');
const User = require('../models/User');
const Session = require('../models/Session');
const AppError = require('../utils/AppError');
const audit = require('../utils/audit');
const mailer = require('../utils/mailer');
const { sha256, randomToken, signAccess } = require('../utils/tokens');
const { requireAuth } = require('../middleware/auth');
const validate = require('../middleware/validate');
const limiters = require('../middleware/rateLimiters');
const v = require('../validators');

const router = express.Router();
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

const COOKIE = 'rt';
const cookieOpts = () => ({
  httpOnly: true, // JS cannot read it -> safe from XSS theft
  sameSite: 'strict', // CSRF protection
  secure: env.isProd,
  path: '/api/auth',
  maxAge: env.refreshDays * 86400000,
});

// Create a device session + refresh cookie, return a short-lived access token
async function issueSession(req, res, user) {
  const refresh = randomToken();
  await Session.create({
    user: user._id,
    tokenHash: sha256(refresh),
    ip: req.ip,
    userAgent: req.get('user-agent'),
    expiresAt: new Date(Date.now() + env.refreshDays * 86400000),
  });
  res.cookie(COOKIE, refresh, cookieOpts());
  return signAccess(user);
}

async function sendVerifyEmail(user) {
  const token = randomToken(24);
  user.verifyTokenHash = sha256(token);
  await user.save({ validateModifiedOnly: true });
  await mailer({ to: user.email, subject: 'Verify your email', text: `Verification token: ${token}` });
  return token;
}

// ---------- REGISTER ----------
router.post('/register', limiters.sensitive, validate(v.register), wrap(async (req, res) => {
  const { name, email, password } = req.body;
  if (await User.findOne({ email })) throw new AppError(409, 'Email already registered');
  const user = await User.create({ name, email, password, role: email === env.adminEmail ? 'admin' : 'user' });
  const verifyToken = await sendVerifyEmail(user);
  const accessToken = await issueSession(req, res, user);
  audit(req, 'register', user._id);
  res.status(201).json({
    success: true, message: 'Registered successfully', accessToken, user: user.toPublic(),
    ...(env.isProd ? {} : { devVerifyToken: verifyToken }),
  });
}));

// ---------- LOGIN ----------
router.post('/login', limiters.login, validate(v.login), wrap(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  if (!user) {
    audit(req, 'login_unknown_user', null, { email });
    throw new AppError(404, 'User not found');
  }
  if (!user.active) throw new AppError(403, 'Account is disabled');
  if (user.isLocked) {
    const mins = Math.ceil((user.lockUntil - Date.now()) / 60000);
    throw new AppError(423, `Account locked. Try again in ${mins} minute(s)`, { locked: true });
  }

  if (!(await user.comparePassword(password))) {
    const attemptsLeft = await user.registerFailure();
    audit(req, 'login_failed', user._id, { attemptsLeft });
    throw new AppError(401, 'Password is incorrect', { attemptsLeft });
  }

  await user.registerSuccess();
  const accessToken = await issueSession(req, res, user);
  audit(req, 'login_success', user._id);
  res.json({ success: true, message: 'Valid', accessToken, user: user.toPublic() });
}));

// ---------- REFRESH (rotation + reuse detection) ----------
router.post('/refresh', wrap(async (req, res) => {
  const token = req.cookies[COOKIE];
  if (!token) throw new AppError(401, 'No session');
  const hash = sha256(token);

  const session = await Session.findOne({ tokenHash: hash });
  if (!session) {
    // An already-rotated token was replayed => likely stolen. Kill everything for that user.
    const reused = await Session.findOne({ prevTokenHash: hash });
    if (reused) {
      await Session.deleteMany({ user: reused.user });
      await User.updateOne({ _id: reused.user }, { $inc: { tokenVersion: 1 } });
      audit(req, 'refresh_reuse_detected', reused.user);
    }
    res.clearCookie(COOKIE, { path: '/api/auth' });
    throw new AppError(401, 'Session invalid, please log in again');
  }

  const user = await User.findById(session.user);
  if (!user || !user.active) throw new AppError(401, 'Account unavailable');

  const next = randomToken();
  session.prevTokenHash = hash;
  session.tokenHash = sha256(next);
  session.lastUsedAt = new Date();
  session.expiresAt = new Date(Date.now() + env.refreshDays * 86400000);
  await session.save();
  res.cookie(COOKIE, next, cookieOpts());
  res.json({ success: true, accessToken: signAccess(user), user: user.toPublic() });
}));

// ---------- LOGOUT ----------
router.post('/logout', wrap(async (req, res) => {
  const token = req.cookies[COOKIE];
  if (token) await Session.deleteOne({ tokenHash: sha256(token) });
  res.clearCookie(COOKIE, { path: '/api/auth' });
  res.json({ success: true, message: 'Logged out' });
}));

router.post('/logout-all', requireAuth, wrap(async (req, res) => {
  await Session.deleteMany({ user: req.user._id });
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  res.clearCookie(COOKIE, { path: '/api/auth' });
  audit(req, 'logout_all', req.user._id);
  res.json({ success: true, message: 'Logged out of all devices' });
}));

// ---------- PROFILE / SESSIONS ----------
router.get('/me', requireAuth, (req, res) => res.json({ success: true, user: req.user.toPublic() }));

router.get('/sessions', requireAuth, wrap(async (req, res) => {
  const current = req.cookies[COOKIE] && sha256(req.cookies[COOKIE]);
  const list = await Session.find({ user: req.user._id }).sort('-lastUsedAt');
  res.json({
    success: true,
    sessions: list.map(s => ({
      id: s._id, ip: s.ip, userAgent: s.userAgent, lastUsedAt: s.lastUsedAt,
      createdAt: s.createdAt, current: s.tokenHash === current,
    })),
  });
}));

router.delete('/sessions/:id', requireAuth, wrap(async (req, res) => {
  const r = await Session.deleteOne({ _id: req.params.id, user: req.user._id });
  if (!r.deletedCount) throw new AppError(404, 'Session not found');
  res.json({ success: true, message: 'Session revoked' });
}));

// ---------- PASSWORD ----------
router.post('/change-password', requireAuth, limiters.sensitive, validate(v.changePassword), wrap(async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(req.body.currentPassword))) throw new AppError(401, 'Current password is incorrect');
  user.password = req.body.newPassword;
  await user.save();
  await Session.deleteMany({ user: user._id }); // sign out everywhere, then issue a fresh session
  const accessToken = await issueSession(req, res, user);
  audit(req, 'password_changed', user._id);
  res.json({ success: true, message: 'Password changed', accessToken });
}));

router.post('/forgot-password', limiters.sensitive, validate(v.forgot), wrap(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  let devToken;
  if (user && user.active) {
    const token = randomToken(24);
    user.resetTokenHash = sha256(token);
    user.resetTokenExpires = new Date(Date.now() + 30 * 60000);
    await user.save({ validateModifiedOnly: true });
    await mailer({ to: user.email, subject: 'Password reset', text: `Reset token (30 min): ${token}` });
    audit(req, 'password_reset_requested', user._id);
    devToken = token;
  }
  // Same response either way: do not reveal which emails exist
  res.json({ success: true, message: 'If that email exists, a reset link was sent', ...(!env.isProd && devToken ? { devResetToken: devToken } : {}) });
}));

router.post('/reset-password', limiters.sensitive, validate(v.reset), wrap(async (req, res) => {
  const user = await User.findOne({
    resetTokenHash: sha256(req.body.token),
    resetTokenExpires: { $gt: new Date() },
  }).select('+resetTokenHash +resetTokenExpires');
  if (!user) throw new AppError(400, 'Reset token is invalid or expired');
  user.password = req.body.password;
  user.resetTokenHash = undefined;
  user.resetTokenExpires = undefined;
  user.failedAttempts = 0;
  user.lockUntil = undefined;
  await user.save();
  await Session.deleteMany({ user: user._id });
  audit(req, 'password_reset_done', user._id);
  res.json({ success: true, message: 'Password reset. Please log in.' });
}));

// ---------- EMAIL VERIFY ----------
router.post('/verify-email', validate(v.verify), wrap(async (req, res) => {
  const user = await User.findOne({ verifyTokenHash: sha256(req.body.token) }).select('+verifyTokenHash');
  if (!user) throw new AppError(400, 'Verification token is invalid');
  user.emailVerified = true;
  user.verifyTokenHash = undefined;
  await user.save({ validateModifiedOnly: true });
  res.json({ success: true, message: 'Email verified' });
}));

module.exports = router;
