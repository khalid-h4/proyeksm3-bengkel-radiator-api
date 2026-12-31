'use strict';

const express = require('express');
const healthRouter = require('./health');
const authRouter = require('./auth');
const dashboardRouter = require('./dashboard');
const catalogRouter = require('./catalog');
const usersRouter = require('./users');
const serviceOrdersRouter = require('./serviceOrders');
const transactionsRouter = require('./transactions');
const reportsRouter = require('./reports');

const router = express.Router();
router.use('/api/v1', healthRouter);
router.use('/api/v1', authRouter);
router.use('/api/v1', dashboardRouter);
router.use('/api/v1', catalogRouter);
router.use('/api/v1', usersRouter);
router.use('/api/v1', serviceOrdersRouter);
router.use('/api/v1', transactionsRouter);
router.use('/api/v1', reportsRouter);

module.exports = router;
