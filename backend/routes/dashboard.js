'use strict';

const express = require('express');
const authenticate = require('../middleware/authenticate');
const authorizeRoles = require('../middleware/authorizeRoles');
const asyncHandler = require('../middleware/asyncHandler');
const dashboardController = require('../controllers/dashboardController');

const router = express.Router();
router.get(
  '/dashboard/summary',
  asyncHandler(authenticate),
  authorizeRoles('Admin', 'Kasir'),
  asyncHandler(dashboardController.summary)
);

module.exports = router;
