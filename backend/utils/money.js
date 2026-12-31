'use strict';

const MAX_DECIMAL_CENTS = 999999999999999n;

function toCents(value) {
  const text = typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : (typeof value === 'string' ? value : '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const cents = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
  return cents <= MAX_DECIMAL_CENTS ? cents : null;
}

function toDecimal(cents) {
  const whole = cents / 100n;
  const fraction = String(cents % 100n).padStart(2, '0');
  return `${whole}.${fraction}`;
}

function toNumber(cents) {
  return Number(cents) / 100;
}

module.exports = { MAX_DECIMAL_CENTS, toCents, toDecimal, toNumber };
