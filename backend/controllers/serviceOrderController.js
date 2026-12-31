'use strict';

const serviceOrderService = require('../services/serviceOrderService');
const { sendSuccess, sendFailure } = require('../utils/response');
const { isObjectBody, unknownFields, sendValidationFailure, parseCollectionQuery } = require('../utils/requestValidation');
const { validateText } = require('../utils/inputValidation');

const SORT_FIELDS = Object.freeze({ service_order_id: true, service_date: true, status: true, created_at: true });
const ORDER_ID_PATTERN = /^SRV-[A-Za-z0-9-]{1,28}$/;
const SERVICE_ID_PATTERN = /^JS-[A-Za-z0-9][A-Za-z0-9-]{0,20}$/;
const SPAREPART_ID_PATTERN = /^SP-[A-Za-z0-9][A-Za-z0-9-]{0,20}$/;
const ALLOWED_STATUSES = ['Menunggu', 'Sedang dikerjakan', 'Selesai'];

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (Number(value.slice(0, 4)) < 1000) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validOrderId(value) {
  return typeof value === 'string' && ORDER_ID_PATTERN.test(value);
}

async function list(req, res) {
  const parsed = parseCollectionQuery(req.query, SORT_FIELDS, ['status', 'from', 'to']);
  const { status, from, to } = parsed.value;
  if (status !== undefined && !ALLOWED_STATUSES.includes(status)) parsed.fields.status = 'Status order tidak dikenal.';
  if (from !== undefined && !validDate(from)) parsed.fields.from = 'from harus tanggal YYYY-MM-DD yang valid.';
  if (to !== undefined && !validDate(to)) parsed.fields.to = 'to harus tanggal YYYY-MM-DD yang valid.';
  if (validDate(from) && validDate(to) && from > to) parsed.fields.to = 'to tidak boleh sebelum from.';
  if (Object.keys(parsed.fields).length) return sendValidationFailure(req, res, parsed.fields, 400);

  const result = await serviceOrderService.list(parsed.value);
  return sendSuccess(res, {
    message: 'Daftar order servis berhasil dimuat.',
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
  const serviceOrderId = req.params.serviceOrderId;
  if (!validOrderId(serviceOrderId)) {
    return sendValidationFailure(req, res, { service_order_id: 'Format service_order_id tidak valid.' });
  }
  const order = await serviceOrderService.get(serviceOrderId);
  if (!order) {
    return sendFailure(res, {
      status: 404,
      message: 'Order servis tidak ditemukan.',
      meta: { request_id: req.requestId || null }
    });
  }
  return sendSuccess(res, { message: 'Detail order servis berhasil dimuat.', data: order });
}

function validateRegistration(body) {
  const fields = isObjectBody(body)
    ? unknownFields(body, ['customer', 'vehicle', 'service_id', 'complaint', 'service_date'])
    : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(body)) return { fields, value: {} };

  const value = {};
  if (!isObjectBody(body.customer)) {
    fields.customer = 'customer wajib berupa object.';
  } else {
    Object.assign(fields, Object.fromEntries(
      Object.entries(unknownFields(body.customer, ['name', 'phone']))
        .map(([key, message]) => [`customer.${key}`, message])
    ));
    const name = validateText(body.customer.name, 'customer.name', 120, fields, true);
    let phone = null;
    if (body.customer.phone !== undefined && body.customer.phone !== null) {
      phone = validateText(body.customer.phone, 'customer.phone', 32, fields);
    }
    value.customer = { name, phone };
  }

  if (!isObjectBody(body.vehicle)) {
    fields.vehicle = 'vehicle wajib berupa object.';
  } else {
    Object.assign(fields, Object.fromEntries(
      Object.entries(unknownFields(body.vehicle, ['plate_number', 'brand', 'model']))
        .map(([key, message]) => [`vehicle.${key}`, message])
    ));
    const plate = validateText(body.vehicle.plate_number, 'vehicle.plate_number', 20, fields, true);
    const brand = validateText(body.vehicle.brand, 'vehicle.brand', 60, fields, true);
    const model = validateText(body.vehicle.model, 'vehicle.model', 60, fields, true);
    if (plate !== undefined) {
      const normalized = plate.replace(/\s+/g, ' ').toUpperCase();
      if (!/^[A-Z0-9 -]{3,20}$/.test(normalized)) fields['vehicle.plate_number'] = 'Nomor polisi hanya boleh berisi huruf, angka, spasi, dan tanda hubung.';
      else value.vehicle = { ...(value.vehicle || {}), plate_number: normalized };
    }
    if (brand !== undefined) value.vehicle = { ...(value.vehicle || {}), brand };
    if (model !== undefined) value.vehicle = { ...(value.vehicle || {}), model };
  }

  const serviceId = validateText(body.service_id, 'service_id', 24, fields, true);
  if (serviceId !== undefined) {
    if (!SERVICE_ID_PATTERN.test(serviceId)) fields.service_id = 'Format service_id tidak valid.';
    else value.service_id = serviceId;
  }
  value.complaint = validateText(body.complaint, 'complaint', 500, fields, true);
  if (!validDate(body.service_date)) fields.service_date = 'service_date harus tanggal YYYY-MM-DD yang valid.';
  else value.service_date = body.service_date;
  return { fields, value };
}

async function create(req, res) {
  const validated = validateRegistration(req.body);
  if (Object.keys(validated.fields).length) return sendValidationFailure(req, res, validated.fields);
  const data = await serviceOrderService.register(validated.value, req.user.user_id);
  return sendSuccess(res, { status: 201, message: 'Pendaftaran servis berhasil.', data });
}

async function updateStatus(req, res) {
  const serviceOrderId = req.params.serviceOrderId;
  if (!validOrderId(serviceOrderId)) {
    return sendValidationFailure(req, res, { service_order_id: 'Format service_order_id tidak valid.' });
  }
  const fields = isObjectBody(req.body)
    ? unknownFields(req.body, ['status'])
    : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(req.body)) return sendValidationFailure(req, res, fields);
  if (!ALLOWED_STATUSES.includes(req.body.status)) fields.status = 'Status hanya boleh Menunggu, Sedang dikerjakan, atau Selesai.';
  if (Object.keys(fields).length) return sendValidationFailure(req, res, fields);
  const order = await serviceOrderService.updateStatus(serviceOrderId, req.body.status);
  if (!order) {
    return sendFailure(res, { status: 404, message: 'Order servis tidak ditemukan.', meta: { request_id: req.requestId || null } });
  }
  return sendSuccess(res, { message: 'Status order servis berhasil diperbarui.', data: order });
}

