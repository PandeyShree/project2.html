const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
const randomToken = (bytes = 48) => crypto.randomBytes(bytes).toString('hex');

const signAccess = user =>
  jwt.sign({ sub: String(user._id), role: user.role, tv: user.tokenVersion }, env.jwtSecret, {
    expiresIn: env.accessTtl,
  });

const verifyAccess = token => jwt.verify(token, env.jwtSecret);

module.exports = { sha256, randomToken, signAccess, verifyAccess };
