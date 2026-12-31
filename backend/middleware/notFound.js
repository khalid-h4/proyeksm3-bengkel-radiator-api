'use strict';

const { sendFailure } = require('../utils/response');

module.exports = function notFound(req, res) {
  return sendFailure(res, {
    status: 404,
    message: 'Endpoint tidak ditemukan.',
    meta: { request_id: req.requestId || null }
  });
};