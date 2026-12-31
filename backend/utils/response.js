'use strict';

function sendSuccess(res, { message, data = null, status = 200, meta = null }) {
  return res.status(status).json({ success: true, message, data, meta });
}

function sendFailure(res, { message, data = null, status = 500, meta = null }) {
  return res.status(status).json({ success: false, message, data, meta });
}

function jakartaTimestamp(now = new Date()) {
  return new Date(now.getTime() + 7 * 60 * 60 * 1000)
    .toISOString()
    .replace('Z', '+07:00');
}

module.exports = { sendSuccess, sendFailure, jakartaTimestamp };
