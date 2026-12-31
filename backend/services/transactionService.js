'use strict';

const { randomBytes } = require('node:crypto');
const transactionRepository = require('../repositories/transactionRepository');
const HttpError = require('../utils/httpError');
const { isDuplicateEntry } = require('../utils/dbErrors');
const { MAX_DECIMAL_CENTS, toCents, toDecimal, toNumber } = require('../utils/money');
const { jakartaTimestamp } = require('../utils/response');

function transactionId() {
  return `TRX-${Date.now().toString(36).toUpperCase()}-${randomBytes(7).toString('hex').toUpperCase()}`;
}

function localTransactionDate(now) {
  return new Date(now.getTime() + 7 * 60 * 60 * 1000)
    .toISOString().slice(0, 19).replace('T', ' ');
}

function transactionNow() {
  return new Date(Math.floor(Date.now() / 1000) * 1000);
}

function publicId(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value);
  const numeric = Number(raw);
  return Number.isSafeInteger(numeric) ? numeric : raw;
}

function parsePrice(value) {
  const cents = toCents(value);
  if (cents === null) throw new Error('Harga katalog tidak valid.');
  return cents;
}

function makeLines(items, spareparts, services) {
  const sparepartById = new Map(spareparts.map((row) => [row.sparepart_id, row]));
  const serviceById = new Map(services.map((row) => [row.service_id, row]));
  const lines = [];
  let subtotalCents = 0n;

  for (const item of items) {
    const row = item.item_type === 'Sparepart'
      ? sparepartById.get(item.reference_id)
      : serviceById.get(item.reference_id);
    if (!row) continue;
    const unitPriceCents = parsePrice(item.item_type === 'Sparepart' ? row.selling_price : row.price);
    const lineTotalCents = unitPriceCents * BigInt(item.quantity);
    if (lineTotalCents > MAX_DECIMAL_CENTS) {
      throw new HttpError(422, 'Nilai item melewati batas nominal yang didukung.', {
        fields: { [item.reference_id]: 'Total item terlalu besar.' }
      });
    }
    subtotalCents += lineTotalCents;
    if (subtotalCents > MAX_DECIMAL_CENTS) {
      throw new HttpError(422, 'Total transaksi melewati batas nominal yang didukung.', {
        fields: { items: 'Total transaksi terlalu besar.' }
      });
    }
    lines.push({
      item_type: item.item_type,
      reference_id: item.reference_id,
      name_snapshot: row.name,
      quantity: item.quantity,
      unit_price: toDecimal(unitPriceCents),
      line_total: toDecimal(lineTotalCents),
      unitPriceCents,
      lineTotalCents
    });
  }

  return { lines, subtotalCents };
}

function checkPayment(paidAmount, totalCents) {
  const paidCents = toCents(paidAmount);
  if (paidCents === null) {
    throw new HttpError(422, 'Nominal pembayaran tidak valid.', {
      fields: { paid_amount: 'Nominal harus nonnegatif dengan maksimal dua angka desimal.' }
    });
  }
  if (paidCents < totalCents) {
    throw new HttpError(422, 'Pembayaran kurang dari total.', {
      fields: { paid_amount: 'Pembayaran kurang dari total.' }
    });
  }
  return { paidCents, changeCents: paidCents - totalCents };
}

function checkStock(spareparts, requestedItems) {
  const rowsById = new Map(spareparts.map((row) => [row.sparepart_id, row]));
  const shortages = {};
  for (const item of requestedItems) {
    const row = rowsById.get(item.reference_id);
    const available = row ? Number(row.stock_quantity) : 0;
    if (available < item.quantity) {
      shortages[item.reference_id] = `Tersedia ${available}, diminta ${item.quantity}.`;
    }
  }
  if (Object.keys(shortages).length) {
    throw new HttpError(409, 'Stok tidak mencukupi.', { fields: shortages });
  }
}

function missingReferences(items, rows, itemType, idField) {
  const found = new Set(rows.map((row) => row[idField]));
  const fields = {};
  for (const item of items.filter((entry) => entry.item_type === itemType)) {
    if (!found.has(item.reference_id)) fields[item.reference_id] = 'Item tidak ditemukan atau tidak aktif.';
  }
  return fields;
}

