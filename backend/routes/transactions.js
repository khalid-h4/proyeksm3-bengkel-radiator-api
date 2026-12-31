'use strict';

const express = require('express');
const authenticate = require('../middleware/authenticate');
const authorizeRoles = require('../middleware/authorizeRoles');
const asyncHandler = require('../middleware/asyncHandler');
const transactionController = require('../controllers/transactionController');

const router = express.Router();
router.get('/transactions', asyncHandler(authenticate), authorizeRoles('Admin', 'Kasir'), asyncHandler(transactionController.list));
router.get('/transactions/:transactionId/receipt', asyncHandler(authenticate), authorizeRoles('Admin', 'Kasir'), asyncHandler(transactionController.receipt));
router.get('/transactions/:transactionId', asyncHandler(authenticate), authorizeRoles('Admin', 'Kasir'), asyncHandler(transactionController.get));
router.post(
  '/transactions/sales',
  asyncHandler(authenticate),
  authorizeRoles('Admin', 'Kasir'),
  asyncHandler(transactionController.createSale)
);

module.exports = router;
