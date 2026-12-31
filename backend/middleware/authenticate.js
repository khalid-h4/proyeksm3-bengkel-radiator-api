'use strict';

const { sendFailure } = require('../utils/response');
const authService = require('../services/authService');

async function authenticate(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!match) {
    return sendFailure(res, {
      status: 401,
      message: 'Autentikasi diperlukan.',
      meta: { request_id: req.requestId || null }
    });
  }

  let claims;
  try {
    claims = authService.verifyToken(match[1]);
  } catch {
    return sendFailure(res, {
      status: 401,
      message: 'Token tidak valid atau sudah kedaluwarsa.',
      meta: { request_id: req.requestId || null }
    });
  }

  try {
    const user = await authService.getActiveUser(claims.sub);
    if (!user || claims.username !== user.username || claims.role !== user.role) {
      return sendFailure(res, {
        status: 401,
        message: 'Sesi tidak valid atau akun tidak aktif.',
        meta: { request_id: req.requestId || null }
      });
    }
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = authenticate;
