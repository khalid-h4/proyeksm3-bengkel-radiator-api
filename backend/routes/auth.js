'use strict';

const express = require('express');
const authenticate = require('../middleware/authenticate');
const asyncHandler = require('../middleware/asyncHandler');
const loginRateLimiter = require('../middleware/authRateLimiter');
const authController = require('../controllers/authController');

const router = express.Router();

router.post('/auth/login', loginRateLimiter, asyncHandler(authController.login));
router.use('/auth', asyncHandler(authenticate));
router.get('/auth/me', authController.me);
router.post('/auth/logout', authController.logout);

module.exports = router;
