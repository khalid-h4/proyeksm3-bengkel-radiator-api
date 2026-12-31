'use strict';

const { pool } = require('../config/database');

const SORT_COLUMNS = Object.freeze({ name: 'name', price: 'price', estimated_duration: 'estimated_duration', created_at: 'created_at' });
const UPDATE_COLUMNS = Object.freeze({
  name: 'name', description: 'description', price: 'price',
  estimated_duration: 'estimated_duration', is_active: 'is_active'
});

function whereClause(q = '') {
  const conditions = ['is_active = TRUE'];
  const params = [];
  if (q) {
    conditions.push('(INSTR(LOWER(name), LOWER(?)) > 0 OR INSTR(LOWER(description), LOWER(?)) > 0 OR INSTR(LOWER(estimated_duration), LOWER(?)) > 0)');
    params.push(q, q, q);
  }
  return { sql: conditions.join(' AND '), params };
}

async function list(options) {
  const where = whereClause(options.q);
  const [countRows] = await pool.execute(
    `SELECT COUNT(*) AS total_items FROM services WHERE ${where.sql}`,
    where.params
  );
  const sortColumn = SORT_COLUMNS[options.sortBy] || SORT_COLUMNS.created_at;
  const direction = options.sortOrder === 'desc' ? 'DESC' : 'ASC';
  const [rows] = await pool.execute(
    `SELECT service_id, name, description, price, estimated_duration, is_active
     FROM services WHERE ${where.sql}
     ORDER BY ${sortColumn} ${direction} LIMIT ? OFFSET ?`,
    [...where.params, options.pageSize, options.offset]
  );
  return { totalItems: Number(countRows[0].total_items), rows };
}

async function findActiveById(serviceId) {
  const [rows] = await pool.execute(
    `SELECT service_id, name, description, price, estimated_duration, is_active
     FROM services WHERE service_id = ? AND is_active = TRUE LIMIT 1`,
    [serviceId]
  );
  return rows[0] || null;
}

async function findById(serviceId) {
  const [rows] = await pool.execute(
    `SELECT service_id, name, description, price, estimated_duration, is_active
     FROM services WHERE service_id = ? LIMIT 1`,
    [serviceId]
  );
  return rows[0] || null;
}

async function create(service) {
  await pool.execute(
    `INSERT INTO services (service_id, name, description, price, estimated_duration, is_active)
     VALUES (?, ?, ?, ?, ?, TRUE)`,
    [service.service_id, service.name, service.description, service.price, service.estimated_duration]
  );
  return findById(service.service_id);
}

async function update(serviceId, changes) {
  const entries = Object.entries(changes).filter(([key]) => Object.hasOwn(UPDATE_COLUMNS, key));
  const assignments = entries.map(([key]) => `${UPDATE_COLUMNS[key]} = ?`);
  const values = entries.map(([, value]) => value);
  await pool.execute(
    `UPDATE services SET ${assignments.join(', ')} WHERE service_id = ?`,
    [...values, serviceId]
  );
  return findById(serviceId);
}

async function deactivate(serviceId) {
  await pool.execute('UPDATE services SET is_active = FALSE WHERE service_id = ?', [serviceId]);
  return findById(serviceId);
}

module.exports = { list, findActiveById, findById, create, update, deactivate };
