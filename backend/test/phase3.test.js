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
process.env.JWT_SECRET = 'phase-three-test-secret-with-more-than-32-bytes';

const app = require('../app');
const { pool } = require('../config/database');
const userRepository = require('../repositories/userRepository');
const sparepartRepository = require('../repositories/sparepartRepository');
const serviceRepository = require('../repositories/serviceRepository');

const server = app.listen(0, '127.0.0.1');

after(async () => {
  if (server.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  await pool.end();
});

test('Phase 3 catalog and user CRUD, validation, pagination, auth and role policy', async () => {
  if (!server.listening) await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const admin = { user_id: '51', username: 'admin01', full_name: 'Admin Uji', role: 'Admin', is_active: true };
  const cashier = { user_id: '52', username: 'kasir01', full_name: 'Kasir Uji', role: 'Kasir', is_active: true };
  userRepository.findActiveById = async (id) => id === admin.user_id ? admin : id === cashier.user_id ? cashier : null;
  const tokenFor = (user) => jwt.sign(
    { username: user.username, role: user.role }, process.env.JWT_SECRET,
    { subject: user.user_id, issuer: 'bengkel-radiator-sony-jaya-api', audience: 'bengkel-radiator-sony-jaya-client', expiresIn: 3600 }
  );
  const adminToken = tokenFor(admin);
  const cashierToken = tokenFor(cashier);

  async function request(method, path, token, body) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(`${baseUrl}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { response, body: await response.json() };
  }

  const sparepartRow = {
    sparepart_id: 'SP-006', name: 'Tutup Radiator Baru', category: 'Sparepart',
    purchase_price: '35000.00', selling_price: '50000.00', stock_quantity: 10,
    minimum_stock: 3, stock_status: 'Tersedia', is_active: 1
  };
  let listOptions;
  sparepartRepository.list = async (options) => {
    listOptions = options;
    return { totalItems: 1, rows: [{ ...sparepartRow, stock_status: 'Menipis' }] };
  };
  sparepartRepository.findActiveById = async () => sparepartRow;
  sparepartRepository.findById = async () => sparepartRow;
  let createdSparepart = false;
  sparepartRepository.create = async () => { createdSparepart = true; return sparepartRow; };
  let updatedSparepart;
  sparepartRepository.update = async (id, changes) => { updatedSparepart = { id, changes }; return { ...sparepartRow, ...changes }; };
  sparepartRepository.deactivate = async () => ({ ...sparepartRow, is_active: 0 });

  const filtered = await request(
    'GET', '/api/v1/spareparts?page=2&page_size=5&q=Selang&stock_status=Menipis&sort_by=name&sort_order=desc', adminToken
  );
  assert.equal(filtered.response.status, 200);
  assert.equal(filtered.body.meta.page, 2);
  assert.equal(filtered.body.meta.page_size, 5);
  assert.equal(listOptions.stockStatus, 'Menipis');
  assert.equal(listOptions.q, 'Selang');
  assert.equal(listOptions.sortBy, 'name');
  assert.equal(listOptions.sortOrder, 'desc');
  assert.equal(filtered.body.data[0].selling_price, 50000);

  const unsafeSort = await request('GET', '/api/v1/spareparts?sort_by=name%3BDROP%20TABLE%20users', adminToken);
  assert.equal(unsafeSort.response.status, 400);
  assert.equal(unsafeSort.body.success, false);

  const cashierRead = await request('GET', '/api/v1/spareparts/SP-006', cashierToken);
  assert.equal(cashierRead.response.status, 200);
  const cashierWrite = await request('POST', '/api/v1/spareparts', cashierToken, {
    sparepart_id: 'SP-006', name: 'Tutup Radiator', category: 'Sparepart',
    purchase_price: 35000, selling_price: 50000, stock_quantity: 10, minimum_stock: 3
  });
  assert.equal(cashierWrite.response.status, 403);
  assert.equal(createdSparepart, false);

  const invalidSparepart = await request('POST', '/api/v1/spareparts', adminToken, {
    sparepart_id: 'SP-006', name: 'Tutup Radiator', category: 'Sparepart',
    purchase_price: -1, selling_price: 50000, stock_quantity: 10, minimum_stock: 3, secret: true
  });
  assert.equal(invalidSparepart.response.status, 422);
  assert.equal(createdSparepart, false);

  const newSparepart = await request('POST', '/api/v1/spareparts', adminToken, {
    sparepart_id: 'SP-006', name: 'Tutup Radiator Baru', category: 'Sparepart',
    purchase_price: 35000, selling_price: 50000, stock_quantity: 10, minimum_stock: 3
  });
  assert.equal(newSparepart.response.status, 201);
  assert.equal(newSparepart.body.data.is_active, true);

  const patchedSparepart = await request('PATCH', '/api/v1/spareparts/SP-006', adminToken, { stock_quantity: 4 });
  assert.equal(patchedSparepart.response.status, 200);
  assert.deepEqual(updatedSparepart.changes, { stock_quantity: 4 });
  const deactivatedSparepart = await request('DELETE', '/api/v1/spareparts/SP-006', adminToken);
  assert.equal(deactivatedSparepart.response.status, 200);
  assert.equal(deactivatedSparepart.body.data.is_active, false);

  const serviceRow = {
    service_id: 'JS-005', name: 'Pemeriksaan Kebocoran', description: 'Pemeriksaan sambungan.',
    price: '65000.00', estimated_duration: '30-45 menit', is_active: 1
  };
  serviceRepository.list = async () => ({ totalItems: 1, rows: [serviceRow] });
  serviceRepository.findActiveById = async () => serviceRow;
  serviceRepository.findById = async () => serviceRow;
  serviceRepository.create = async () => serviceRow;
  serviceRepository.update = async (id, changes) => ({ ...serviceRow, ...changes });
  serviceRepository.deactivate = async () => ({ ...serviceRow, is_active: 0 });

  const serviceList = await request('GET', '/api/v1/services?q=kebocoran', cashierToken);
  assert.equal(serviceList.response.status, 200);
  assert.equal(serviceList.body.data[0].price, 65000);
  const serviceCreate = await request('POST', '/api/v1/services', adminToken, {
    service_id: 'JS-005', name: 'Pemeriksaan Kebocoran', description: 'Pemeriksaan sambungan.',
    price: 65000, estimated_duration: '30-45 menit'
  });
  assert.equal(serviceCreate.response.status, 201);
  const servicePatch = await request('PATCH', '/api/v1/services/JS-005', adminToken, { price: 70000 });
  assert.equal(servicePatch.response.status, 200);
  const serviceDelete = await request('DELETE', '/api/v1/services/JS-005', adminToken);
  assert.equal(serviceDelete.response.status, 200);
  assert.equal(serviceDelete.body.data.is_active, false);

  userRepository.list = async () => ({ totalItems: 1, rows: [{ ...admin, user_id: 51 }] });
  userRepository.findById = async () => ({ ...admin, user_id: 51 });
  let savedUser;
  userRepository.createUser = async (value) => {
    savedUser = value;
    return { user_id: 53, username: value.username, full_name: value.full_name, role: value.role, is_active: true };
  };
  userRepository.withProfileLock = async (id, callback) => callback(admin, {
    countActiveAdminsForUpdate: async () => 1,
    updateProfile: async (changes) => ({ ...admin, ...changes })
  });
  let updatedHash;
  userRepository.updatePassword = async (id, hash) => { updatedHash = hash; return true; };

  const kasirCannotReadUsers = await request('GET', '/api/v1/users', cashierToken);
  assert.equal(kasirCannotReadUsers.response.status, 403);
  const userList = await request('GET', '/api/v1/users?page=1&page_size=10&q=admin', adminToken);
  assert.equal(userList.response.status, 200);
  assert.equal(Object.hasOwn(userList.body.data[0], 'password_hash'), false);
  const newUser = await request('POST', '/api/v1/users', adminToken, {
    username: 'kasir02', password: 'Secure-test-password-123', full_name: 'Kasir Kedua', role: 'Kasir'
  });
  assert.equal(newUser.response.status, 201);
  assert.match(savedUser.password_hash, /^\$2[aby]\$/);
  assert.equal(Object.hasOwn(newUser.body.data, 'password_hash'), false);
  const userDetail = await request('GET', '/api/v1/users/51', adminToken);
  assert.equal(userDetail.response.status, 200);

  const lastAdmin = await request('PATCH', '/api/v1/users/51', adminToken, { is_active: false });
  assert.equal(lastAdmin.response.status, 409);
  const passwordUpdate = await request('PATCH', '/api/v1/users/53/password', adminToken, {
    password: 'Replacement-password-123'
  });
  assert.equal(passwordUpdate.response.status, 200);
  assert.equal(passwordUpdate.body.data.password_updated, true);
  assert.match(updatedHash, /^\$2[aby]\$/);
  assert.equal(JSON.stringify(passwordUpdate.body).includes('Replacement-password-123'), false);
});
