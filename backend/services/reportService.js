'use strict';

const repository = require('../repositories/reportRepository');
const { toCents, toNumber } = require('../utils/money');

function money(value) {
  const cents = toCents(String(value ?? '0'));
  if (cents === null) throw new Error('Nilai laporan tersimpan tidak valid.');
  return toNumber(cents);
}

async function revenue(range) {
  const row = await repository.getRevenueReport(range);
  return {
    period: range.period,
    from: range.start,
    to: range.endInclusive,
    total_revenue: money(row.total_revenue),
    transaction_count: Number(row.transaction_count || 0),
    sparepart_revenue: money(row.sparepart_revenue),
    service_revenue: money(row.service_revenue),
    detail_unavailable_amount: money(row.detail_unavailable_amount),
    detail_unavailable_count: Number(row.detail_unavailable_count || 0)
  };
}

async function stockAlerts() {
  const result = await repository.getStockAlerts();
  return {
    summary: {
      tersedia: Number(result.summary.tersedia || 0),
      menipis: Number(result.summary.menipis || 0),
      habis: Number(result.summary.habis || 0)
    },
    items: result.items.map((item) => ({
      sparepart_id: item.sparepart_id,
      name: item.name,
      stock_quantity: Number(item.stock_quantity),
      minimum_stock: Number(item.minimum_stock),
      stock_status: item.stock_status
    }))
  };
}

module.exports = { revenue, stockAlerts };
