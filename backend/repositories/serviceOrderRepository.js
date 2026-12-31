'use strict';

const { pool } = require('../config/database');

const SORT_COLUMNS = Object.freeze({
  service_order_id: 'so.service_order_id', service_date: 'so.service_date',
  status: 'so.status', created_at: 'so.created_at'
});
const ORDER_SELECT = `SELECT so.service_order_id, so.customer_id, c.name AS customer_name, c.phone AS customer_phone,
  so.vehicle_id, v.plate_number, v.brand, v.model, so.service_id, s.name AS service_name,
  s.price AS service_price, so.complaint, so.service_date, so.status, so.finalized_transaction_id
  FROM service_orders so
  JOIN customers c ON c.customer_id = so.customer_id
  JOIN vehicles v ON v.vehicle_id = so.vehicle_id
  JOIN services s ON s.service_id = so.service_id`;

function orderWhere(options) {
  const conditions = [];
  const params = [];
  if (options.status) {
    conditions.push('so.status = ?');
    params.push(options.status);
  }
  if (options.from) {
    conditions.push('so.service_date >= ?');
    params.push(options.from);
  }
  if (options.to) {
    conditions.push('so.service_date <= ?');
    params.push(options.to);
  }
  if (options.q) {
    conditions.push(`(INSTR(LOWER(so.service_order_id), LOWER(?)) > 0
      OR INSTR(LOWER(c.name), LOWER(?)) > 0
      OR INSTR(LOWER(COALESCE(c.phone, '')), LOWER(?)) > 0
      OR INSTR(LOWER(v.plate_number), LOWER(?)) > 0)`);
    params.push(options.q, options.q, options.q, options.q);
  }
  return { sql: conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '', params };
}

async function listOrders(options) {
  const where = orderWhere(options);
  const fromAndJoins = `FROM service_orders so
    JOIN customers c ON c.customer_id = so.customer_id
    JOIN vehicles v ON v.vehicle_id = so.vehicle_id
    JOIN services s ON s.service_id = so.service_id`;
  const [countRows] = await pool.execute(
    `SELECT COUNT(*) AS total_items ${fromAndJoins}${where.sql}`,
    where.params
  );
  const sortColumn = SORT_COLUMNS[options.sortBy] || SORT_COLUMNS.created_at;
  const direction = options.sortOrder === 'desc' ? 'DESC' : 'ASC';
  const [rows] = await pool.execute(
    `${ORDER_SELECT}${where.sql} ORDER BY ${sortColumn} ${direction}, so.service_order_id ASC LIMIT ? OFFSET ?`,
    [...where.params, options.pageSize, options.offset]
  );
  return { totalItems: Number(countRows[0].total_items), rows };
}

async function findOrderById(serviceOrderId) {
  const [rows] = await pool.execute(`${ORDER_SELECT} WHERE so.service_order_id = ? LIMIT 1`, [serviceOrderId]);
  return rows[0] || null;
}

async function listOrderParts(serviceOrderId) {
  const [rows] = await pool.execute(
    `SELECT op.sparepart_id, sp.name, op.quantity
     FROM service_order_parts op JOIN spareparts sp ON sp.sparepart_id = op.sparepart_id
     WHERE op.service_order_id = ? ORDER BY sp.name ASC`,
    [serviceOrderId]
  );
  return rows;
}

async function withTransaction(work) {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const transactionRepository = {
      async findActiveService(serviceId) {
        const [rows] = await connection.execute(
          `SELECT service_id, name, price FROM services
           WHERE service_id = ? AND is_active = TRUE LIMIT 1 FOR UPDATE`,
          [serviceId]
        );
        return rows[0] || null;
      },
      async findVehicleByPlate(plateNumber) {
        const [rows] = await connection.execute(
          `SELECT v.vehicle_id, v.customer_id, v.plate_number, v.brand, v.model,
                  c.name AS customer_name, c.phone AS customer_phone
           FROM vehicles v JOIN customers c ON c.customer_id = v.customer_id
           WHERE v.plate_number = ? LIMIT 1 FOR UPDATE`,
          [plateNumber]
        );
        return rows[0] || null;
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
      async createVehicle(customerId, vehicle) {
        const [result] = await connection.execute(
          'INSERT INTO vehicles (customer_id, plate_number, brand, model) VALUES (?, ?, ?, ?)',
          [customerId, vehicle.plate_number, vehicle.brand, vehicle.model]
        );
        return { vehicle_id: result.insertId, customer_id: customerId, ...vehicle };
      },
      async createOrder(order) {
        await connection.execute(
          `INSERT INTO service_orders
           (service_order_id, customer_id, vehicle_id, service_id, complaint, service_date, status, created_by)
           VALUES (?, ?, ?, ?, ?, ?, 'Menunggu', ?)`,
          [order.service_order_id, order.customer_id, order.vehicle_id, order.service_id,
            order.complaint, order.service_date, order.created_by]
        );
      },
      async findOrderForUpdate(serviceOrderId) {
        const [rows] = await connection.execute(
          `SELECT service_order_id, status, finalized_transaction_id
           FROM service_orders WHERE service_order_id = ? LIMIT 1 FOR UPDATE`,
          [serviceOrderId]
        );
        return rows[0] || null;
      },
      async findActiveSpareparts(sparepartIds) {
        if (sparepartIds.length === 0) return [];
        const ids = [...sparepartIds].sort();
        const placeholders = ids.map(() => '?').join(', ');
        const [rows] = await connection.execute(
          `SELECT sparepart_id, name FROM spareparts
           WHERE is_active = TRUE AND sparepart_id IN (${placeholders})
           ORDER BY sparepart_id ASC FOR UPDATE`,
          ids
        );
        return rows;
      },
      async replaceOrderParts(serviceOrderId, items) {
        await connection.execute('DELETE FROM service_order_parts WHERE service_order_id = ?', [serviceOrderId]);
        for (const item of items) {
          await connection.execute(
            `INSERT INTO service_order_parts (service_order_id, sparepart_id, quantity)
             VALUES (?, ?, ?)`,
            [serviceOrderId, item.sparepart_id, item.quantity]
          );
        }
      },
      async updateOrderStatus(serviceOrderId, status) {
        await connection.execute(
          'UPDATE service_orders SET status = ? WHERE service_order_id = ?',
          [status, serviceOrderId]
        );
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

module.exports = { listOrders, findOrderById, listOrderParts, withTransaction };
