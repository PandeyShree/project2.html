const rateLimit = require('express-rate-limit');

const make = (max, windowMin, message) =>
  rateLimit({ windowMs: windowMin * 60000, max, standardHeaders: true, legacyHeaders: false,
    message: { success: false, message } });

module.exports = {
  general: make(300, 15, 'Too many requests, slow down'),
  login: make(20, 15, 'Too many login attempts, try again later'),
  sensitive: make(10, 60, 'Too many requests, try again later'),
};
