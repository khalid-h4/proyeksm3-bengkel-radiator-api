'use strict';

require('dotenv').config();

function required(name) {
  const value = process.env[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Konfigurasi wajib belum tersedia: ${name}.`);
  }
  return value.trim();
}

function integer(name, fallback, min, max) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Konfigurasi ${name} harus berupa bilangan bulat ${min}-${max}.`);
  }
  return value;
}

const nodeEnv = process.env.NODE_ENV || 'development';
if (!['development', 'test', 'production'].includes(nodeEnv)) {
  throw new Error('Konfigurasi NODE_ENV tidak valid.');
}

const corsOrigins = required('CORS_ORIGIN')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
  .map((origin) => {
    try {
      return new URL(origin).origin;
    } catch {
      throw new Error('Konfigurasi CORS_ORIGIN harus berisi origin URL yang valid.');
    }
  });

if (corsOrigins.length === 0) {
  throw new Error('Konfigurasi wajib belum tersedia: CORS_ORIGIN.');
}

const jwtSecret = required('JWT_SECRET');
if (Buffer.byteLength(jwtSecret, 'utf8') < 32) {
  throw new Error('Konfigurasi JWT_SECRET harus memiliki panjang minimal 32 byte.');
}

module.exports = Object.freeze({
  port: integer('PORT', 3000, 1, 65535),
  nodeEnv,
  database: Object.freeze({
    host: required('DB_HOST'),
    port: integer('DB_PORT', 3306, 1, 65535),
    user: required('DB_USER'),
    password: required('DB_PASSWORD'),
    name: required('DB_NAME'),
    connectionLimit: 10,
    connectTimeout: 10000
  }),
  corsOrigins: Object.freeze(corsOrigins),
  jwtSecret
});
