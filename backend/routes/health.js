'use strict';

const express = require('express');
const { pingDatabase } = require('../config/database');
const { sendSuccess, sendFailure, jakartaTimestamp } = require('../utils/response');

const router = express.Router();

router.get('/health', async (req, res) => {
  try {
    await pingDatabase();
    return sendSuccess(res, {
      message: 'API siap.',
      data: { status: 'ok', database: 'connected', timestamp: jakartaTimestamp() }
    });
  } catch {
    return sendFailure(res, {
      status: 503,
      message: 'Database belum siap.',
      data: { status: 'error', database: 'disconnected', timestamp: jakartaTimestamp() },
      meta: { request_id: req.requestId || null }
    });
  }
});

module.exports = router;