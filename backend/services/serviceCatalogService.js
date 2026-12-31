'use strict';

const serviceRepository = require('../repositories/serviceRepository');
const HttpError = require('../utils/httpError');
const { isDuplicateEntry } = require('../utils/dbErrors');

function mapService(row) {
  if (!row) return null;
  return {
    service_id: row.service_id,
    name: row.name,
    description: row.description,
    price: Number(row.price),
    estimated_duration: row.estimated_duration,
    is_active: Boolean(row.is_active)
  };
}

async function list(options) {
  const result = await serviceRepository.list(options);
  return { ...result, rows: result.rows.map(mapService) };
}

async function get(serviceId) {
  return mapService(await serviceRepository.findActiveById(serviceId));
}

async function create(service) {
  try {
    return mapService(await serviceRepository.create(service));
  } catch (error) {
    if (isDuplicateEntry(error)) throw new HttpError(409, 'ID jasa sudah digunakan.');
    throw error;
  }
}

async function update(serviceId, changes) {
  const result = await serviceRepository.update(serviceId, changes);
  if (!result) throw new HttpError(404, 'Jasa tidak ditemukan.');
  return mapService(result);
}

async function deactivate(serviceId) {
  const result = await serviceRepository.deactivate(serviceId);
  if (!result) throw new HttpError(404, 'Jasa tidak ditemukan.');
  return mapService(result);
}

module.exports = { list, get, create, update, deactivate };
