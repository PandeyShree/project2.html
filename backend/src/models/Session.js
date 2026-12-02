const mongoose = require('mongoose');

// One document per logged-in device. Only hashes of refresh tokens are stored.
const sessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true, required: true },
  tokenHash: { type: String, index: true, required: true },
  prevTokenHash: { type: String, index: true }, // for refresh-token reuse (theft) detection
  ip: String,
  userAgent: String,
  lastUsedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }, // Mongo TTL auto-cleanup
}, { timestamps: true });

module.exports = mongoose.model('Session', sessionSchema);
