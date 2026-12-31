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
process.env.JWT_SECRET = 'phase-six-test-secret-with-more-than-32-bytes';

const app = require('../app');
const { pool } = require('../config/database');
const userRepository = require('../repositories/userRepository');
const transactionRepository = require('../repositories/transactionReadRepository');
const reportRepository = require('../repositories/reportRepository');

const server = app.listen(0, '127.0.0.1');
after(async () => {
  if (server.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await pool.end();
});

test('Phase 6 history, legacy receipt, validation, revenue range, stock report and RBAC', async () => {
  if (!server.listening) await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const admin = { user_id: '81', username: 'admin01', full_name: 'Admin Uji', role: 'Admin', is_active: true };
  userRepository.findActiveById = async (id) => id === admin.user_id ? admin : null;
  const token = jwt.sign({ username: admin.username, role: admin.role }, process.env.JWT_SECRET, {
    subject: admin.user_id, issuer: 'bengkel-radiator-sony-jaya-api',
    audience: 'bengkel-radiator-sony-jaya-client', expiresIn: 3600
  });
  const headers = { authorization: `Bearer ${token}` };
  const legacy = {
    transaction_id: 'TRX-1201', customer_id: '261', customer_name: 'Andi Saputra',
    cashier_user_id: null, cashier_name: null, service_order_id: null,
    transaction_type: 'Penjualan', transaction_date: '2026-12-11 10:24:00',
    subtotal: null, total: '128000.00', paid_amount: null, change_amount: null, status: 'Lunas'
  };
  const originals = {
    list: transactionRepository.list, findById: transactionRepository.findById,
    listItems: transactionRepository.listItems,
    revenue: reportRepository.getRevenueReport, stock: reportRepository.getStockAlerts
  };
  let capturedOptions;
  let capturedRange;
  transactionRepository.list = async (options) => {
    capturedOptions = options;
    return { totalItems: 1, rows: [{ ...legacy, detail_available: 0 }] };
  };
  transactionRepository.findById = async () => legacy;
  transactionRepository.listItems = async () => [];
  reportRepository.getRevenueReport = async (range) => {
    capturedRange = range;
    return { transaction_count: 3, total_revenue: '391000.00', sparepart_revenue: '0.00', service_revenue: '0.00', detail_unavailable_count: 3, detail_unavailable_amount: '391000.00' };
  };
  reportRepository.getStockAlerts = async () => ({
    summary: { tersedia: 3, menipis: 1, habis: 1 },
    items: [{ sparepart_id: 'SP-002', name: 'Selang Radiator Universal', stock_quantity: 3, minimum_stock: 5, stock_status: 'Menipis' }]
  });
  try {
    let response = await fetch(`${baseUrl}/api/v1/transactions?from=2026-12-10&to=2026-12-11&type=Penjualan`, { headers });
    let body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data[0].transaction_id, 'TRX-1201');
    assert.equal(capturedOptions.toExclusive, '2026-12-12');
    assert.equal(capturedOptions.type, 'Penjualan');

    response = await fetch(`${baseUrl}/api/v1/transactions/TRX-1201`, { headers });
    body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.data.customer_name, 'Andi Saputra');
    assert.equal(body.data.transaction_date, '2026-12-11T10:24:00+07:00');
    assert.deepEqual(body.data.items, []);
    assert.equal(body.data.subtotal, null);
    assert.equal(body.data.paid_amount, null);
    assert.equal(body.data.detail_available, false);

    response = await fetch(`${baseUrl}/api/v1/transactions/TRX-1201/receipt`, { headers });
    body = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(body.data.workshop, { name: 'Bengkel Radiator Sony Jaya', location: 'Kabupaten Kediri' });
    assert.equal(body.data.total, 128000);
    assert.equal(body.data.paid_amount, null);

    response = await fetch(`${baseUrl}/api/v1/reports/revenue?period=custom&from=2026-12-10&to=2026-12-11`, { headers });
    body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.data.total_revenue, 391000);
    assert.equal(body.data.transaction_count, 3);
    assert.equal(body.data.detail_unavailable_amount, 391000);
    assert.equal(capturedRange.end, '2026-12-12');

    response = await fetch(`${baseUrl}/api/v1/reports/stock-alerts`, { headers });
    body = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(body.data.summary, { tersedia: 3, menipis: 1, habis: 1 });

    response = await fetch(`${baseUrl}/api/v1/reports/revenue?period=month&month=2026-13`, { headers });
    body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.success, false);

    response = await fetch(`${baseUrl}/api/v1/reports/stock-alerts`);
    assert.equal(response.status, 401);
  } finally {
    transactionRepository.list = originals.list;
    transactionRepository.findById = originals.findById;
    transactionRepository.listItems = originals.listItems;
    reportRepository.getRevenueReport = originals.revenue;
    reportRepository.getStockAlerts = originals.stock;
  }
});
