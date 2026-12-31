'use strict';

const { pool } = require('../config/database');

function placeholders(count) {
  return Array.from({ length: count }, () => '?').join(', ');
}

async function withTransaction(work) {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const transactionRepository = {
      async lockActiveSpareparts(sparepartIds) {
        if (sparepartIds.length === 0) return [];
        const ids = [...sparepartIds].sort();
        const [rows] = await connection.execute(
          `SELECT sparepart_id, name, selling_price, stock_quantity
           FROM spareparts
           WHERE is_active = TRUE AND sparepart_id IN (${placeholders(ids.length)})
           ORDER BY sparepart_id ASC FOR UPDATE`,
          ids
        );
        return rows;
      },
      async lockActiveServices(serviceIds) {
        if (serviceIds.length === 0) return [];
        const ids = [...serviceIds].sort();
        const [rows] = await connection.execute(
          `SELECT service_id, name, price
           FROM services
           WHERE is_active = TRUE AND service_id IN (${placeholders(ids.length)})
           ORDER BY service_id ASC FOR UPDATE`,
          ids
        );
        return rows;
      },
      async findCustomerByIdentity(name, phone) {
        const [rows] = await connection.execute(
          `SELECT customer_id, name, phone FROM customers
           WHERE name = ? AND phone <=> ? ORDER BY customer_id ASC LIMIT 1 FOR UPDATE`,
          [name, phone]
        );
        return rows[0] || null;
      },
      async createCustomer(name, phone) {
        const [result] = await connection.execute(
          'INSERT INTO customers (name, phone) VALUES (?, ?)',
          [name, phone]
        );
        return { customer_id: result.insertId, name, phone };
      },
      async decrementStock(sparepartId, quantity) {
        const [result] = await connection.execute(
          `UPDATE spareparts
           SET stock_quantity = stock_quantity - ?
           WHERE sparepart_id = ? AND stock_quantity >= ?`,
          [quantity, sparepartId, quantity]
        );
        return result.affectedRows === 1;
      },
      async insertTransaction(transaction) {
        await connection.execute(
          `INSERT INTO transactions
           (transaction_id, customer_id, cashier_user_id, service_order_id, transaction_type,
            transaction_date, subtotal, total, paid_amount, change_amount, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Lunas')`,
          [transaction.transaction_id, transaction.customer_id, transaction.cashier_user_id,
            transaction.service_order_id, transaction.transaction_type, transaction.transaction_date,
            transaction.subtotal, transaction.total, transaction.paid_amount, transaction.change_amount]
        );
      },
      async insertItems(transactionId, items) {
        if (items.length === 0) return;
        const tuple = '(?, ?, ?, ?, ?, ?, ?)';
        const values = [];
        for (const item of items) {
          values.push(transactionId, item.item_type, item.reference_id, item.name_snapshot,
            item.quantity, item.unit_price, item.line_total);
        }
        await connection.execute(
          `INSERT INTO transaction_items
           (transaction_id, item_type, reference_id, name_snapshot, quantity, unit_price, line_total)
           VALUES ${items.map(() => tuple).join(', ')}`,
          values
        );
      },
      async lockServiceOrder(serviceOrderId) {
        const [rows] = await connection.execute(
          `SELECT service_order_id, customer_id, service_id, status, finalized_transaction_id
           FROM service_orders WHERE service_order_id = ? LIMIT 1 FOR UPDATE`,
          [serviceOrderId]
        );
        return rows[0] || null;
      },
      async lockServiceOrderParts(serviceOrderId) {
        const [rows] = await connection.execute(
          `SELECT sparepart_id, quantity FROM service_order_parts
           WHERE service_order_id = ?
           ORDER BY sparepart_id ASC FOR UPDATE`,
          [serviceOrderId]
        );
        return rows;
      },
      async lockSparepartsForFinalization(sparepartIds) {
        if (sparepartIds.length === 0) return [];
        const ids = [...sparepartIds].sort();
        const [rows] = await connection.execute(
          `SELECT sparepart_id, name, selling_price, stock_quantity
           FROM spareparts WHERE sparepart_id IN (${placeholders(ids.length)})
           ORDER BY sparepart_id ASC FOR UPDATE`,
          ids
        );
        return rows;
      },
      async lockServiceForFinalization(serviceId) {
        const [rows] = await connection.execute(
          'SELECT service_id, name, price FROM services WHERE service_id = ? LIMIT 1 FOR UPDATE',
          [serviceId]
        );
        return rows[0] || null;
      },
      async findCustomer(customerId) {
        const [rows] = await connection.execute(
          'SELECT customer_id, name, phone FROM customers WHERE customer_id = ? LIMIT 1',
          [customerId]
        );
        return rows[0] || null;
      },
      async linkFinalizedOrder(serviceOrderId, transactionId) {
        const [result] = await connection.execute(
          `UPDATE service_orders
           SET finalized_transaction_id = ?
           WHERE service_order_id = ? AND status = 'Selesai' AND finalized_transaction_id IS NULL`,
          [transactionId, serviceOrderId]
        );
        return result.affectedRows === 1;
      }
    };

    const result = await work(transactionRepository);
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

module.exports = { withTransaction };
