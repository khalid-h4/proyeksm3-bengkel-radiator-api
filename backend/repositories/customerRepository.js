'use strict';

const { pool } = require('../config/database');

async function list(options) {
  const conditions = [];
  const params = [];
  if (options.q) {
    conditions.push('(INSTR(LOWER(name), LOWER(?)) > 0 OR INSTR(LOWER(COALESCE(phone, \'\')), LOWER(?)) > 0)');
    params.push(options.q, options.q);
  }
  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  const [countRows] = await pool.execute(`SELECT COUNT(*) AS total_items FROM customers${where}`, params);
  const sortColumn = options.sortBy === 'created_at' ? 'created_at' : 'name';
  const direction = options.sortOrder === 'desc' ? 'DESC' : 'ASC';
  const [rows] = await pool.execute(
    `SELECT customer_id, name, phone FROM customers${where}
     ORDER BY ${sortColumn} ${direction}, customer_id ASC LIMIT ? OFFSET ?`,
    [...params, options.pageSize, options.offset]
  );
  return { totalItems: Number(countRows[0].total_items), rows };
}

async function findById(customerId) {
  const [rows] = await pool.execute(
    'SELECT customer_id, name, phone FROM customers WHERE customer_id = ? LIMIT 1',
    [customerId]
  );
  return rows[0] || null;
}

async function listVehicles(customerId) {
  const [rows] = await pool.execute(
    `SELECT vehicle_id, plate_number, brand, model FROM vehicles
     WHERE customer_id = ? ORDER BY vehicle_id ASC`,
    [customerId]
  );
  return rows;
}

module.exports = { list, findById, listVehicles };
