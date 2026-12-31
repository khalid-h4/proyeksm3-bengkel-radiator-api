'use strict';

const transactionService = require('../services/transactionService');
const { sendSuccess } = require('../utils/response');
const { isObjectBody, unknownFields, sendValidationFailure, parseCollectionQuery } = require('../utils/requestValidation');
const { validateText } = require('../utils/inputValidation');
const { toCents } = require('../utils/money');
const transactionHistoryService = require('../services/transactionHistoryService');
const { isValidIsoDate, nextIsoDate } = require('../utils/dateTime');

const SPAREPART_ID_PATTERN = /^SP-[A-Za-z0-9][A-Za-z0-9-]{0,20}$/;
const SERVICE_ID_PATTERN = /^JS-[A-Za-z0-9][A-Za-z0-9-]{0,20}$/;
const ORDER_ID_PATTERN = /^SRV-[A-Za-z0-9-]{1,28}$/;

function validateCustomer(customer, fields) {
  if (customer === null) return null;
  if (!isObjectBody(customer)) {
    fields.customer = 'customer harus berupa object atau null.';
    return null;
  }
  for (const [key, message] of Object.entries(unknownFields(customer, ['name', 'phone']))) {
    fields[`customer.${key}`] = message;
  }
  const name = validateText(customer.name, 'customer.name', 120, fields, true);
  let phone = null;
  if (customer.phone !== undefined && customer.phone !== null) {
    phone = validateText(customer.phone, 'customer.phone', 32, fields);
  }
  return { name, phone };
}

function validateSale(body) {
  const fields = isObjectBody(body)
    ? unknownFields(body, ['customer', 'items', 'paid_amount'])
    : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(body)) return { fields, value: {} };

  const customer = body.customer === undefined ? null : validateCustomer(body.customer, fields);
  if (!Array.isArray(body.items) || body.items.length < 1) {
    fields.items = 'items wajib berisi minimal satu item.';
  } else if (body.items.length > 100) {
    fields.items = 'Maksimal 100 item per transaksi.';
  }

  const items = [];
  const seen = new Set();
  if (Array.isArray(body.items)) {
    body.items.forEach((item, index) => {
      const path = `items.${index}`;
      if (!isObjectBody(item)) {
        fields[path] = 'Item harus berupa object.';
        return;
      }
      for (const [key, message] of Object.entries(unknownFields(item, ['item_type', 'reference_id', 'quantity']))) {
        fields[`${path}.${key}`] = message;
      }
      const validType = item.item_type === 'Sparepart' || item.item_type === 'Jasa Servis';
      if (!validType) fields[`${path}.item_type`] = 'item_type hanya boleh Sparepart atau Jasa Servis.';
      const referenceId = typeof item.reference_id === 'string' ? item.reference_id.trim() : '';
      const validId = item.item_type === 'Sparepart'
        ? SPAREPART_ID_PATTERN.test(referenceId)
        : item.item_type === 'Jasa Servis' && SERVICE_ID_PATTERN.test(referenceId);
      if (!validId) fields[`${path}.reference_id`] = 'reference_id tidak sesuai dengan item_type.';
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 4294967295) {
        fields[`${path}.quantity`] = 'quantity harus bilangan bulat positif dalam batas INT UNSIGNED.';
      }
      if (validType && validId) {
        const key = `${item.item_type}:${referenceId}`;
        if (seen.has(key)) fields[`${path}.reference_id`] = 'Item yang sama tidak boleh dikirim dua kali.';
        seen.add(key);
      }
      if (validType && validId && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 4294967295) {
        items.push({ item_type: item.item_type, reference_id: referenceId, quantity: item.quantity });
      }
    });
  }

  if (toCents(body.paid_amount) === null) {
    fields.paid_amount = 'Nominal pembayaran wajib berupa angka nonnegatif dengan maksimal dua angka desimal.';
  }
  return { fields, value: { customer, items, paid_amount: body.paid_amount } };
}

async function createSale(req, res) {
  const validated = validateSale(req.body);
  if (Object.keys(validated.fields).length) return sendValidationFailure(req, res, validated.fields);
  const data = await transactionService.createSale(validated.value, req.user.user_id);
  return sendSuccess(res, { status: 201, message: 'Pembayaran berhasil.', data });
}

async function finalizeServiceOrder(req, res) {
  const serviceOrderId = req.params.serviceOrderId;
  if (typeof serviceOrderId !== 'string' || !ORDER_ID_PATTERN.test(serviceOrderId)) {
    return sendValidationFailure(req, res, { service_order_id: 'Format service_order_id tidak valid.' });
  }
  const fields = isObjectBody(req.body)
    ? unknownFields(req.body, ['paid_amount'])
    : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(req.body)) return sendValidationFailure(req, res, fields);
  if (toCents(req.body.paid_amount) === null) {
    fields.paid_amount = 'Nominal pembayaran wajib berupa angka nonnegatif dengan maksimal dua angka desimal.';
  }
  if (Object.keys(fields).length) return sendValidationFailure(req, res, fields);

  const data = await transactionService.finalizeServiceOrder(
    serviceOrderId, req.body.paid_amount, req.user.user_id
  );
  return sendSuccess(res, { status: 201, message: 'Finalisasi servis berhasil.', data });
}

const TRANSACTION_SORT = Object.freeze({
  transaction_date: true, transaction_id: true, total: true, status: true, transaction_type: true
});

function validateTransactionQuery(query) {
  const parsed = parseCollectionQuery(query, TRANSACTION_SORT, ['type', 'status', 'from', 'to']);
  const { fields, value } = parsed;
  if (value.type !== undefined && !['Penjualan', 'Servis'].includes(value.type)) {
    fields.type = 'type hanya boleh Penjualan atau Servis.';
  }
  if (value.status !== undefined && !['Lunas', 'Batal'].includes(value.status)) {
    fields.status = 'status transaksi tidak valid.';
  }
  for (const key of ['from', 'to']) {
    if (value[key] !== undefined && !isValidIsoDate(value[key])) fields[key] = `${key} harus tanggal YYYY-MM-DD yang valid.`;
  }
  if (value.from && value.to && isValidIsoDate(value.from) && isValidIsoDate(value.to) && value.from > value.to) {
    fields.to = 'to tidak boleh lebih awal dari from.';
  }
  if (value.from && isValidIsoDate(value.from)) value.from = value.from;
  value.toExclusive = value.to && isValidIsoDate(value.to) ? nextIsoDate(value.to) : undefined;
  return parsed;
}

async function list(req, res) {
  const parsed = validateTransactionQuery(req.query);
  if (Object.keys(parsed.fields).length) return sendValidationFailure(req, res, parsed.fields, 400);
  const result = await transactionHistoryService.list(parsed.value);
  return sendSuccess(res, {
    message: 'Riwayat transaksi berhasil dimuat.', data: result.rows,
    meta: { page: parsed.value.page, page_size: parsed.value.pageSize,
      total_items: result.totalItems, total_pages: Math.ceil(result.totalItems / parsed.value.pageSize) }
  });
}

async function get(req, res) {
  const data = await transactionHistoryService.get(req.params.transactionId);
  return sendSuccess(res, { message: 'Detail transaksi berhasil dimuat.', data });
}

async function receipt(req, res) {
  const data = await transactionHistoryService.receipt(req.params.transactionId);
  return sendSuccess(res, { message: 'Nota transaksi berhasil dimuat.', data });
}

module.exports = { createSale, finalizeServiceOrder, list, get, receipt };