function mapResponse({ id, type, now, customer, serviceOrderId, lines, subtotalCents, paidCents, changeCents }) {
  const response = {
    transaction_id: id,
    transaction_type: type,
    transaction_date: jakartaTimestamp(now),
    customer: customer ? { customer_id: publicId(customer.customer_id), name: customer.name } : null,
    status: 'Lunas',
    subtotal: toNumber(subtotalCents),
    total: toNumber(subtotalCents),
    paid_amount: toNumber(paidCents),
    change_amount: toNumber(changeCents),
    items: lines.map((line) => ({
      item_type: line.item_type,
      reference_id: line.reference_id,
      name_snapshot: line.name_snapshot,
      quantity: line.quantity,
      unit_price: toNumber(line.unitPriceCents),
      line_total: toNumber(line.lineTotalCents)
    }))
  };
  if (serviceOrderId) response.service_order_id = serviceOrderId;
  return response;
}

async function createSale(input, cashierUserId) {
  const sparepartItems = input.items.filter((item) => item.item_type === 'Sparepart');
  const serviceItems = input.items.filter((item) => item.item_type === 'Jasa Servis');
  const sparepartIds = sparepartItems.map((item) => item.reference_id);
  const serviceIds = serviceItems.map((item) => item.reference_id);
  const id = transactionId();
  const now = transactionNow();

  try {
    return await transactionRepository.withTransaction(async (tx) => {
      const spareparts = await tx.lockActiveSpareparts(sparepartIds);
      const services = await tx.lockActiveServices(serviceIds);
      const missing = {
        ...missingReferences(input.items, spareparts, 'Sparepart', 'sparepart_id'),
        ...missingReferences(input.items, services, 'Jasa Servis', 'service_id')
      };
      if (Object.keys(missing).length) {
        throw new HttpError(404, 'Item transaksi tidak ditemukan atau tidak aktif.', { fields: missing });
      }

      checkStock(spareparts, sparepartItems);
      const { lines, subtotalCents } = makeLines(input.items, spareparts, services);
      const { paidCents, changeCents } = checkPayment(input.paid_amount, subtotalCents);

      let customer = null;
      if (input.customer) {
        customer = await tx.findCustomerByIdentity(input.customer.name, input.customer.phone);
        if (!customer) customer = await tx.createCustomer(input.customer.name, input.customer.phone);
      }

      for (const item of [...sparepartItems].sort((left, right) => left.reference_id.localeCompare(right.reference_id))) {
        const updated = await tx.decrementStock(item.reference_id, item.quantity);
        if (!updated) {
          throw new HttpError(409, 'Stok berubah saat transaksi diproses.', {
            fields: { [item.reference_id]: 'Stok tidak lagi mencukupi.' }
          });
        }
      }

      await tx.insertTransaction({
        transaction_id: id,
        customer_id: customer ? customer.customer_id : null,
        cashier_user_id: cashierUserId,
        service_order_id: null,
        transaction_type: 'Penjualan',
        transaction_date: localTransactionDate(now),
        subtotal: toDecimal(subtotalCents),
        total: toDecimal(subtotalCents),
        paid_amount: toDecimal(paidCents),
        change_amount: toDecimal(changeCents)
      });
      await tx.insertItems(id, lines);
      return mapResponse({
        id, type: 'Penjualan', now, customer, lines, subtotalCents, paidCents, changeCents
      });
    });
  } catch (error) {
    if (isDuplicateEntry(error)) throw new HttpError(409, 'ID transaksi sudah digunakan.');
    throw error;
  }
}

