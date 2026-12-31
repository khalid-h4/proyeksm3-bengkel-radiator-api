'use strict';

const sparepartService = require('../services/sparepartService');
const { sendSuccess, sendFailure } = require('../utils/response');
const { isObjectBody, unknownFields, sendValidationFailure, parseCollectionQuery } = require('../utils/requestValidation');
const { validateText, validateMoney, validateUnsignedInteger, validateBoolean } = require('../utils/inputValidation');

const SORT_FIELDS = Object.freeze({ name: true, selling_price: true, stock_quantity: true, minimum_stock: true, created_at: true });
const STOCK_STATUSES = ['Tersedia', 'Menipis', 'Habis'];
const ID_PATTERN = /^SP-[A-Za-z0-9][A-Za-z0-9-]{0,20}$/;

function validId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

async function list(req, res) {
  const parsed = parseCollectionQuery(req.query, SORT_FIELDS, ['stock_status']);
  const stockStatus = parsed.value.stock_status || '';
  if (stockStatus && !STOCK_STATUSES.includes(stockStatus)) {
    parsed.fields.stock_status = 'stock_status harus Tersedia, Menipis, atau Habis.';
  }
  if (Object.keys(parsed.fields).length) return sendValidationFailure(req, res, parsed.fields, 400);

  const result = await sparepartService.list({ ...parsed.value, stockStatus });
  return sendSuccess(res, {
    message: 'Daftar sparepart berhasil dimuat.',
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
  const sparepartId = req.params.sparepartId;
  if (!validId(sparepartId)) return sendValidationFailure(req, res, { sparepart_id: 'Format ID sparepart tidak valid.' });
  const sparepart = await sparepartService.get(sparepartId);
  if (!sparepart) return sendFailure(res, { status: 404, message: 'Sparepart tidak ditemukan.', meta: { request_id: req.requestId || null } });
  return sendSuccess(res, { message: 'Detail sparepart berhasil dimuat.', data: sparepart });
}

function validateBody(body, create) {
  const allowed = create
    ? ['sparepart_id', 'name', 'category', 'purchase_price', 'selling_price', 'stock_quantity', 'minimum_stock']
    : ['name', 'category', 'purchase_price', 'selling_price', 'stock_quantity', 'minimum_stock', 'is_active'];
  const fields = isObjectBody(body) ? unknownFields(body, allowed) : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(body)) return { fields, value: {} };
  const value = {};

  if (create) {
    const id = validateText(body.sparepart_id, 'sparepart_id', 24, fields, true);
    if (id !== undefined) {
      if (!validId(id)) fields.sparepart_id = 'ID harus diawali SP- dan memakai huruf, angka, atau tanda hubung.';
      else value.sparepart_id = id;
    }
  }
  const name = validateText(body.name, 'name', 120, fields, create);
  const category = validateText(body.category, 'category', 40, fields, create);
  const purchasePrice = validateMoney(body.purchase_price, 'purchase_price', fields, create);
  const sellingPrice = validateMoney(body.selling_price, 'selling_price', fields, create);
  const stockQuantity = validateUnsignedInteger(body.stock_quantity, 'stock_quantity', fields, create);
  const minimumStock = validateUnsignedInteger(body.minimum_stock, 'minimum_stock', fields, create);
  const isActive = validateBoolean(body.is_active, 'is_active', fields);

  for (const [key, fieldValue] of Object.entries({
    name, category, purchase_price: purchasePrice, selling_price: sellingPrice,
    stock_quantity: stockQuantity, minimum_stock: minimumStock, is_active: isActive
  })) {
    if (fieldValue !== undefined) value[key] = fieldValue;
  }
  if (!create && Object.keys(body).length === 0) fields.body = 'Minimal satu field perubahan wajib diisi.';
  return { fields, value };
}

async function create(req, res) {
  const validated = validateBody(req.body, true);
  if (Object.keys(validated.fields).length) return sendValidationFailure(req, res, validated.fields);
  const data = await sparepartService.create(validated.value);
  return sendSuccess(res, { status: 201, message: 'Sparepart berhasil dibuat.', data });
}

async function update(req, res) {
  if (!validId(req.params.sparepartId)) {
    return sendValidationFailure(req, res, { sparepart_id: 'Format ID sparepart tidak valid.' });
  }
  const validated = validateBody(req.body, false);
  if (Object.keys(validated.fields).length) return sendValidationFailure(req, res, validated.fields);
  const data = await sparepartService.update(req.params.sparepartId, validated.value);
  return sendSuccess(res, { message: 'Sparepart berhasil diperbarui.', data });
}

async function deactivate(req, res) {
  if (!validId(req.params.sparepartId)) {
    return sendValidationFailure(req, res, { sparepart_id: 'Format ID sparepart tidak valid.' });
  }
  const data = await sparepartService.deactivate(req.params.sparepartId);
  return sendSuccess(res, { message: 'Sparepart berhasil dinonaktifkan.', data });
}

module.exports = { list, get, create, update, deactivate };
