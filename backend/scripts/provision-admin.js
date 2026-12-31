'use strict';

const bcrypt = require('bcryptjs');

function validateProvisioningInput() {
  const username = process.env.ADMIN_USERNAME;
  const fullName = process.env.ADMIN_FULL_NAME;
  const password = process.env.ADMIN_PASSWORD;
  const fields = [username, fullName, password];
  if (fields.some((value) => typeof value !== 'string' || value.trim() === '')) {
    throw new Error('ADMIN_USERNAME, ADMIN_FULL_NAME, dan ADMIN_PASSWORD wajib disediakan.');
  }
  if (username.trim().length > 64 || fullName.trim().length > 120) {
    throw new Error('Panjang username atau nama lengkap tidak sesuai skema.');
  }
  const passwordBytes = Buffer.byteLength(password, 'utf8');
  if (passwordBytes < 12 || passwordBytes > 72) {
    throw new Error('Password Admin harus 12-72 byte.');
  }
  return { username: username.trim(), fullName: fullName.trim(), password };
}

async function provision() {
  const { username, fullName, password } = validateProvisioningInput();
  const passwordHash = await bcrypt.hash(password, 12);
  const { pool } = require('../config/database');
  const connection = await pool.getConnection();
  let lockAcquired = false;
  let transactionStarted = false;

  try {
    const [lockRows] = await connection.execute(
      'SELECT GET_LOCK(?, 10) AS lock_acquired',
      ['sony_jaya_initial_admin_provisioning']
    );
    lockAcquired = Number(lockRows[0].lock_acquired) === 1;
    if (!lockAcquired) throw new Error('Provisioning lock tidak tersedia.');

    await connection.beginTransaction();
    transactionStarted = true;
    const [existingUsers] = await connection.execute(
      'SELECT user_id FROM users LIMIT 1 FOR UPDATE'
    );
    if (existingUsers.length > 0) {
      throw new Error('Provisioning hanya diizinkan saat tabel users masih kosong.');
    }

    await connection.execute(
      'INSERT INTO users (username, password_hash, full_name, role, is_active) VALUES (?, ?, ?, ?, TRUE)',
      [username, passwordHash, fullName, 'Admin']
    );
    await connection.commit();
    transactionStarted = false;
    console.log('Admin pertama berhasil dibuat.');
  } finally {
    if (transactionStarted) await connection.rollback().catch(() => {});
    if (lockAcquired) {
      await connection.execute(
        'SELECT RELEASE_LOCK(?)',
        ['sony_jaya_initial_admin_provisioning']
      ).catch(() => {});
    }
    connection.release();
    await pool.end();
  }
}

provision().catch(() => {
  console.error('Provisioning gagal. Periksa environment, schema, dan ketersediaan database.');
  process.exitCode = 1;
});
