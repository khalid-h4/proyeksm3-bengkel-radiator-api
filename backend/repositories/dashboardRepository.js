'use strict';

const { pool } = require('../config/database');

async function getTodayTransactions(start, end) {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS transaction_count,
            COALESCE(SUM(CASE WHEN status = ? THEN 1 ELSE 0 END), 0) AS paid_transaction_count,
            COALESCE(SUM(CASE WHEN status = ? THEN total ELSE 0 END), 0) AS revenue
     FROM transactions
     WHERE transaction_date >= ? AND transaction_date < ?`,
    ['Lunas', 'Lunas', start, end]
  );
  return rows[0];
}

async function getServiceQueueCounts() {
  const [rows] = await pool.execute(
    'SELECT status, COUNT(*) AS item_count FROM service_orders GROUP BY status'
  );
  return rows;
}

async function getStockSummary() {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS total_items,
            COALESCE(SUM(stock_quantity > minimum_stock), 0) AS tersedia,
            COALESCE(SUM(stock_quantity > 0 AND stock_quantity <= minimum_stock), 0) AS menipis,
            COALESCE(SUM(stock_quantity = 0), 0) AS habis
     FROM spareparts WHERE is_active = TRUE`
  );
  return rows[0];
}

async function getStockAlerts() {
  const [rows] = await pool.execute(
    `SELECT sparepart_id, name, stock_quantity, minimum_stock,
            CASE
              WHEN stock_quantity = 0 THEN 'Habis'
              WHEN stock_quantity <= minimum_stock THEN 'Menipis'
              ELSE 'Tersedia'
            END AS stock_status
     FROM spareparts
     WHERE is_active = TRUE AND stock_quantity <= minimum_stock
     ORDER BY stock_quantity ASC, name ASC`
  );
  return rows;
}

module.exports = { getTodayTransactions, getServiceQueueCounts, getStockSummary, getStockAlerts };