async function finalizeServiceOrder(serviceOrderId, paidAmount, cashierUserId) {
  const id = transactionId();
  const now = transactionNow();
  try {
    return await transactionRepository.withTransaction(async (tx) => {
      const order = await tx.lockServiceOrder(serviceOrderId);
      if (!order) throw new HttpError(404, 'Order servis tidak ditemukan.');
      if (order.status !== 'Selesai') {
        throw new HttpError(409, 'Order servis harus berstatus Selesai sebelum finalisasi.');
      }
      if (order.finalized_transaction_id !== null) {
        throw new HttpError(409, 'Order servis sudah difinalisasi.');
      }

      const assignedParts = await tx.lockServiceOrderParts(serviceOrderId);
      const lockedSpareparts = await tx.lockSparepartsForFinalization(
        assignedParts.map((part) => part.sparepart_id)
      );
      const sparepartById = new Map(lockedSpareparts.map((part) => [part.sparepart_id, part]));
      const orderParts = assignedParts.map((part) => {
        const sparepart = sparepartById.get(part.sparepart_id);
        if (!sparepart) throw new Error('Sparepart order tidak memiliki master data.');
        return { ...part, ...sparepart };
      });
      const service = await tx.lockServiceForFinalization(order.service_id);
      const customerRecord = await tx.findCustomer(order.customer_id);
      if (!service || !customerRecord) throw new Error('Order servis memiliki relasi katalog yang tidak valid.');
      const serviceCents = parsePrice(service.price);
      const serviceLineCents = serviceCents;
      if (serviceLineCents > MAX_DECIMAL_CENTS) throw new HttpError(422, 'Total servis terlalu besar.');
      const lines = [{
        item_type: 'Jasa Servis',
        reference_id: order.service_id,
        name_snapshot: service.name,
        quantity: 1,
        unit_price: toDecimal(serviceCents),
        line_total: toDecimal(serviceLineCents),
        unitPriceCents: serviceCents,
        lineTotalCents: serviceLineCents
      }];
      let totalCents = serviceLineCents;
      for (const part of orderParts) {
        const unitPriceCents = parsePrice(part.selling_price);
        const lineTotalCents = unitPriceCents * BigInt(part.quantity);
        if (lineTotalCents > MAX_DECIMAL_CENTS) {
          throw new HttpError(422, 'Nilai sparepart melewati batas nominal yang didukung.', {
            fields: { [part.sparepart_id]: 'Total item terlalu besar.' }
          });
        }
        totalCents += lineTotalCents;
        if (totalCents > MAX_DECIMAL_CENTS) {
          throw new HttpError(422, 'Total transaksi melewati batas nominal yang didukung.');
        }
        lines.push({
          item_type: 'Sparepart',
          reference_id: part.sparepart_id,
          name_snapshot: part.name,
          quantity: Number(part.quantity),
          unit_price: toDecimal(unitPriceCents),
          line_total: toDecimal(lineTotalCents),
          unitPriceCents,
          lineTotalCents
        });
      }

      const { paidCents, changeCents } = checkPayment(paidAmount, totalCents);
      checkStock(orderParts, orderParts.map((part) => ({ reference_id: part.sparepart_id, quantity: Number(part.quantity) })));

      for (const part of orderParts) {
        const updated = await tx.decrementStock(part.sparepart_id, Number(part.quantity));
        if (!updated) {
          throw new HttpError(409, 'Stok berubah saat finalisasi diproses.', {
            fields: { [part.sparepart_id]: 'Stok tidak lagi mencukupi.' }
          });
        }
      }

      await tx.insertTransaction({
        transaction_id: id,
        customer_id: order.customer_id,
        cashier_user_id: cashierUserId,
        service_order_id: serviceOrderId,
        transaction_type: 'Servis',
        transaction_date: localTransactionDate(now),
        subtotal: toDecimal(totalCents),
        total: toDecimal(totalCents),
        paid_amount: toDecimal(paidCents),
        change_amount: toDecimal(changeCents)
      });
      await tx.insertItems(id, lines);
      const linked = await tx.linkFinalizedOrder(serviceOrderId, id);
      if (!linked) throw new HttpError(409, 'Order servis sudah difinalisasi.');

      const customer = { customer_id: customerRecord.customer_id, name: customerRecord.name };
      return mapResponse({
        id, type: 'Servis', now, customer, serviceOrderId, lines,
        subtotalCents: totalCents, paidCents, changeCents
      });
    });
  } catch (error) {
    if (isDuplicateEntry(error)) throw new HttpError(409, 'Order servis sudah difinalisasi atau ID transaksi bertabrakan.');
    throw error;
  }
}

module.exports = { createSale, finalizeServiceOrder };
