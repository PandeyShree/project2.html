const env = require('../config/env');

module.exports = (err, req, res, next) => {
  if (err.name === 'MongoServerError' && err.code === 11000)
    return res.status(409).json({ success: false, message: 'Already exists' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    success: false,
    message: status >= 500 && env.isProd ? 'Server error' : err.message,
    ...(err.extra || {}),
  });
};
