'use strict';

const dashboardService = require('../services/dashboardService');
const { sendSuccess } = require('../utils/response');

async function summary(req, res) {
  const data = await dashboardService.getSummary();
  return sendSuccess(res, { message: 'Ringkasan dashboard berhasil dimuat.', data });
}

module.exports = { summary };
