'use strict';

function validateText(value, field, maxLength, fields, required = false) {
  if (value === undefined) {
    if (required) fields[field] = 'Field wajib diisi.';
    return undefined;
  }
  if (typeof value !== 'string') {
    fields[field] = 'Field harus berupa teks.';
    return undefined;
  }
  const normalized = value.trim();
  if (normalized.length < 1 || normalized.length > maxLength) {
    fields[field] = `Field wajib diisi dan maksimal ${maxLength} karakter.`;
    return undefined;
  }
  return normalized;
}

function validateMoney(value, field, fields, required = false) {
  if (value === undefined) {
    if (required) fields[field] = 'Field wajib diisi.';
    return undefined;
  }
  const stringValue = typeof value === 'number' ? String(value) : '';
  const valid = Number.isFinite(value) && value >= 0 && value <= 9999999999999.99
    && /^\d+(?:\.\d{1,2})?$/.test(stringValue);
  if (!valid) {
    fields[field] = 'Nilai harus berupa angka nonnegatif dengan maksimal dua angka desimal.';
    return undefined;
  }
  return value;
}

function validateUnsignedInteger(value, field, fields, required = false) {
  if (value === undefined) {
    if (required) fields[field] = 'Field wajib diisi.';
    return undefined;
  }
  if (!Number.isInteger(value) || value < 0 || value > 4294967295) {
    fields[field] = 'Nilai harus bilangan bulat nonnegatif dalam batas INT UNSIGNED.';
    return undefined;
  }
  return value;
}

function validateBoolean(value, field, fields) {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    fields[field] = 'Field harus bernilai boolean.';
    return undefined;
  }
  return value;
}

function validateRole(value, field, fields, required = false) {
  if (value === undefined) {
    if (required) fields[field] = 'Field wajib diisi.';
    return undefined;
  }
  if (!['Admin', 'Kasir'].includes(value)) {
    fields[field] = 'Role hanya boleh Admin atau Kasir.';
    return undefined;
  }
  return value;
}

function validatePassword(value, field, fields, required = false) {
  if (value === undefined) {
    if (required) fields[field] = 'Field wajib diisi.';
    return undefined;
  }
  if (typeof value !== 'string') {
    fields[field] = 'Password harus berupa teks.';
    return undefined;
  }
  const bytes = Buffer.byteLength(value, 'utf8');
  if (bytes < 12 || bytes > 72) {
    fields[field] = 'Password harus memiliki panjang 12-72 byte.';
    return undefined;
  }
  return value;
}

module.exports = { validateText, validateMoney, validateUnsignedInteger, validateBoolean, validateRole, validatePassword };
