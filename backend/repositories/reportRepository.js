'use strict';

const { pool } = require('../config/database');

async function getRevenueReport({ start, end }) {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const values = ['Lunas', `${start} 00:00:00`, `${end} 00:00:00`];
    const [summaryRows] = await connection.execute(
      `SELECT COUNT(*) AS transaction_count, COALESCE(SUM(total), 0) AS total_revenue
       FROM transactions WHERE status = ? AND transaction_date >= ? AND transaction_date < ?`,
      values
    );
    const [breakdownRows] = await connection.execute(
      `SELECT COALESCE(SUM(CASE WHEN ti.item_type = 'Sparepart' THEN ti.line_total ELSE 0 END), 0) AS sparepart_revenue,
              COALESCE(SUM(CASE WHEN ti.item_type = 'Jasa Servis' THEN ti.line_total ELSE 0 END), 0) AS service_revenue
       FROM transaction_items ti JOIN transactions t ON t.transaction_id = ti.transaction_id
       WHERE t.status = ? AND t.transaction_date >= ? AND t.transaction_date < ?`,
      values
    );
    const [unavailableRows] = await connection.execute(
      `SELECT COUNT(*) AS detail_unavailable_count,
              COALESCE(SUM(t.total), 0) AS detail_unavailable_amount
       FROM transactions t
       WHERE t.status = ? AND t.transaction_date >= ? AND t.transaction_date < ?
         AND NOT EXISTS (
           SELECT 1 FROM transaction_items ti WHERE ti.transaction_id = t.transaction_id
         )`,
      values
    );
    await connection.commit();
    transactionStarted = false;
    return {
      ...summaryRows[0],
      ...breakdownRows[0],
      ...unavailableRows[0]
    };
  } catch (error) {
    if (transactionStarted) await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function getStockAlerts() {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [summaryRows] = await connection.execute(
      `SELECT COALESCE(SUM(stock_quantity > minimum_stock), 0) AS tersedia,
              COALESCE(SUM(stock_quantity > 0 AND stock_quantity <= minimum_stock), 0) AS menipis,
              COALESCE(SUM(stock_quantity = 0), 0) AS habis
       FROM spareparts WHERE is_active = TRUE`
    );
    const [items] = await connection.execute(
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
    await connection.commit();
    transactionStarted = false;
    return { summary: summaryRows[0], items };
  } catch (error) {
    if (transactionStarted) await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { getRevenueReport, getStockAlerts };
