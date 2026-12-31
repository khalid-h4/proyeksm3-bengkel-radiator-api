'use strict';

const { pool } = require('../config/database');
const toPublicUser = require('../utils/publicUser');

const SORT_COLUMNS = Object.freeze({ username: 'username', full_name: 'full_name', role: 'role', is_active: 'is_active', created_at: 'created_at' });
const PROFILE_COLUMNS = Object.freeze({ full_name: 'full_name', role: 'role', is_active: 'is_active' });

async function findByUsername(username) {
  const [rows] = await pool.execute(
    `SELECT user_id, username, password_hash, full_name, role, is_active
     FROM users WHERE username = ? LIMIT 1`,
    [username]
  );
  return rows[0] || null;
}

async function findActiveById(userId) {
  const [rows] = await pool.execute(
    `SELECT user_id, username, full_name, role, is_active
     FROM users WHERE user_id = ? AND is_active = TRUE LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

async function findById(userId) {
  const [rows] = await pool.execute(
    `SELECT user_id, username, full_name, role, is_active
     FROM users WHERE user_id = ? LIMIT 1`,
    [userId]
  );
  return rows[0] ? { ...toPublicUser(rows[0]), is_active: Boolean(rows[0].is_active) } : null;
}

async function list(options) {
  const conditions = [];
  const params = [];
  if (options.q) {
    conditions.push('(INSTR(LOWER(username), LOWER(?)) > 0 OR INSTR(LOWER(full_name), LOWER(?)) > 0)');
    params.push(options.q, options.q);
  }
  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  const [countRows] = await pool.execute(`SELECT COUNT(*) AS total_items FROM users${where}`, params);
  const sortColumn = SORT_COLUMNS[options.sortBy] || SORT_COLUMNS.created_at;
  const direction = options.sortOrder === 'desc' ? 'DESC' : 'ASC';
  const [rows] = await pool.execute(
    `SELECT user_id, username, full_name, role, is_active FROM users${where}
     ORDER BY ${sortColumn} ${direction} LIMIT ? OFFSET ?`,
    [...params, options.pageSize, options.offset]
  );
  return {
    totalItems: Number(countRows[0].total_items),
    rows: rows.map((row) => ({ ...toPublicUser(row), is_active: Boolean(row.is_active) }))
  };
}

async function createUser(user) {
  const [result] = await pool.execute(
    `INSERT INTO users (username, password_hash, full_name, role, is_active)
     VALUES (?, ?, ?, ?, TRUE)`,
    [user.username, user.password_hash, user.full_name, user.role]
  );
  return findById(result.insertId);
}

async function updatePassword(userId, passwordHash) {
  const [result] = await pool.execute(
    'UPDATE users SET password_hash = ? WHERE user_id = ?',
    [passwordHash, userId]
  );
  return result.affectedRows > 0;
}

async function withProfileLock(userId, callback) {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT user_id, username, full_name, role, is_active
       FROM users WHERE user_id = ? FOR UPDATE`,
      [userId]
    );
    const current = rows[0] ? { ...toPublicUser(rows[0]), is_active: Boolean(rows[0].is_active) } : null;
    const transactionRepository = {
      async countActiveAdminsForUpdate() {
        const [adminRows] = await connection.execute(
          'SELECT user_id FROM users WHERE role = ? AND is_active = TRUE FOR UPDATE',
          ['Admin']
        );
        return adminRows.length;
      },
      async updateProfile(changes) {
        const entries = Object.entries(changes).filter(([key]) => Object.hasOwn(PROFILE_COLUMNS, key));
        const assignments = entries.map(([key]) => `${PROFILE_COLUMNS[key]} = ?`);
        const values = entries.map(([, value]) => value);
        await connection.execute(
          `UPDATE users SET ${assignments.join(', ')} WHERE user_id = ?`,
          [...values, userId]
        );
        const [updatedRows] = await connection.execute(
          'SELECT user_id, username, full_name, role, is_active FROM users WHERE user_id = ? LIMIT 1',
          [userId]
        );
        const updated = updatedRows[0];
        return { ...toPublicUser(updated), is_active: Boolean(updated.is_active) };
      }
    };

    const result = await callback(current, transactionRepository);
    await connection.commit();
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  findByUsername, findActiveById, findById, list, createUser, updatePassword, withProfileLock
};