function validateParts(body) {
  const fields = isObjectBody(body) ? unknownFields(body, ['items']) : { body: 'Body harus berupa object JSON.' };
  if (!isObjectBody(body)) return { fields, items: [] };
  if (!Array.isArray(body.items)) {
    fields.items = 'items harus berupa array.';
    return { fields, items: [] };
  }
  if (body.items.length > 100) fields.items = 'Maksimal 100 sparepart per order.';

  const seen = new Set();
  const items = [];
  body.items.forEach((item, index) => {
    const path = `items.${index}`;
    if (!isObjectBody(item)) {
      fields[path] = 'Item harus berupa object.';
      return;
    }
    for (const [key, message] of Object.entries(unknownFields(item, ['sparepart_id', 'quantity']))) {
      fields[`${path}.${key}`] = message;
    }
    const sparepartId = typeof item.sparepart_id === 'string' ? item.sparepart_id.trim() : '';
    if (!SPAREPART_ID_PATTERN.test(sparepartId)) fields[`${path}.sparepart_id`] = 'Format sparepart_id tidak valid.';
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 4294967295) {
      fields[`${path}.quantity`] = 'quantity harus bilangan bulat positif dalam batas INT UNSIGNED.';
    }
    if (SPAREPART_ID_PATTERN.test(sparepartId)) {
      if (seen.has(sparepartId)) fields[`${path}.sparepart_id`] = 'Sparepart tidak boleh duplikat.';
      seen.add(sparepartId);
    }
    if (SPAREPART_ID_PATTERN.test(sparepartId) && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 4294967295) {
      items.push({ sparepart_id: sparepartId, quantity: item.quantity });
    }
  });
  return { fields, items };
}

async function replaceParts(req, res) {
  const serviceOrderId = req.params.serviceOrderId;
  if (!validOrderId(serviceOrderId)) {
    return sendValidationFailure(req, res, { service_order_id: 'Format service_order_id tidak valid.' });
  }
  const validated = validateParts(req.body);
  if (Object.keys(validated.fields).length) return sendValidationFailure(req, res, validated.fields);
  const order = await serviceOrderService.replaceParts(serviceOrderId, validated.items);
  if (!order) {
    return sendFailure(res, { status: 404, message: 'Order servis tidak ditemukan.', meta: { request_id: req.requestId || null } });
  }
  return sendSuccess(res, { message: 'Sparepart order servis berhasil diperbarui.', data: order });
}

module.exports = { list, get, create, updateStatus, replaceParts };
