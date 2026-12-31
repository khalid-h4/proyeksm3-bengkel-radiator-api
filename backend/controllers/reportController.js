'use strict';

const reportService = require('../services/reportService');
const { sendSuccess } = require('../utils/response');
const { sendValidationFailure } = require('../utils/requestValidation');
const { isValidIsoDate, nextIsoDate } = require('../utils/dateTime');

function single(query, key, fields) {
  const value = query[key];
  if (value !== undefined && typeof value !== 'string') fields[key] = 'Parameter hanya boleh dikirim satu kali.';
  return typeof value === 'string' ? value : undefined;
}

function validateRevenueQuery(query) {
  const fields = Object.create(null);
  const allowed = ['period', 'date', 'month', 'from', 'to'];
  for (const key of Object.keys(query)) if (!allowed.includes(key)) fields[key] = 'Parameter query tidak dikenal.';
  const period = single(query, 'period', fields);
  const date = single(query, 'date', fields);
  const month = single(query, 'month', fields);
  const from = single(query, 'from', fields);
  const to = single(query, 'to', fields);
  if (!['day', 'month', 'custom'].includes(period)) fields.period = 'period wajib day, month, atau custom.';

  let start;
  let endInclusive;
  let endExclusive;
  if (period === 'day') {
    if (!isValidIsoDate(date)) fields.date = 'date wajib tanggal YYYY-MM-DD yang valid.';
    if (month !== undefined || from !== undefined || to !== undefined) fields.period = 'Parameter date saja digunakan untuk period=day.';
    if (isValidIsoDate(date)) { start = date; endInclusive = date; endExclusive = nextIsoDate(date); }
  } else if (period === 'month') {
    if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month) || Number(month.slice(0, 4)) < 1000 || Number(month.slice(5)) < 1 || Number(month.slice(5)) > 12) {
      fields.month = 'month wajib berformat YYYY-MM yang valid.';
    }
    if (date !== undefined || from !== undefined || to !== undefined) fields.period = 'Parameter month saja digunakan untuk period=month.';
    if (!fields.month) {
      const [year, monthNumber] = month.split('-').map(Number);
      start = `${month}-01`;
      endExclusive = monthNumber === 12 ? `${year + 1}-01-01` : `${year}-${String(monthNumber + 1).padStart(2, '0')}-01`;
      endInclusive = new Date(`${endExclusive}T00:00:00.000Z`);
      endInclusive = new Date(endInclusive.getTime() - 86400000).toISOString().slice(0, 10);
    }
  } else if (period === 'custom') {
    if (!isValidIsoDate(from)) fields.from = 'from wajib tanggal YYYY-MM-DD yang valid.';
    if (!isValidIsoDate(to)) fields.to = 'to wajib tanggal YYYY-MM-DD yang valid.';
    if (date !== undefined || month !== undefined) fields.period = 'Parameter from dan to digunakan untuk period=custom.';
    if (isValidIsoDate(from) && isValidIsoDate(to)) {
      if (from > to) fields.to = 'to tidak boleh lebih awal dari from.';
      else { start = from; endInclusive = to; endExclusive = nextIsoDate(to); }
    }
  }
  return { fields, value: { period, start, endInclusive, end: endExclusive } };
}

async function revenue(req, res) {
  const parsed = validateRevenueQuery(req.query);
  if (Object.keys(parsed.fields).length) return sendValidationFailure(req, res, parsed.fields, 400);
  const data = await reportService.revenue(parsed.value);
  return sendSuccess(res, { message: 'Laporan pendapatan berhasil dimuat.', data });
}

async function stockAlerts(req, res) {
  const data = await reportService.stockAlerts();
  return sendSuccess(res, { message: 'Alert stok berhasil dimuat.', data });
}

module.exports = { revenue, stockAlerts, validateRevenueQuery };
