const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const env = require('../config/env');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ['user', 'moderator', 'admin'], default: 'user' },
    active: { type: Boolean, default: true },
    emailVerified: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 }, // bump to invalidate every access token
    failedAttempts: { type: Number, default: 0 },
    lockUntil: Date,
    lastLoginAt: Date,
    verifyTokenHash: { type: String, select: false },
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  this.tokenVersion += 1; // password change logs out old access tokens
  next();
});

userSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.virtual('isLocked').get(function () {
  return !!(this.lockUntil && this.lockUntil > Date.now());
});

// Failed-attempt counter with temporary lock. Returns attempts left.
userSchema.methods.registerFailure = async function () {
  if (this.lockUntil && this.lockUntil <= Date.now()) {
    this.failedAttempts = 0;
    this.lockUntil = undefined;
  }
  this.failedAttempts += 1;
  if (this.failedAttempts >= env.maxAttempts) this.lockUntil = new Date(Date.now() + env.lockMinutes * 60000);
  await this.save({ validateModifiedOnly: true });
  return Math.max(env.maxAttempts - this.failedAttempts, 0);
};

userSchema.methods.registerSuccess = async function () {
  this.failedAttempts = 0;
  this.lockUntil = undefined;
  this.lastLoginAt = new Date();
  await this.save({ validateModifiedOnly: true });
};

userSchema.methods.toPublic = function () {
  return {
    id: this._id, name: this.name, email: this.email, role: this.role,
    emailVerified: this.emailVerified, lastLoginAt: this.lastLoginAt, createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
