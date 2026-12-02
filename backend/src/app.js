const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const mongoSanitize = require('express-mongo-sanitize');
const env = require('./config/env');
const limiters = require('./middleware/rateLimiters');
const errorHandler = require('./middleware/errorHandler');

const app = express();
app.set('trust proxy', 1); // correct client IPs behind a reverse proxy

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());
app.use(mongoSanitize()); // blocks NoSQL injection like {"$gt": ""}
if (!env.isProd) app.use(morgan('dev'));

app.get('/health', (req, res) => res.json({ ok: true, uptime: process.uptime() }));

app.use('/api', limiters.general);
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));

const root = path.join(__dirname, '..', '..');
app.use('/frontend', express.static(path.join(root, 'frontend')));
app.get('/', (req, res) => res.sendFile(path.join(root, 'project2.html')));

app.use((req, res) => res.status(404).json({ success: false, message: 'Not found' }));
app.use(errorHandler);

module.exports = app;
