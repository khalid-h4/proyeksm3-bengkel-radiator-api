'use strict';

const customerService = require('../services/customerService');
const { sendSuccess, sendFailure } = require('../utils/response');
const { parseCollectionQuery, sendValidationFailure } = require('../utils/requestValidation');

const SORT_FIELDS = Object.freeze({ name: true, created_at: true });
const MAX_CUSTOMER_ID = 18446744073709551615n;

function validCustomerId(value) {
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value)) return false;
  try {
    return BigInt(value) > 0n && BigInt(value) <= MAX_CUSTOMER_ID;
  } catch {
    return false;
  }
}

async function list(req, res) {
  const parsed = parseCollectionQuery(req.query, SORT_FIELDS);
  if (Object.keys(parsed.fields).length) return sendValidationFailure(req, res, parsed.fields, 400);
  const result = await customerService.list(parsed.value);
  return sendSuccess(res, {
    message: 'Daftar pelanggan berhasil dimuat.',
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
  const customerId = req.params.customerId;
  if (!validCustomerId(customerId)) {
    return sendValidationFailure(req, res, { customer_id: 'Format customer_id tidak valid.' });
  }
  const customer = await customerService.get(customerId);
  if (!customer) {
    return sendFailure(res, {
      status: 404,
      message: 'Pelanggan tidak ditemukan.',
      meta: { request_id: req.requestId || null }
    });
  }
  return sendSuccess(res, { message: 'Detail pelanggan berhasil dimuat.', data: customer });
}

module.exports = { list, get };
