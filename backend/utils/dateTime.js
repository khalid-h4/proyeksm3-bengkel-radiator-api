'use strict';

function formatMysqlDate(value) {
  if (value === null || value === undefined) return null;
  return String(value).slice(0, 10);
}

function formatMysqlDateTimeJakarta(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value);
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(raw)) return raw;
  return `${raw.replace(' ', 'T').slice(0, 19)}+07:00`;
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (Number(value.slice(0, 4)) < 1000) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function nextIsoDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

module.exports = { formatMysqlDate, formatMysqlDateTimeJakarta, isValidIsoDate, nextIsoDate };
