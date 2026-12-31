'use strict';

const userService = require('../services/userService');
const { sendSuccess, sendFailure } = require('../utils/response');
const { isObjectBody, unknownFields, sendValidationFailure, parseCollectionQuery } = require('../utils/requestValidation');
const { validateText, validateRole, validateBoolean, validatePassword } = require('../utils/inputValidation');

const SORT_FIELDS = Object.freeze({ username: true, full_name: true, role: true, is_active: true, created_at: true });
const MAX_USER_ID = 18446744073709551615n;

function validUserId(value) {
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value)) return false;
  try {
    return BigInt(value) > 0n && BigInt(value) <= MAX_USER_ID;
  } catch {
    return false;
  }
}

async function list(req, res) {
  const parsed = parseCollectionQuery(req.query, SORT_FIELDS);
  if (Object.keys(parsed.fields).length) return sendValidationFailure(req, res, parsed.fields, 400);
  const result = await userService.list(parsed.value);
  return sendSuccess(res, {
    message: 'Daftar user berhasil dimuat.',
    data: result.rows,
    meta: {
      page: parsed.value.page,
      page_size: parsed.value.pageSize,
      total_items: result.totalItems,
      total_pages: Math.ceil(result.totalItems / parsed.value.pageSize)
    }
  });
}

async function get(req, res) {
  const userId = req.params.userId;
  if (!validUserId(userId)) return sendValidationFailure(req, res, { user_id: 'Format user_id tidak valid.' });
  const user = await userService.get(userId);
  if (!user) {
    return sendFailure(res, {
      status: 404,
      message: 'User tidak ditemukan.',
      meta: { request_id: req.requestId || null }
    });
  }
  return sendSuccess(res, { message: 'Detail user berhasil dimuat.', data: user });
}

async function create(req, res) {
  const allowed = ['username', 'password', 'full_name', 'role'];
  const fields = isObjectBody(req.body)
    ? unknownFields(req.body, allowed)
    : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(req.body)) return sendValidationFailure(req, res, fields);

  const username = validateText(req.body.username, 'username', 64, fields, true);
  const password = validatePassword(req.body.password, 'password', fields, true);
  const fullName = validateText(req.body.full_name, 'full_name', 120, fields, true);
  const role = validateRole(req.body.role, 'role', fields, true);
  if (Object.keys(fields).length) return sendValidationFailure(req, res, fields);

  const data = await userService.create({ username, password, full_name: fullName, role });
  return sendSuccess(res, { status: 201, message: 'User berhasil dibuat.', data });
}

async function update(req, res) {
  const userId = req.params.userId;
  if (!validUserId(userId)) return sendValidationFailure(req, res, { user_id: 'Format user_id tidak valid.' });
  const allowed = ['full_name', 'role', 'is_active'];
  const fields = isObjectBody(req.body)
    ? unknownFields(req.body, allowed)
    : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(req.body)) return sendValidationFailure(req, res, fields);
  if (Object.keys(req.body).length === 0) fields.body = 'Minimal satu field perubahan wajib diisi.';

  const fullName = validateText(req.body.full_name, 'full_name', 120, fields);
  const role = validateRole(req.body.role, 'role', fields);
  const isActive = validateBoolean(req.body.is_active, 'is_active', fields);
  if (Object.keys(fields).length) return sendValidationFailure(req, res, fields);

  const changes = {};
  if (fullName !== undefined) changes.full_name = fullName;
  if (role !== undefined) changes.role = role;
  if (isActive !== undefined) changes.is_active = isActive;
  const data = await userService.update(userId, changes);
  return sendSuccess(res, { message: 'User berhasil diperbarui.', data });
}

async function updatePassword(req, res) {
  const userId = req.params.userId;
  if (!validUserId(userId)) return sendValidationFailure(req, res, { user_id: 'Format user_id tidak valid.' });
  const allowed = ['password'];
  const fields = isObjectBody(req.body)
    ? unknownFields(req.body, allowed)
    : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(req.body)) return sendValidationFailure(req, res, fields);
  const password = validatePassword(req.body.password, 'password', fields, true);
  if (Object.keys(fields).length) return sendValidationFailure(req, res, fields);
  const data = await userService.updatePassword(userId, password);
  return sendSuccess(res, { message: 'Password user berhasil diperbarui.', data });
}

module.exports = { list, get, create, update, updatePassword };
