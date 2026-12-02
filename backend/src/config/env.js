const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: +process.env.PORT || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  accessTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshDays: +process.env.REFRESH_TOKEN_DAYS || 7,
  maxAttempts: +process.env.MAX_LOGIN_ATTEMPTS || 5,
  lockMinutes: +process.env.LOCK_MINUTES || 15,
  adminEmail: (process.env.ADMIN_EMAIL || '').toLowerCase(),
};
env.isProd = env.nodeEnv === 'production';

if (!env.mongoUri || !env.jwtSecret) throw new Error('MONGO_URI and JWT_SECRET must be set in .env');
if (env.isProd && env.jwtSecret.startsWith('change-this')) throw new Error('Set a real JWT_SECRET in production');

module.exports = env;
