const mongoose = require('mongoose');

const auditSchema = new mongoose.Schema({
  action: { type: String, index: true, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  ip: String,
  userAgent: String,
  meta: Object,
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 90 }, // keep 90 days
});

module.exports = mongoose.model('AuditLog', auditSchema);
