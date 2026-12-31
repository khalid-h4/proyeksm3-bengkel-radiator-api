'use strict';

const { rateLimit } = require('express-rate-limit');
const { sendFailure } = require('../utils/response');

module.exports = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler(req, res) {
    return sendFailure(res, {
      status: 429,
      message: 'Terlalu banyak percobaan login. Coba lagi nanti.',
      meta: { request_id: req.requestId || null }
    });
  }
});
