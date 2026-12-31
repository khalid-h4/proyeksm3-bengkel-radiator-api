'use strict';

const customerRepository = require('../repositories/customerRepository');

function publicId(value) {
  const raw = String(value);
  const numeric = Number(raw);
  return Number.isSafeInteger(numeric) ? numeric : raw;
}

function mapCustomer(row) {
  return { customer_id: publicId(row.customer_id), name: row.name, phone: row.phone };
}

async function list(options) {
  const result = await customerRepository.list(options);
  return { ...result, rows: result.rows.map(mapCustomer) };
}

async function get(customerId) {
  const customer = await customerRepository.findById(customerId);
  if (!customer) return null;
  const vehicles = await customerRepository.listVehicles(customerId);
  return {
    ...mapCustomer(customer),
    vehicles: vehicles.map((vehicle) => ({
      vehicle_id: publicId(vehicle.vehicle_id),
      plate_number: vehicle.plate_number,
      brand: vehicle.brand,
      model: vehicle.model
    }))
  };
}

module.exports = { list, get };
