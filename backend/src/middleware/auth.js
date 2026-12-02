const AppError = require('../utils/AppError');
const { verifyAccess } = require('../utils/tokens');
const User = require('../models/User');

const requireAuth = async (req, res, next) => {
  try {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) throw new AppError(401, 'Not authenticated');
    let payload;
    try { payload = verifyAccess(h.slice(7)); }
    catch { throw new AppError(401, 'Token invalid or expired', { code: 'TOKEN_EXPIRED' }); }
    const user = await User.findById(payload.sub);
    if (!user || !user.active) throw new AppError(401, 'Account unavailable');
    if (user.tokenVersion !== payload.tv) throw new AppError(401, 'Token revoked', { code: 'TOKEN_EXPIRED' });
    req.user = user;
    next();
  } catch (e) { next(e); }
};

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : next(new AppError(403, 'Forbidden: insufficient permissions'));

module.exports = { requireAuth, requireRole };
