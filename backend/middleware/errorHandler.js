'use strict';

const { sendFailure } = require('../utils/response');
const HttpError = require('../utils/httpError');

module.exports = function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof HttpError) {
    return sendFailure(res, {
      status: error.status,
      message: error.message,
      data: error.data,
      meta: { request_id: req.requestId || null }
    });
  }

  const status = error && Number.isInteger(error.status) && error.status >= 400 && error.status < 500
    ? error.status
    : 500;
  const message = status === 400
    ? 'Request tidak valid.'
    : status === 403
      ? 'Origin tidak diizinkan.'
      : 'Terjadi kesalahan pada server.';

  return sendFailure(res, {
    status,
    message,
    meta: { request_id: req.requestId || null }
  });
};
