const AuditLog = require('../models/AuditLog');

// Fire-and-forget: audit failures must never break a request
module.exports = (req, action, userId, meta = {}) =>
  AuditLog.create({ action, user: userId, ip: req.ip, userAgent: req.get('user-agent'), meta }).catch(() => {});
