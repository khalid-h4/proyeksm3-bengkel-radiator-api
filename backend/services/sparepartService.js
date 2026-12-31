'use strict';

const sparepartRepository = require('../repositories/sparepartRepository');
const HttpError = require('../utils/httpError');
const { isDuplicateEntry } = require('../utils/dbErrors');

function mapSparepart(row) {
  if (!row) return null;
  return {
    sparepart_id: row.sparepart_id,
    name: row.name,
    category: row.category,
    purchase_price: Number(row.purchase_price),
    selling_price: Number(row.selling_price),
    stock_quantity: Number(row.stock_quantity),
    minimum_stock: Number(row.minimum_stock),
    stock_status: row.stock_status,
    is_active: Boolean(row.is_active)
  };
}

async function list(options) {
  const result = await sparepartRepository.list(options);
  return { ...result, rows: result.rows.map(mapSparepart) };
}

async function get(sparepartId) {
  return mapSparepart(await sparepartRepository.findActiveById(sparepartId));
}

async function create(sparepart) {
  try {
    return mapSparepart(await sparepartRepository.create(sparepart));
  } catch (error) {
    if (isDuplicateEntry(error)) throw new HttpError(409, 'ID sparepart sudah digunakan.');
    throw error;
  }
}

async function update(sparepartId, changes) {
  const result = await sparepartRepository.update(sparepartId, changes);
  if (!result) throw new HttpError(404, 'Sparepart tidak ditemukan.');
  return mapSparepart(result);
}

async function deactivate(sparepartId) {
  const result = await sparepartRepository.deactivate(sparepartId);
  if (!result) throw new HttpError(404, 'Sparepart tidak ditemukan.');
  return mapSparepart(result);
}

module.exports = { list, get, create, update, deactivate };
