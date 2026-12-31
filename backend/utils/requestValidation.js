'use strict';

const { sendFailure } = require('./response');

function isObjectBody(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function unknownFields(value, allowed) {
  const fields = Object.create(null);
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) fields[key] = 'Field tidak dikenal.';
  }
  return fields;
}

function sendValidationFailure(req, res, fields, status = 422) {
  return sendFailure(res, {
    status,
    message: status === 400 ? 'Query tidak valid.' : 'Validasi gagal.',
    data: { fields },
    meta: { request_id: req.requestId || null }
  });
}

function readSingleQueryValue(query, key) {
  const value = query[key];
  return value === undefined ? undefined : (typeof value === 'string' ? value : null);
}

function parseCollectionQuery(query, sortFields, extraFields = []) {
  const allowed = ['page', 'page_size', 'q', 'sort_by', 'sort_order', ...extraFields];
  const fields = Object.create(null);
  for (const key of Object.keys(query)) {
    if (!allowed.includes(key)) fields[key] = 'Parameter query tidak dikenal.';
  }

  const pageRaw = readSingleQueryValue(query, 'page');
  const pageSizeRaw = readSingleQueryValue(query, 'page_size');
  const qRaw = readSingleQueryValue(query, 'q');
  const sortByRaw = readSingleQueryValue(query, 'sort_by');
  const sortOrderRaw = readSingleQueryValue(query, 'sort_order');

  if (pageRaw === null || (pageRaw !== undefined && !/^[1-9]\d{0,6}$/.test(pageRaw))) {
    fields.page = 'page harus bilangan bulat positif.';
  }
  if (pageSizeRaw === null || (pageSizeRaw !== undefined && !/^[1-9]\d{0,2}$/.test(pageSizeRaw))) {
    fields.page_size = 'page_size harus bilangan bulat positif.';
  }
  const page = pageRaw === undefined || pageRaw === null ? 1 : Number(pageRaw);
  const pageSize = pageSizeRaw === undefined || pageSizeRaw === null ? 20 : Number(pageSizeRaw);
  if (pageSize > 100) fields.page_size = 'page_size maksimal 100.';

  if (qRaw === null || (qRaw !== undefined && qRaw.trim().length > 100)) {
    fields.q = 'q harus berupa teks maksimal 100 karakter.';
  }
  if (sortByRaw === null || (sortByRaw !== undefined && !Object.hasOwn(sortFields, sortByRaw))) {
    fields.sort_by = 'sort_by tidak termasuk field yang diizinkan.';
  }
  const sortOrder = sortOrderRaw === undefined ? 'asc' : (sortOrderRaw === null ? '' : sortOrderRaw.toLowerCase());
  if (!['asc', 'desc'].includes(sortOrder)) fields.sort_order = 'sort_order hanya boleh asc atau desc.';

  const extras = {};
  for (const key of extraFields) {
    const value = readSingleQueryValue(query, key);
    if (value === null) fields[key] = 'Parameter hanya boleh dikirim satu kali.';
    else extras[key] = value;
  }

  return {
    fields,
    value: {
      page,
      pageSize,
      offset: (page - 1) * pageSize,
      q: qRaw === undefined || qRaw === null ? '' : qRaw.trim(),
      sortBy: sortByRaw || Object.keys(sortFields)[0],
      sortOrder,
      ...extras
    }
  };
}

module.exports = { isObjectBody, unknownFields, sendValidationFailure, parseCollectionQuery };
