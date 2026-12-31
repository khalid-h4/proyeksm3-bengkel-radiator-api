'use strict';

const express = require('express');
const authenticate = require('../middleware/authenticate');
const authorizeRoles = require('../middleware/authorizeRoles');
const asyncHandler = require('../middleware/asyncHandler');
const customerController = require('../controllers/customerController');
const serviceOrderController = require('../controllers/serviceOrderController');
const transactionController = require('../controllers/transactionController');

const router = express.Router();
const authenticatedStaff = [asyncHandler(authenticate), authorizeRoles('Admin', 'Kasir')];

router.use('/customers', ...authenticatedStaff);
router.get('/customers', asyncHandler(customerController.list));
router.get('/customers/:customerId', asyncHandler(customerController.get));

router.use('/service-orders', ...authenticatedStaff);
router.post('/service-orders', asyncHandler(serviceOrderController.create));
router.get('/service-orders', asyncHandler(serviceOrderController.list));
router.get('/service-orders/:serviceOrderId', asyncHandler(serviceOrderController.get));
router.patch('/service-orders/:serviceOrderId/status', asyncHandler(serviceOrderController.updateStatus));
router.put('/service-orders/:serviceOrderId/parts', asyncHandler(serviceOrderController.replaceParts));
router.post('/service-orders/:serviceOrderId/finalize', asyncHandler(transactionController.finalizeServiceOrder));

module.exports = router;
