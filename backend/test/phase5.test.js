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
process.env.JWT_SECRET = 'phase-five-test-secret-with-more-than-32-bytes';

const app = require('../app');
const { pool } = require('../config/database');
const userRepository = require('../repositories/userRepository');
const transactionRepository = require('../repositories/transactionRepository');

const server = app.listen(0, '127.0.0.1');

after(async () => {
  if (server.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  await pool.end();
});

test('Phase 5 atomic sales, service finalization, stock guards, snapshots and rollback behavior', async () => {
  if (!server.listening) await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const cashier = { user_id: '71', username: 'kasir01', full_name: 'Kasir Uji', role: 'Kasir', is_active: true };
  userRepository.findActiveById = async (id) => id === cashier.user_id ? cashier : null;
  const token = jwt.sign(
    { username: cashier.username, role: cashier.role }, process.env.JWT_SECRET,
    { subject: cashier.user_id, issuer: 'bengkel-radiator-sony-jaya-api', audience: 'bengkel-radiator-sony-jaya-client', expiresIn: 3600 }
  );

  const state = {
    stocks: new Map([['SP-001', 18], ['SP-002', 3], ['SP-003', 24]]),
    transactions: [],
    items: [],
    order: null,
    orderParts: [],
    failInsertItems: false
  };
  const realWithTransaction = transactionRepository.withTransaction;
  const sparepartRows = new Map([
    ['SP-001', { sparepart_id: 'SP-001', name: 'Tutup Radiator 0.9', selling_price: '45000.00' }],
    ['SP-002', { sparepart_id: 'SP-002', name: 'Selang Radiator Universal', selling_price: '85000.00' }],
    ['SP-003', { sparepart_id: 'SP-003', name: 'Coolant Radiator 1L', selling_price: '38000.00' }]
  ]);
  const serviceRows = new Map([
    ['JS-003', { service_id: 'JS-003', name: 'Perbaikan Kebocoran', price: '175000.00' }],
    ['JS-004', { service_id: 'JS-004', name: 'Pengecekan Radiator', price: '50000.00' }]
  ]);

  let queue = Promise.resolve();
  transactionRepository.withTransaction = async (work) => {
    let release;
    const prior = queue;
    queue = new Promise((resolve) => { release = resolve; });
    await prior;
    const snapshot = {
      stocks: new Map(state.stocks),
      transactions: [...state.transactions],
      items: [...state.items],
      order: state.order ? { ...state.order } : null,
      orderParts: state.orderParts.map((part) => ({ ...part }))
    };
    const tx = {
      lockActiveSpareparts: async (ids) => [...new Set(ids)].sort()
        .map((id) => sparepartRows.get(id))
        .filter(Boolean)
        .map((row) => ({ ...row, stock_quantity: state.stocks.get(row.sparepart_id) })),
      lockActiveServices: async (ids) => [...new Set(ids)].sort().map((id) => serviceRows.get(id)).filter(Boolean),
      findCustomerByIdentity: async (name, phone) => ({ customer_id: '261', name, phone }),
      createCustomer: async (name, phone) => ({ customer_id: '999', name, phone }),
      decrementStock: async (id, quantity) => {
        const current = state.stocks.get(id);
        if (current === undefined || current < quantity) return false;
        state.stocks.set(id, current - quantity);
        return true;
      },
      insertTransaction: async (row) => { state.transactions.push({ ...row }); },
      insertItems: async (id, rows) => {
        if (state.failInsertItems) {
          state.failInsertItems = false;
          throw new Error('SQL transaction_items secret detail');
        }
        state.items.push(...rows.map((row) => ({ ...row, transaction_id: id })));
      },
      lockServiceOrder: async () => state.order ? { ...state.order } : null,
      lockServiceOrderParts: async () => state.orderParts.map(({ sparepart_id, quantity }) => ({ sparepart_id, quantity })),
      lockSparepartsForFinalization: async (ids) => ids.map((id) => sparepartRows.get(id)).filter(Boolean).map((row) => ({
        ...row, stock_quantity: state.stocks.get(row.sparepart_id)
      })),
      lockServiceForFinalization: async (id) => serviceRows.get(id) || null,
      findCustomer: async (id) => ({ customer_id: id, name: 'Rizky Pratama', phone: null }),
      linkFinalizedOrder: async (orderId, transactionId) => {
        if (!state.order || state.order.finalized_transaction_id !== null || state.order.status !== 'Selesai') return false;
        state.order.finalized_transaction_id = transactionId;
        return true;
      }
    };

    try {
      return await work(tx);
    } catch (error) {
      state.stocks = snapshot.stocks;
      state.transactions = snapshot.transactions;
      state.items = snapshot.items;
      state.order = snapshot.order;
      state.orderParts = snapshot.orderParts;
      throw error;
    } finally {
      release();
    }
  };

  async function request(method, path, body, authToken = token) {
    const headers = authToken ? { authorization: `Bearer ${authToken}` } : {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(`${baseUrl}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { response, body: await response.json() };
  }

  const saleBody = {
    customer: { name: 'Andi Saputra', phone: null },
    items: [
      { item_type: 'Sparepart', reference_id: 'SP-001', quantity: 2 },
      { item_type: 'Jasa Servis', reference_id: 'JS-004', quantity: 1 }
    ],
    paid_amount: 150000
  };
  const sale = await request('POST', '/api/v1/transactions/sales', saleBody);
  assert.equal(sale.response.status, 201);
  assert.equal(sale.body.success, true);
  assert.equal(sale.body.data.subtotal, 140000);
  assert.equal(sale.body.data.change_amount, 10000);
  assert.equal(sale.body.data.items[0].name_snapshot, 'Tutup Radiator 0.9');
  assert.equal(state.stocks.get('SP-001'), 16);
  assert.equal(state.transactions.length, 1);
  assert.equal(state.items.length, 2);

  const clientPrice = await request('POST', '/api/v1/transactions/sales', {
    items: [{ item_type: 'Sparepart', reference_id: 'SP-001', quantity: 1, unit_price: 1 }],
    paid_amount: 50000
  });
  assert.equal(clientPrice.response.status, 422);
  const unauthorized = await request('POST', '/api/v1/transactions/sales', saleBody, null);
  assert.equal(unauthorized.response.status, 401);

  const stockBeforeShortage = state.stocks.get('SP-002');
  const insufficientStock = await request('POST', '/api/v1/transactions/sales', {
    items: [{ item_type: 'Sparepart', reference_id: 'SP-002', quantity: 4 }], paid_amount: 500000
  });
  assert.equal(insufficientStock.response.status, 409);
  assert.equal(insufficientStock.body.data.fields['SP-002'], 'Tersedia 3, diminta 4.');
  assert.equal(state.stocks.get('SP-002'), stockBeforeShortage);

  const transactionCountBeforePaymentFailure = state.transactions.length;
  const insufficientPayment = await request('POST', '/api/v1/transactions/sales', {
    items: [{ item_type: 'Sparepart', reference_id: 'SP-001', quantity: 1 }], paid_amount: 1
  });
  assert.equal(insufficientPayment.response.status, 422);
  assert.equal(state.stocks.get('SP-001'), 16);
  assert.equal(state.transactions.length, transactionCountBeforePaymentFailure);

  const stockBeforeRollback = state.stocks.get('SP-003');
  const transactionsBeforeRollback = state.transactions.length;
  state.failInsertItems = true;
  const rollback = await request('POST', '/api/v1/transactions/sales', {
    items: [{ item_type: 'Sparepart', reference_id: 'SP-003', quantity: 2 }], paid_amount: 80000
  });
  assert.equal(rollback.response.status, 500);
  assert.equal(JSON.stringify(rollback.body).includes('SQL transaction_items secret detail'), false);
  assert.equal(state.stocks.get('SP-003'), stockBeforeRollback);
  assert.equal(state.transactions.length, transactionsBeforeRollback);

  const concurrentSaleBefore = state.transactions.length;
  const concurrentSales = await Promise.all([
    request('POST', '/api/v1/transactions/sales', {
      items: [{ item_type: 'Sparepart', reference_id: 'SP-001', quantity: 10 }], paid_amount: 500000
    }),
    request('POST', '/api/v1/transactions/sales', {
      items: [{ item_type: 'Sparepart', reference_id: 'SP-001', quantity: 10 }], paid_amount: 500000
    })
  ]);
  assert.deepEqual(concurrentSales.map((result) => result.response.status).sort(), [201, 409]);
  assert.equal(state.stocks.get('SP-001'), 6);
  assert.equal(state.transactions.length, concurrentSaleBefore + 1);

  state.order = {
    service_order_id: 'SRV-0263', customer_id: '263', service_id: 'JS-003',
    status: 'Selesai', finalized_transaction_id: null
  };
  state.orderParts = [{ sparepart_id: 'SP-003', quantity: 2, name: 'Coolant Radiator 1L', selling_price: '38000.00' }];
  const finalized = await request('POST', '/api/v1/service-orders/SRV-0263/finalize', { paid_amount: 300000 });
  assert.equal(finalized.response.status, 201);
  assert.equal(finalized.body.data.transaction_type, 'Servis');
  assert.equal(finalized.body.data.service_order_id, 'SRV-0263');
  assert.equal(finalized.body.data.total, 251000);
  assert.equal(finalized.body.data.change_amount, 49000);
  assert.equal(state.stocks.get('SP-003'), stockBeforeRollback - 2);
  assert.ok(state.order.finalized_transaction_id);

  const countAfterFinalize = state.transactions.length;
  const duplicateFinalize = await request('POST', '/api/v1/service-orders/SRV-0263/finalize', { paid_amount: 300000 });
  assert.equal(duplicateFinalize.response.status, 409);
  assert.equal(state.transactions.length, countAfterFinalize);

  state.order = { ...state.order, status: 'Sedang dikerjakan', finalized_transaction_id: null };
  const unfinished = await request('POST', '/api/v1/service-orders/SRV-0263/finalize', { paid_amount: 300000 });
  assert.equal(unfinished.response.status, 409);

  state.order = { ...state.order, status: 'Selesai', finalized_transaction_id: null };
  state.orderParts = [{ sparepart_id: 'SP-002', quantity: 4, name: 'Selang Radiator Universal', selling_price: '85000.00' }];
  const finalizeShortage = await request('POST', '/api/v1/service-orders/SRV-0263/finalize', { paid_amount: 700000 });
  assert.equal(finalizeShortage.response.status, 409);
  assert.equal(state.order.finalized_transaction_id, null);

  state.orderParts = [{ sparepart_id: 'SP-003', quantity: 1, name: 'Coolant Radiator 1L', selling_price: '38000.00' }];
  const concurrentFinalizationBefore = state.transactions.length;
  const concurrentFinalizations = await Promise.all([
    request('POST', '/api/v1/service-orders/SRV-0263/finalize', { paid_amount: 300000 }),
    request('POST', '/api/v1/service-orders/SRV-0263/finalize', { paid_amount: 300000 })
  ]);
  assert.deepEqual(concurrentFinalizations.map((result) => result.response.status).sort(), [201, 409]);
  assert.equal(state.stocks.get('SP-003'), stockBeforeRollback - 3);
  assert.equal(state.transactions.length, concurrentFinalizationBefore + 1);

  const calls = [];
  const boundQueries = [];
  const originalGetConnection = pool.getConnection;
  transactionRepository.withTransaction = realWithTransaction;
  pool.getConnection = async () => ({
    beginTransaction: async () => { calls.push('begin'); },
    execute: async (sql, values) => {
      calls.push('execute');
      boundQueries.push({ sql, values });
      return [{ affectedRows: 1 }, []];
    },
    commit: async () => { calls.push('commit'); },
    rollback: async () => { calls.push('rollback'); },
    release: () => { calls.push('release'); }
  });
  await assert.rejects(
    transactionRepository.withTransaction(async (tx) => {
      await tx.decrementStock('SP-001', 2);
      throw new Error('force rollback');
    }),
    /force rollback/
  );
  pool.getConnection = originalGetConnection;
  assert.deepEqual(calls, ['begin', 'execute', 'rollback', 'release']);
  assert.match(boundQueries[0].sql, /stock_quantity = stock_quantity - \?/);
  assert.deepEqual(boundQueries[0].values, [2, 'SP-001', 2]);
});
