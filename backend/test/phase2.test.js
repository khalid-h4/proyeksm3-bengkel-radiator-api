'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.DB_HOST = '127.0.0.1';
process.env.DB_PORT = '3306';
process.env.DB_USER = 'automated_test';
process.env.DB_PASSWORD = 'not-a-real-database-password';
process.env.DB_NAME = 'automated_test';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.JWT_SECRET = 'phase-two-test-secret-with-more-than-32-bytes';

const app = require('../app');
const userRepository = require('../repositories/userRepository');
const dashboardRepository = require('../repositories/dashboardRepository');
const authorizeRoles = require('../middleware/authorizeRoles');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');

const server = app.listen(0, '127.0.0.1');
let baseUrl;

after(async () => {
  if (server.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  await pool.end();
});

test('Phase 2 authentication, role checks, dashboard envelope, and rate limit', async () => {
  if (!server.listening) await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const admin = {
    user_id: '41', username: 'admin01', password_hash: await bcrypt.hash('admin-test-password-123', 4),
    full_name: 'Admin Uji', role: 'Admin', is_active: true
  };
  const cashier = {
    user_id: '42', username: 'kasir01', password_hash: await bcrypt.hash('cashier-test-password-123', 4),
    full_name: 'Kasir Uji', role: 'Kasir', is_active: true
  };
  const inactive = {
    user_id: '43', username: 'inactive01', password_hash: await bcrypt.hash('inactive-test-password-123', 4),
    full_name: 'Akun Nonaktif', role: 'Kasir', is_active: false
  };
  const accounts = new Map([admin, cashier, inactive].map((user) => [user.username, user]));
  userRepository.findByUsername = async (username) => accounts.get(username) || null;
  userRepository.findActiveById = async (userId) => {
    const user = [...accounts.values()].find((candidate) => candidate.user_id === String(userId));
    return user && user.is_active ? user : null;
  };

  dashboardRepository.getTodayTransactions = async () => ({
    transaction_count: '0', paid_transaction_count: '0', revenue: '0.00'
  });
  dashboardRepository.getServiceQueueCounts = async () => [
    { status: 'Menunggu', item_count: '1' },
    { status: 'Sedang dikerjakan', item_count: '1' },
    { status: 'Selesai', item_count: '1' }
  ];
  dashboardRepository.getStockSummary = async () => ({ tersedia: '3', menipis: '1', habis: '1' });
  dashboardRepository.getStockAlerts = async () => [
    { sparepart_id: 'SP-002', name: 'Selang Radiator Universal', stock_quantity: 3, minimum_stock: 5, stock_status: 'Menipis' },
    { sparepart_id: 'SP-004', name: 'Klem Selang Radiator', stock_quantity: 0, minimum_stock: 5, stock_status: 'Habis' }
  ];

  async function request(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, options);
    return { response, body: await response.json() };
  }

  const originalGetConnection = pool.getConnection;
  pool.getConnection = async () => ({ ping: async () => {}, release() {} });
  const readyHealth = await request('/api/v1/health');
  pool.getConnection = originalGetConnection;
  assert.equal(readyHealth.response.status, 200);
  assert.equal(readyHealth.body.success, true);
  assert.equal(readyHealth.body.data.database, 'connected');

  const login = await request('/api/v1/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin01', password: 'admin-test-password-123' })
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.body.success, true);
  assert.equal(login.body.data.user.user_id, 41);
  assert.equal(Object.hasOwn(login.body.data.user, 'password_hash'), false);
  const adminToken = login.body.data.access_token;
  const claims = jwt.decode(adminToken);
  assert.equal(claims.sub, '41');
  assert.equal(claims.role, 'Admin');
  assert.equal(claims.exp - claims.iat, 3600);

  const profile = await request('/api/v1/auth/me', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(profile.response.status, 200);
  assert.equal(profile.body.data.username, 'admin01');
  assert.equal(Object.hasOwn(profile.body.data, 'password_hash'), false);

  const wrongPassword = await request('/api/v1/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin01', password: 'wrong-password' })
  });
  assert.equal(wrongPassword.response.status, 401);

  const inactiveLogin = await request('/api/v1/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'inactive01', password: 'inactive-test-password-123' })
  });
  assert.equal(inactiveLogin.response.status, 401);

  const cashierLogin = await request('/api/v1/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'kasir01', password: 'cashier-test-password-123' })
  });
  assert.equal(cashierLogin.response.status, 200);
  const cashierToken = cashierLogin.body.data.access_token;

  const dashboard = await request('/api/v1/dashboard/summary', {
    headers: { authorization: `Bearer ${cashierToken}` }
  });
  assert.equal(dashboard.response.status, 200);
  assert.equal(dashboard.body.success, true);
  assert.match(dashboard.body.data.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(dashboard.body.data.service_queue.active_total, 2);
  assert.equal(dashboard.body.data.stock_alerts.items.length, 2);
  assert.deepEqual(dashboard.body.meta, null);

  dashboardRepository.getTodayTransactions = async () => {
    throw new Error('SELECT private transaction details');
  };
  const unexpectedDashboardError = await request('/api/v1/dashboard/summary', {
    headers: { authorization: `Bearer ${cashierToken}` }
  });
  assert.equal(unexpectedDashboardError.response.status, 500);
  assert.equal(unexpectedDashboardError.body.message, 'Terjadi kesalahan pada server.');
  assert.equal(JSON.stringify(unexpectedDashboardError.body).includes('private transaction details'), false);

  const noToken = await request('/api/v1/dashboard/summary');
  assert.equal(noToken.response.status, 401);
  assert.equal(noToken.body.success, false);

  let roleStatus;
  let roleBody;
  const roleResponse = {
    status(code) { roleStatus = code; return this; },
    json(body) { roleBody = body; return this; }
  };
  authorizeRoles('Admin')({ user: { role: 'Kasir' }, requestId: 'test-id' }, roleResponse, () => {
    assert.fail('Role Kasir should not pass an Admin-only guard.');
  });
  assert.equal(roleStatus, 403);
  assert.equal(roleBody.success, false);

  const expiredToken = jwt.sign(
    { username: 'admin01', role: 'Admin' }, process.env.JWT_SECRET,
    { subject: '41', issuer: 'bengkel-radiator-sony-jaya-api', audience: 'bengkel-radiator-sony-jaya-client', expiresIn: -1 }
  );
  const expired = await request('/api/v1/auth/me', {
    headers: { authorization: `Bearer ${expiredToken}` }
  });
  assert.equal(expired.response.status, 401);

  admin.is_active = false;
  const inactiveSession = await request('/api/v1/auth/me', {
    headers: { authorization: `Bearer ${adminToken}` }
  });
  assert.equal(inactiveSession.response.status, 401);

  const logout = await request('/api/v1/auth/logout', {
    method: 'POST', headers: { authorization: `Bearer ${cashierToken}` }
  });
  assert.equal(logout.response.status, 200);
  assert.equal(logout.body.data.token_revoked, false);

  const unknownAccount = await request('/api/v1/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'missing01', password: 'admin-test-password-123' })
  });
  assert.equal(unknownAccount.response.status, 401);

  const limited = await request('/api/v1/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin01', password: 'admin-test-password-123' })
  });
  assert.equal(limited.response.status, 429);
  assert.equal(limited.body.success, false);
});
