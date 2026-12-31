'use strict';

const bcrypt = require('bcryptjs');
const userRepository = require('../repositories/userRepository');
const HttpError = require('../utils/httpError');
const { isDuplicateEntry } = require('../utils/dbErrors');

async function list(options) {
  return userRepository.list(options);
}

async function get(userId) {
  return userRepository.findById(userId);
}

async function create(user) {
  const passwordHash = await bcrypt.hash(user.password, 12);
  try {
    return await userRepository.createUser({
      username: user.username,
      password_hash: passwordHash,
      full_name: user.full_name,
      role: user.role
    });
  } catch (error) {
    if (isDuplicateEntry(error)) throw new HttpError(409, 'Username sudah digunakan.');
    throw error;
  }
}

async function update(userId, changes) {
  const result = await userRepository.withProfileLock(userId, async (current, transactionRepository) => {
    if (!current) return null;
    const nextRole = changes.role === undefined ? current.role : changes.role;
    const nextActive = changes.is_active === undefined ? current.is_active : changes.is_active;
    const removesLastAdmin = current.role === 'Admin' && current.is_active
      && (nextRole !== 'Admin' || nextActive !== true);
    if (removesLastAdmin) {
      const activeAdmins = await transactionRepository.countActiveAdminsForUpdate();
      if (activeAdmins <= 1) {
        throw new HttpError(409, 'Admin aktif terakhir tidak dapat dinonaktifkan atau diturunkan rolenya.');
      }
    }
    return transactionRepository.updateProfile(changes);
  });
  if (!result) throw new HttpError(404, 'User tidak ditemukan.');
  return result;
}

async function updatePassword(userId, password) {
  const passwordHash = await bcrypt.hash(password, 12);
  const updated = await userRepository.updatePassword(userId, passwordHash);
  if (!updated) throw new HttpError(404, 'User tidak ditemukan.');
  return { user_id: Number.isSafeInteger(Number(userId)) ? Number(userId) : userId, password_updated: true };
}

module.exports = { list, get, create, update, updatePassword };
