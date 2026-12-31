'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.DB_HOST = '127.0.0.1';
process.env.DB_PORT = '3306';
process.env.DB_USER = 'automated_test';
process.env.DB_PASSWORD = 'not-a-real-database-password';
process.env.DB_NAME = 'automated_test';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.JWT_SECRET = 'phase-four-test-secret-with-more-than-32-bytes';

const app = require('../app');
const { pool } = require('../config/database');
const userRepository = require('../repositories/userRepository');
const customerRepository = require('../repositories/customerRepository');
const serviceOrderRepository = require('../repositories/serviceOrderRepository');

const server = app.listen(0, '127.0.0.1');

after(async () => {
  if (server.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  await pool.end();
});

test('Phase 4 customers, service orders, status and parts stay within scope', async () => {
  if (!server.listening) await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const cashier = { user_id: '61', username: 'kasir01', full_name: 'Kasir Uji', role: 'Kasir', is_active: true };
  userRepository.findActiveById = async (id) => id === cashier.user_id ? cashier : null;
  const token = jwt.sign(
    { username: cashier.username, role: cashier.role }, process.env.JWT_SECRET,
    { subject: cashier.user_id, issuer: 'bengkel-radiator-sony-jaya-api', audience: 'bengkel-radiator-sony-jaya-client', expiresIn: 3600 }
  );
  async function request(method, path, body, authToken = token) {
    const headers = authToken ? { authorization: `Bearer ${authToken}` } : {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(`${baseUrl}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { response, body: await response.json() };
  }

  customerRepository.list = async (options) => ({
    totalItems: 1,
    rows: [{ customer_id: '261', name: 'Budi Santoso', phone: null }],
    options
  });
  customerRepository.findById = async () => ({ customer_id: '261', name: 'Budi Santoso', phone: null });
  customerRepository.listVehicles = async () => [
    { vehicle_id: '261', plate_number: 'L 1234 AB', brand: 'Toyota', model: 'Avanza' }
  ];
  const customerList = await request('GET', '/api/v1/customers?q=Budi&page=1&page_size=5');
  assert.equal(customerList.response.status, 200);
  assert.equal(customerList.body.data[0].customer_id, 261);
  const customerDetail = await request('GET', '/api/v1/customers/261');
  assert.equal(customerDetail.response.status, 200);
  assert.equal(customerDetail.body.data.vehicles[0].plate_number, 'L 1234 AB');
  const noAuth = await request('GET', '/api/v1/customers', undefined, null);
  assert.equal(noAuth.response.status, 401);

  const state = { order: null, parts: [], stockQuantity: 18, plateConflict: false, serviceActive: true };
  const service = { service_id: 'JS-001', name: 'Servis / Kuras Radiator', price: '150000.00' };
  const partNames = new Map([
    ['SP-001', 'Tutup Radiator 0.9'],
    ['SP-003', 'Coolant Radiator 1L']
  ]);
  let transactionCalls = 0;
  serviceOrderRepository.withTransaction = async (work) => {
    transactionCalls += 1;
    const tx = {
      findActiveService: async () => state.serviceActive ? service : null,
      findVehicleByPlate: async () => state.plateConflict ? {
        vehicle_id: '800', customer_id: '801', plate_number: 'AG 1234 AB', brand: 'Honda', model: 'Brio',
        customer_name: 'Pemilik Lain', customer_phone: null
      } : null,
      findCustomerByIdentity: async () => null,
      createCustomer: async (name, phone) => {
        state.customer = { customer_id: '701', name, phone };
        return state.customer;
      },
      createVehicle: async (customerId, vehicle) => {
        state.vehicle = { vehicle_id: '702', customer_id: customerId, ...vehicle };
        return state.vehicle;
      },
      createOrder: async (order) => {
        state.order = {
          ...order, customer_name: state.customer.name, customer_phone: state.customer.phone,
          plate_number: state.vehicle.plate_number, brand: state.vehicle.brand, model: state.vehicle.model,
          status: 'Menunggu', finalized_transaction_id: null
        };
      },
      findOrderForUpdate: async () => state.order,
      findActiveSpareparts: async (ids) => ids.filter((id) => partNames.has(id)).map((id) => ({ sparepart_id: id, name: partNames.get(id) })),
      replaceOrderParts: async (orderId, items) => {
        state.parts = items.map((item) => ({ ...item, name: partNames.get(item.sparepart_id) }));
      },
      updateOrderStatus: async (orderId, status) => { state.order.status = status; }
    };
    return work(tx);
  };
  serviceOrderRepository.findOrderById = async () => state.order && ({
    service_order_id: state.order.service_order_id,
    customer_id: state.order.customer_id,
    customer_name: state.order.customer_name,
    customer_phone: state.order.customer_phone,
    vehicle_id: state.order.vehicle_id,
    plate_number: state.order.plate_number,
    brand: state.order.brand,
    model: state.order.model,
    service_id: service.service_id,
    service_name: service.name,
    service_price: service.price,
    complaint: state.order.complaint,
    service_date: state.order.service_date,
    status: state.order.status,
    finalized_transaction_id: state.order.finalized_transaction_id
  });
  serviceOrderRepository.listOrderParts = async () => state.parts;
  serviceOrderRepository.listOrders = async (options) => ({
    totalItems: 1,
    rows: [await serviceOrderRepository.findOrderById(state.order.service_order_id)],
    options
  });

  const registrationBody = {
    customer: { name: 'Nadia Putri', phone: null },
    vehicle: { plate_number: 'ag 1234 ab', brand: 'Toyota', model: 'Avanza' },
    service_id: 'JS-001', complaint: 'Radiator cepat panas', service_date: '2026-12-25'
  };
  const created = await request('POST', '/api/v1/service-orders', registrationBody);
  assert.equal(created.response.status, 201);
  assert.equal(created.body.data.status, 'Menunggu');
  assert.equal(created.body.data.parts.length, 0);
  assert.equal(created.body.data.vehicle.plate_number, 'AG 1234 AB');
  assert.match(created.body.data.service_order_id, /^SRV-[A-Z0-9-]+$/);
  assert.equal(state.stockQuantity, 18);

  const callsAfterCreate = transactionCalls;
  const invalidDate = await request('POST', '/api/v1/service-orders', { ...registrationBody, service_date: '2026-02-30' });
  assert.equal(invalidDate.response.status, 422);
  assert.equal(transactionCalls, callsAfterCreate);

  const filteredQueue = await request('GET', '/api/v1/service-orders?status=Menunggu&from=2026-12-01&to=2026-12-31&page_size=10');
  assert.equal(filteredQueue.response.status, 200);
  assert.equal(filteredQueue.body.meta.page_size, 10);
  const detail = await request('GET', `/api/v1/service-orders/${created.body.data.service_order_id}`);
  assert.equal(detail.response.status, 200);
  assert.equal(detail.body.data.customer.name, 'Nadia Putri');

  const invalidStatus = await request('PATCH', `/api/v1/service-orders/${state.order.service_order_id}/status`, { status: 'Batal' });
  assert.equal(invalidStatus.response.status, 422);
  const completed = await request('PATCH', `/api/v1/service-orders/${state.order.service_order_id}/status`, { status: 'Selesai' });
  assert.equal(completed.response.status, 200);
  assert.equal(completed.body.data.status, 'Selesai');

  const duplicateParts = await request('PUT', `/api/v1/service-orders/${state.order.service_order_id}/parts`, {
    items: [{ sparepart_id: 'SP-001', quantity: 1 }, { sparepart_id: 'SP-001', quantity: 2 }]
  });
  assert.equal(duplicateParts.response.status, 422);
  const assignedParts = await request('PUT', `/api/v1/service-orders/${state.order.service_order_id}/parts`, {
    items: [{ sparepart_id: 'SP-001', quantity: 1 }, { sparepart_id: 'SP-003', quantity: 2 }]
  });
  assert.equal(assignedParts.response.status, 200);
  assert.equal(assignedParts.body.data.parts.length, 2);
  assert.equal(state.stockQuantity, 18);

  state.order.finalized_transaction_id = 'TRX-ALREADY';
  const lockedStatus = await request('PATCH', `/api/v1/service-orders/${state.order.service_order_id}/status`, { status: 'Menunggu' });
  assert.equal(lockedStatus.response.status, 409);
  const lockedParts = await request('PUT', `/api/v1/service-orders/${state.order.service_order_id}/parts`, { items: [] });
  assert.equal(lockedParts.response.status, 409);

  state.order.finalized_transaction_id = null;
  state.plateConflict = true;
  const collision = await request('POST', '/api/v1/service-orders', registrationBody);
  assert.equal(collision.response.status, 409);
  state.plateConflict = false;
  state.serviceActive = false;
  const unavailableService = await request('POST', '/api/v1/service-orders', registrationBody);
  assert.equal(unavailableService.response.status, 404);

});
