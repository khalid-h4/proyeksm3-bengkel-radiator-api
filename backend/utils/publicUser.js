'use strict';

function publicUser(row) {
  const rawId = String(row.user_id);
  const numericId = Number(rawId);
  return {
    user_id: Number.isSafeInteger(numericId) ? numericId : rawId,
    username: row.username,
    full_name: row.full_name,
    role: row.role
  };
}

module.exports = publicUser;
