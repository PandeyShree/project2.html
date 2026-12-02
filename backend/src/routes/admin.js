const express = require('express');
const User = require('../models/User');
const Session = require('../models/Session');
const AuditLog = require('../models/AuditLog');
const AppError = require('../utils/AppError');
const audit = require('../utils/audit');
const { requireAuth, requireRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const v = require('../validators');

const router = express.Router();
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

router.use(requireAuth);

// Moderators and admins can list users (paginated + search)
router.get('/users', requireRole('admin', 'moderator'), wrap(async (req, res) => {
  const page = Math.max(+req.query.page || 1, 1);
  const limit = Math.min(Math.max(+req.query.limit || 20, 1), 100);
  const q = String(req.query.q || '').trim();
  const filter = q ? { $or: [{ email: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }, { name: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }] } : {};
  const [users, total] = await Promise.all([
    User.find(filter).sort('-createdAt').skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);
  res.json({ success: true, page, limit, total, users: users.map(u => ({ ...u.toPublic(), active: u.active })) });
}));

// Admin only: change role / enable-disable
router.patch('/users/:id', requireRole('admin'), validate(v.updateUser), wrap(async (req, res) => {
  if (String(req.user._id) === req.params.id) throw new AppError(400, 'You cannot modify your own account here');
  const user = await User.findById(req.params.id);
  if (!user) throw new AppError(404, 'User not found');
  Object.assign(user, req.body);
  user.tokenVersion += 1; // force re-auth so new role/status applies immediately
  await user.save({ validateModifiedOnly: true });
  if (req.body.active === false) await Session.deleteMany({ user: user._id });
  audit(req, 'admin_update_user', req.user._id, { target: user._id, changes: req.body });
  res.json({ success: true, user: user.toPublic() });
}));

router.get('/audit', requireRole('admin'), wrap(async (req, res) => {
  const limit = Math.min(+req.query.limit || 50, 200);
  const logs = await AuditLog.find().sort('-createdAt').limit(limit).populate('user', 'email');
  res.json({ success: true, logs });
}));

router.get('/stats', requireRole('admin'), wrap(async (req, res) => {
  const [users, active, sessions] = await Promise.all([
    User.countDocuments(), User.countDocuments({ active: true }), Session.countDocuments(),
  ]);
  res.json({ success: true, stats: { users, active, activeSessions: sessions } });
}));

module.exports = router;
