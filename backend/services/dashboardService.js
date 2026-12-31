'use strict';

const dashboardRepository = require('../repositories/dashboardRepository');

function jakartaDayRange(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const date = `${fields.year}-${fields.month}-${fields.day}`;
  const next = new Date(Date.UTC(Number(fields.year), Number(fields.month) - 1, Number(fields.day) + 1))
    .toISOString().slice(0, 10);
  return { date, start: `${date} 00:00:00`, end: `${next} 00:00:00` };
}

function count(value) {
  return Number(value || 0);
}

async function getSummary() {
  const { date, start, end } = jakartaDayRange();
  const [transactions, queueRows, stockSummary, stockItems] = await Promise.all([
    dashboardRepository.getTodayTransactions(start, end),
    dashboardRepository.getServiceQueueCounts(),
    dashboardRepository.getStockSummary(),
    dashboardRepository.getStockAlerts()
  ]);

  const serviceQueue = { Menunggu: 0, 'Sedang dikerjakan': 0, Selesai: 0 };
  for (const row of queueRows) {
    if (Object.prototype.hasOwnProperty.call(serviceQueue, row.status)) {
      serviceQueue[row.status] = count(row.item_count);
    }
  }

  return {
    date,
    transactions: {
      total: count(transactions.transaction_count),
      paid: count(transactions.paid_transaction_count),
      revenue: Number(transactions.revenue || 0)
    },
    service_queue: {
      ...serviceQueue,
      active_total: serviceQueue.Menunggu + serviceQueue['Sedang dikerjakan']
    },
    stock_alerts: {
      summary: {
        tersedia: count(stockSummary.tersedia),
        menipis: count(stockSummary.menipis),
        habis: count(stockSummary.habis)
      },
      items: stockItems.map((item) => ({
        sparepart_id: item.sparepart_id,
        name: item.name,
        stock_quantity: count(item.stock_quantity),
        minimum_stock: count(item.minimum_stock),
        stock_status: item.stock_status
      }))
    }
  };
}

module.exports = { getSummary, jakartaDayRange };
