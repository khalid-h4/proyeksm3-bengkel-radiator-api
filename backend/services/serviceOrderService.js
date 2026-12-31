'use strict';

const { randomBytes } = require('node:crypto');
const serviceOrderRepository = require('../repositories/serviceOrderRepository');
const HttpError = require('../utils/httpError');
const { isDuplicateEntry } = require('../utils/dbErrors');

const ALLOWED_STATUSES = Object.freeze(['Menunggu', 'Sedang dikerjakan', 'Selesai']);

function publicId(value) {
  const raw = String(value);
  const numeric = Number(raw);
  return Number.isSafeInteger(numeric) ? numeric : raw;
}

function mapOrder(row, parts) {
  const mapped = {
    service_order_id: row.service_order_id,
    customer: {
      customer_id: publicId(row.customer_id),
      name: row.customer_name,
      phone: row.customer_phone
    },
    vehicle: {
      vehicle_id: publicId(row.vehicle_id),
      plate_number: row.plate_number,
      brand: row.brand,
      model: row.model
    },
    service: {
      service_id: row.service_id,
      name: row.service_name,
      price: Number(row.service_price)
    },
    complaint: row.complaint,
    service_date: String(row.service_date).slice(0, 10),
    status: row.status,
    finalized_transaction_id: row.finalized_transaction_id
  };
  if (parts !== undefined) {
    mapped.parts = parts.map((part) => ({
      sparepart_id: part.sparepart_id,
      name: part.name,
      quantity: Number(part.quantity)
    }));
  }
  return mapped;
}

function orderId() {
  return `SRV-${Date.now().toString(36).toUpperCase()}-${randomBytes(5).toString('hex').toUpperCase()}`;
}

function sameText(left, right) {
  return String(left).trim().toLocaleLowerCase() === String(right).trim().toLocaleLowerCase();
}

async function list(options) {
  const result = await serviceOrderRepository.listOrders(options);
  return { ...result, rows: result.rows.map((row) => mapOrder(row)) };
}

async function get(serviceOrderId) {
  const order = await serviceOrderRepository.findOrderById(serviceOrderId);
  if (!order) return null;
  const parts = await serviceOrderRepository.listOrderParts(serviceOrderId);
  return mapOrder(order, parts);
}

async function register(input, userId) {
  const id = orderId();
  try {
    const created = await serviceOrderRepository.withTransaction(async (tx) => {
      const service = await tx.findActiveService(input.service_id);
      if (!service) throw new HttpError(404, 'Jasa tidak ditemukan atau tidak aktif.');

      let customer;
      let vehicle = await tx.findVehicleByPlate(input.vehicle.plate_number);
      if (vehicle) {
        const nameMatches = sameText(vehicle.customer_name, input.customer.name);
        const phoneMatches = input.customer.phone === null || vehicle.customer_phone === input.customer.phone;
        const brandMatches = sameText(vehicle.brand, input.vehicle.brand);
        const modelMatches = sameText(vehicle.model, input.vehicle.model);
        if (!nameMatches || !phoneMatches || !brandMatches || !modelMatches) {
          throw new HttpError(409, 'Nomor polisi sudah terdaftar dengan detail pelanggan atau kendaraan berbeda.');
        }
        customer = {
          customer_id: vehicle.customer_id,
          name: vehicle.customer_name,
          phone: vehicle.customer_phone
        };
      } else {
        customer = await tx.findCustomerByIdentity(input.customer.name, input.customer.phone);
        if (!customer) customer = await tx.createCustomer(input.customer.name, input.customer.phone);
        vehicle = await tx.createVehicle(customer.customer_id, input.vehicle);
      }

      const serviceOrderId = id;
      await tx.createOrder({
        service_order_id: serviceOrderId,
        customer_id: customer.customer_id,
        vehicle_id: vehicle.vehicle_id,
        service_id: service.service_id,
        complaint: input.complaint,
        service_date: input.service_date,
        created_by: userId
      });
      return {
        service_order_id: serviceOrderId,
        customer,
        vehicle,
        service,
        complaint: input.complaint,
        service_date: input.service_date,
        status: 'Menunggu',
        finalized_transaction_id: null
      };
    });
    return mapOrder({
      service_order_id: created.service_order_id,
      customer_id: created.customer.customer_id,
      customer_name: created.customer.name,
      customer_phone: created.customer.phone,
      vehicle_id: created.vehicle.vehicle_id,
      plate_number: created.vehicle.plate_number,
      brand: created.vehicle.brand,
      model: created.vehicle.model,
      service_id: created.service.service_id,
      service_name: created.service.name,
      service_price: created.service.price,
      complaint: created.complaint,
      service_date: created.service_date,
      status: created.status,
      finalized_transaction_id: created.finalized_transaction_id
    }, []);
  } catch (error) {
    if (isDuplicateEntry(error)) throw new HttpError(409, 'ID order atau nomor polisi sudah digunakan.');
    throw error;
  }
}

async function updateStatus(serviceOrderId, status) {
  if (!ALLOWED_STATUSES.includes(status)) throw new HttpError(422, 'Status order tidak valid.');
  const found = await serviceOrderRepository.withTransaction(async (tx) => {
    const order = await tx.findOrderForUpdate(serviceOrderId);
    if (!order) return false;
    if (order.finalized_transaction_id !== null) {
      throw new HttpError(409, 'Status order yang sudah difinalisasi tidak dapat diubah.');
    }
    await tx.updateOrderStatus(serviceOrderId, status);
    return true;
  });
  if (!found) return null;
  return get(serviceOrderId);
}

async function replaceParts(serviceOrderId, items) {
  const result = await serviceOrderRepository.withTransaction(async (tx) => {
    const order = await tx.findOrderForUpdate(serviceOrderId);
    if (!order) return 'not_found';
    if (order.finalized_transaction_id !== null) {
      throw new HttpError(409, 'Sparepart order yang sudah difinalisasi tidak dapat diubah.');
    }
    const activeParts = await tx.findActiveSpareparts(items.map((item) => item.sparepart_id));
    const activeIds = new Set(activeParts.map((part) => part.sparepart_id));
    const missingIds = items.map((item) => item.sparepart_id).filter((partId) => !activeIds.has(partId));
    if (missingIds.length) {
      const fields = Object.fromEntries(missingIds.map((partId) => [partId, 'Sparepart tidak ditemukan atau tidak aktif.']));
      throw new HttpError(404, 'Sparepart tidak ditemukan atau tidak aktif.', { fields });
    }
    await tx.replaceOrderParts(serviceOrderId, items);
    return 'updated';
  });
  if (result === 'not_found') return null;
  return get(serviceOrderId);
}

module.exports = { list, get, register, updateStatus, replaceParts, ALLOWED_STATUSES };
