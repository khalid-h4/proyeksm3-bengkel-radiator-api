'use strict';

const { sendFailure } = require('../utils/response');

function authorizeRoles(...allowedRoles) {
  return function roleAuthorization(req, res, next) {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return sendFailure(res, {
        status: 403,
        message: 'Role tidak diizinkan untuk mengakses endpoint ini.',
        meta: { request_id: req.requestId || null }
      });
    }
    return next();
  };
}

module.exports = authorizeRoles;
