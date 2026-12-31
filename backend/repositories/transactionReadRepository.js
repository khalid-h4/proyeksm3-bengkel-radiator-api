'use strict';

const { pool } = require('../config/database');

const SORT_COLUMNS = Object.freeze({
  transaction_date: 't.transaction_date', transaction_id: 't.transaction_id',
  total: 't.total', status: 't.status', transaction_type: 't.transaction_type'
});

function buildWhere(options) {
  const conditions = [];
  const values = [];
  if (options.type) {
    conditions.push('t.transaction_type = ?');
    values.push(options.type);
  }
  if (options.status) {
    conditions.push('t.status = ?');
    values.push(options.status);
  }
  if (options.from) {
    conditions.push('t.transaction_date >= ?');
    values.push(`${options.from} 00:00:00`);
  }
  if (options.toExclusive) {
    conditions.push('t.transaction_date < ?');
    values.push(`${options.toExclusive} 00:00:00`);
  }
  if (options.q) {
    conditions.push(`(INSTR(LOWER(t.transaction_id), LOWER(?)) > 0
      OR INSTR(LOWER(COALESCE(c.name, '')), LOWER(?)) > 0)`);
    values.push(options.q, options.q);
  }
  return { sql: conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '', values };
}

async function list(options) {
  const where = buildWhere(options);
  const from = 'FROM transactions t LEFT JOIN customers c ON c.customer_id = t.customer_id';
  const [countRows] = await pool.execute(`SELECT COUNT(*) AS total_items ${from}${where.sql}`, where.values);
  const sortColumn = SORT_COLUMNS[options.sortBy] || SORT_COLUMNS.transaction_date;
  const direction = options.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const [rows] = await pool.execute(
    `SELECT t.transaction_id, t.customer_id, c.name AS customer_name,
            t.cashier_user_id, u.full_name AS cashier_name, t.service_order_id,
            t.transaction_type, t.transaction_date, t.subtotal, t.total,
            t.paid_amount, t.change_amount, t.status,
            EXISTS(SELECT 1 FROM transaction_items ti WHERE ti.transaction_id = t.transaction_id) AS detail_available
     ${from} LEFT JOIN users u ON u.user_id = t.cashier_user_id${where.sql}
     ORDER BY ${sortColumn} ${direction}, t.transaction_id ASC LIMIT ? OFFSET ?`,
    [...where.values, options.pageSize, options.offset]
  );
  return { totalItems: Number(countRows[0].total_items), rows };
}

async function findById(transactionId) {
  const [rows] = await pool.execute(
    `SELECT t.transaction_id, t.customer_id, c.name AS customer_name,
            t.cashier_user_id, u.full_name AS cashier_name, t.service_order_id,
            t.transaction_type, t.transaction_date, t.subtotal, t.total,
            t.paid_amount, t.change_amount, t.status
     FROM transactions t
     LEFT JOIN customers c ON c.customer_id = t.customer_id
     LEFT JOIN users u ON u.user_id = t.cashier_user_id
     WHERE t.transaction_id = ? LIMIT 1`,
    [transactionId]
  );
  return rows[0] || null;
}

async function listItems(transactionId) {
  const [rows] = await pool.execute(
    `SELECT item_type, reference_id, name_snapshot, quantity, unit_price, line_total
     FROM transaction_items WHERE transaction_id = ? ORDER BY transaction_item_id ASC`,
    [transactionId]
  );
  return rows;
}

async function findServiceOrderForReceipt(serviceOrderId) {
  const [rows] = await pool.execute(
    `SELECT so.service_order_id, so.service_date, so.status, so.complaint,
            s.service_id, s.name AS service_name, s.price AS service_price,
            v.plate_number, v.brand, v.model
     FROM service_orders so
     JOIN services s ON s.service_id = so.service_id
     JOIN vehicles v ON v.vehicle_id = so.vehicle_id
     WHERE so.service_order_id = ? LIMIT 1`,
    [serviceOrderId]
  );
  return rows[0] || null;
}

module.exports = { list, findById, listItems, findServiceOrderForReceipt };
