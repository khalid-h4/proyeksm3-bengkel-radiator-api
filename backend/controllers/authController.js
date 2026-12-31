'use strict';

const authService = require('../services/authService');
const { sendSuccess, sendFailure } = require('../utils/response');

function validationFailure(res, req, fields) {
  return sendFailure(res, {
    status: 422,
    message: 'Validasi gagal.',
    data: { fields },
    meta: { request_id: req.requestId || null }
  });
}

async function login(req, res) {
  const fields = {};
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return validationFailure(res, req, { body: 'Body harus berupa object JSON.' });
  }
  for (const key of Object.keys(body)) {
    if (!['username', 'password'].includes(key)) fields[key] = 'Field tidak dikenal.';
  }

  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (username.length < 1 || username.length > 64) fields.username = 'Username wajib diisi dan maksimal 64 karakter.';
  if (password.length < 1 || Buffer.byteLength(password, 'utf8') > 72) {
    fields.password = 'Password wajib diisi dan maksimal 72 byte.';
  }
  if (Object.keys(fields).length > 0) return validationFailure(res, req, fields);

  const session = await authService.login(username, password);
  if (!session) {
    return sendFailure(res, {
      status: 401,
      message: 'Username atau password tidak valid.',
      meta: { request_id: req.requestId || null }
    });
  }
  return sendSuccess(res, { message: 'Login berhasil.', data: session });
}

function me(req, res) {
  return sendSuccess(res, { message: 'Profil berhasil dimuat.', data: req.user });
}

function logout(req, res) {
  return sendSuccess(res, {
    message: 'Logout berhasil. Hapus token dari client.',
    data: { logged_out: true, token_revoked: false }
  });
}

module.exports = { login, me, logout };
