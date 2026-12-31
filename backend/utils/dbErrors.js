'use strict';

function isDuplicateEntry(error) {
  return Boolean(error && (error.code === 'ER_DUP_ENTRY' || error.errno === 1062));
}

module.exports = { isDuplicateEntry };
