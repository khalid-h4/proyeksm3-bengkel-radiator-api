'use strict';

const serviceCatalogService = require('../services/serviceCatalogService');
const { sendSuccess, sendFailure } = require('../utils/response');
const { isObjectBody, unknownFields, sendValidationFailure, parseCollectionQuery } = require('../utils/requestValidation');
const { validateText, validateMoney, validateBoolean } = require('../utils/inputValidation');

const SORT_FIELDS = Object.freeze({ name: true, price: true, estimated_duration: true, created_at: true });
const ID_PATTERN = /^JS-[A-Za-z0-9][A-Za-z0-9-]{0,20}$/;

function validId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

async function list(req, res) {
  const parsed = parseCollectionQuery(req.query, SORT_FIELDS);
  if (Object.keys(parsed.fields).length) return sendValidationFailure(req, res, parsed.fields, 400);
  const result = await serviceCatalogService.list(parsed.value);
  return sendSuccess(res, {
    message: 'Daftar jasa berhasil dimuat.',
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
  const serviceId = req.params.serviceId;
  if (!validId(serviceId)) return sendValidationFailure(req, res, { service_id: 'Format ID jasa tidak valid.' });
  const service = await serviceCatalogService.get(serviceId);
  if (!service) return sendFailure(res, { status: 404, message: 'Jasa tidak ditemukan.', meta: { request_id: req.requestId || null } });
  return sendSuccess(res, { message: 'Detail jasa berhasil dimuat.', data: service });
}

function validateBody(body, create) {
  const allowed = create
    ? ['service_id', 'name', 'description', 'price', 'estimated_duration']
    : ['name', 'description', 'price', 'estimated_duration', 'is_active'];
  const fields = isObjectBody(body) ? unknownFields(body, allowed) : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(body)) return { fields, value: {} };
  const value = {};
  if (create) {
    const id = validateText(body.service_id, 'service_id', 24, fields, true);
    if (id !== undefined) {
      if (!validId(id)) fields.service_id = 'ID harus diawali JS- dan memakai huruf, angka, atau tanda hubung.';
      else value.service_id = id;
    }
  }
  const name = validateText(body.name, 'name', 120, fields, create);
  const description = validateText(body.description, 'description', 240, fields, create);
  const price = validateMoney(body.price, 'price', fields, create);
  const estimatedDuration = validateText(body.estimated_duration, 'estimated_duration', 40, fields, create);
  const isActive = validateBoolean(body.is_active, 'is_active', fields);
  for (const [key, fieldValue] of Object.entries({
    name, description, price, estimated_duration: estimatedDuration, is_active: isActive
  })) {
    if (fieldValue !== undefined) value[key] = fieldValue;
  }
  if (!create && Object.keys(body).length === 0) fields.body = 'Minimal satu field perubahan wajib diisi.';
  return { fields, value };
}

async function create(req, res) {
  const validated = validateBody(req.body, true);
  if (Object.keys(validated.fields).length) return sendValidationFailure(req, res, validated.fields);
  const data = await serviceCatalogService.create(validated.value);
  return sendSuccess(res, { status: 201, message: 'Jasa berhasil dibuat.', data });
}

async function update(req, res) {
  if (!validId(req.params.serviceId)) return sendValidationFailure(req, res, { service_id: 'Format ID jasa tidak valid.' });
  const validated = validateBody(req.body, false);
  if (Object.keys(validated.fields).length) return sendValidationFailure(req, res, validated.fields);
  const data = await serviceCatalogService.update(req.params.serviceId, validated.value);
  return sendSuccess(res, { message: 'Jasa berhasil diperbarui.', data });
}

async function deactivate(req, res) {
  if (!validId(req.params.serviceId)) return sendValidationFailure(req, res, { service_id: 'Format ID jasa tidak valid.' });
  const data = await serviceCatalogService.deactivate(req.params.serviceId);
  return sendSuccess(res, { message: 'Jasa berhasil dinonaktifkan.', data });
}

module.exports = { list, get, create, update, deactivate };
