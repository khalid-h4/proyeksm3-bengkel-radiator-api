'use strict';

const express = require('express');
const authenticate = require('../middleware/authenticate');
const authorizeRoles = require('../middleware/authorizeRoles');
const asyncHandler = require('../middleware/asyncHandler');
const controller = require('../controllers/reportController');

const router = express.Router();
router.use('/reports', asyncHandler(authenticate), authorizeRoles('Admin', 'Kasir'));
router.get('/reports/revenue', asyncHandler(controller.revenue));
router.get('/reports/stock-alerts', asyncHandler(controller.stockAlerts));

module.exports = router;
