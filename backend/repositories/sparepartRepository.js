'use strict';

const { pool } = require('../config/database');

const STATUS_CASE = "CASE WHEN stock_quantity = 0 THEN 'Habis' WHEN stock_quantity <= minimum_stock THEN 'Menipis' ELSE 'Tersedia' END";
const SORT_COLUMNS = Object.freeze({
  name: 'name', selling_price: 'selling_price', stock_quantity: 'stock_quantity',
  minimum_stock: 'minimum_stock', created_at: 'created_at'
});
const UPDATE_COLUMNS = Object.freeze({
  name: 'name', category: 'category', purchase_price: 'purchase_price',
  selling_price: 'selling_price', stock_quantity: 'stock_quantity',
  minimum_stock: 'minimum_stock', is_active: 'is_active'
});

function whereClause({ q = '', stockStatus = '' }) {
  const conditions = ['is_active = TRUE'];
  const params = [];
  if (q) {
    conditions.push('(INSTR(LOWER(name), LOWER(?)) > 0 OR INSTR(LOWER(category), LOWER(?)) > 0)');
    params.push(q, q);
  }
  if (stockStatus) {
    conditions.push(`${STATUS_CASE} = ?`);
    params.push(stockStatus);
  }
  return { sql: conditions.join(' AND '), params };
}

async function list(options) {
  const where = whereClause(options);
  const [countRows] = await pool.execute(
    `SELECT COUNT(*) AS total_items FROM spareparts WHERE ${where.sql}`,
    where.params
  );
  const sortColumn = SORT_COLUMNS[options.sortBy] || SORT_COLUMNS.created_at;
  const direction = options.sortOrder === 'desc' ? 'DESC' : 'ASC';
  const [rows] = await pool.execute(
    `SELECT sparepart_id, name, category, purchase_price, selling_price,
            stock_quantity, minimum_stock, ${STATUS_CASE} AS stock_status, is_active
     FROM spareparts WHERE ${where.sql}
     ORDER BY ${sortColumn} ${direction} LIMIT ? OFFSET ?`,
    [...where.params, options.pageSize, options.offset]
  );
  return { totalItems: Number(countRows[0].total_items), rows };
}

async function findActiveById(sparepartId) {
  const [rows] = await pool.execute(
    `SELECT sparepart_id, name, category, purchase_price, selling_price,
            stock_quantity, minimum_stock, ${STATUS_CASE} AS stock_status, is_active
     FROM spareparts WHERE sparepart_id = ? AND is_active = TRUE LIMIT 1`,
    [sparepartId]
  );
  return rows[0] || null;
}

async function findById(sparepartId) {
  const [rows] = await pool.execute(
    `SELECT sparepart_id, name, category, purchase_price, selling_price,
            stock_quantity, minimum_stock, ${STATUS_CASE} AS stock_status, is_active
     FROM spareparts WHERE sparepart_id = ? LIMIT 1`,
    [sparepartId]
  );
  return rows[0] || null;
}

async function create(sparepart) {
  await pool.execute(
    `INSERT INTO spareparts
     (sparepart_id, name, category, purchase_price, selling_price, stock_quantity, minimum_stock, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
    [sparepart.sparepart_id, sparepart.name, sparepart.category, sparepart.purchase_price,
      sparepart.selling_price, sparepart.stock_quantity, sparepart.minimum_stock]
  );
  return findById(sparepart.sparepart_id);
}

async function update(sparepartId, changes) {
  const entries = Object.entries(changes).filter(([key]) => Object.hasOwn(UPDATE_COLUMNS, key));
  const assignments = entries.map(([key]) => `${UPDATE_COLUMNS[key]} = ?`);
  const values = entries.map(([, value]) => value);
  await pool.execute(
    `UPDATE spareparts SET ${assignments.join(', ')} WHERE sparepart_id = ?`,
    [...values, sparepartId]
  );
  return findById(sparepartId);
}

async function deactivate(sparepartId) {
  await pool.execute('UPDATE spareparts SET is_active = FALSE WHERE sparepart_id = ?', [sparepartId]);
  return findById(sparepartId);
}

module.exports = { list, findActiveById, findById, create, update, deactivate };
