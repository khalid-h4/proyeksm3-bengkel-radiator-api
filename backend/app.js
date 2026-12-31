'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const requestId = require('./middleware/requestId');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const routes = require('./routes');

const app = express();

app.disable('x-powered-by');
app.use(requestId);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    let normalizedOrigin;
    try {
      normalizedOrigin = new URL(origin).origin;
    } catch {
      const error = new Error('Origin tidak valid.');
      error.status = 403;
      return callback(error);
    }
    if (env.corsOrigins.includes(normalizedOrigin)) return callback(null, true);
    const error = new Error('Origin tidak diizinkan.');
    error.status = 403;
    return callback(error);
  }
}));
app.use(express.json({ limit: '100kb', strict: true }));
app.use(routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;