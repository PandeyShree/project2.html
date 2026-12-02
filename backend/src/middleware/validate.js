const AppError = require('../utils/AppError');

module.exports = schema => (req, res, next) => {
  const r = schema.safeParse(req.body ?? {});
  if (!r.success) return next(new AppError(400, r.error.issues[0].message, { field: r.error.issues[0].path.join('.') }));
  req.body = r.data;
  next();
};
