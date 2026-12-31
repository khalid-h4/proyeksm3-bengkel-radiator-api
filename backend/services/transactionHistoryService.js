'use strict';

const repository = require('../repositories/transactionReadRepository');
const HttpError = require('../utils/httpError');
const { toCents, toNumber } = require('../utils/money');
const { formatMysqlDateTimeJakarta } = require('../utils/dateTime');

const ID_PATTERN = /^TRX-[A-Za-z0-9-]{1,36}$/;

function publicId(value) {
  if (value == null) return null;
  const text = String(value);
  const numeric = Number(text);
  return Number.isSafeInteger(numeric) ? numeric : text;
}

function money(value) {
  if (value == null) return null;
  const cents = toCents(String(value));
  if (cents === null) throw new Error('Nilai transaksi tersimpan tidak valid.');
  return toNumber(cents);
}

function mapItem(row) {
  return {
    item_type: row.item_type,
    reference_id: row.reference_id,
    name_snapshot: row.name_snapshot,
    quantity: Number(row.quantity),
    unit_price: money(row.unit_price),
    line_total: money(row.line_total)
  };
}

function mapTransaction(row, items = undefined) {
  const result = {
    transaction_id: row.transaction_id,
    transaction_type: row.transaction_type,
    transaction_date: formatMysqlDateTimeJakarta(row.transaction_date),
    customer_name: row.customer_name || null,
    cashier_name: row.cashier_name || null,
    service_order_id: row.service_order_id || null,
    subtotal: money(row.subtotal),
    total: money(row.total),
    paid_amount: money(row.paid_amount),
    change_amount: money(row.change_amount),
    status: row.status
  };
  if (items !== undefined) {
    result.items = items.map(mapItem);
    result.detail_available = result.items.length > 0;
  } else {
    result.detail_available = Boolean(Number(row.detail_available));
  }
  return result;
}

function validateId(transactionId) {
  if (!ID_PATTERN.test(transactionId)) throw new HttpError(400, 'Format transaction_id tidak valid.');
}

async function list(options) {
  const result = await repository.list(options);
  return { totalItems: result.totalItems, rows: result.rows.map((row) => ({
    transaction_id: row.transaction_id,
    transaction_type: row.transaction_type,
    transaction_date: formatMysqlDateTimeJakarta(row.transaction_date),
    customer_name: row.customer_name || null,
    cashier_name: row.cashier_name || null,
    total: money(row.total), status: row.status,
    detail_available: Boolean(Number(row.detail_available))
  })) };
}

async function get(transactionId) {
  validateId(transactionId);
  const row = await repository.findById(transactionId);
  if (!row) throw new HttpError(404, 'Transaksi tidak ditemukan.');
  return mapTransaction(row, await repository.listItems(transactionId));
}

async function receipt(transactionId) {
  const transaction = await get(transactionId);
  const row = await repository.findById(transactionId);
  let serviceOrder = null;
  if (row.service_order_id) {
    const order = await repository.findServiceOrderForReceipt(row.service_order_id);
    if (order) serviceOrder = {
      service_order_id: order.service_order_id,
      service_date: formatMysqlDateTimeJakarta(order.service_date),
      status: order.status,
      complaint: order.complaint,
      service: { service_id: order.service_id, name: order.service_name, price: money(order.service_price) },
      vehicle: { plate_number: order.plate_number, brand: order.brand, model: order.model }
    };
  }
  return {
    workshop: { name: 'Bengkel Radiator Sony Jaya', location: 'Kabupaten Kediri' },
    transaction_id: transaction.transaction_id,
    transaction_type: transaction.transaction_type,
    transaction_date: transaction.transaction_date,
    customer_name: transaction.customer_name,
    cashier_name: transaction.cashier_name,
    service_order: serviceOrder,
    items: transaction.items,
    subtotal: transaction.subtotal,
    total: transaction.total,
    paid_amount: transaction.paid_amount,
    change_amount: transaction.change_amount,
    status: transaction.status,
    detail_available: transaction.detail_available
  };
}

module.exports = { list, get, receipt };
