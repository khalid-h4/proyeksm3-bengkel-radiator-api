'use strict';

const express = require('express');
const authenticate = require('../middleware/authenticate');
const authorizeRoles = require('../middleware/authorizeRoles');
const asyncHandler = require('../middleware/asyncHandler');
const userController = require('../controllers/userController');

const router = express.Router();
router.use('/users', asyncHandler(authenticate), authorizeRoles('Admin'));
router.get('/users', asyncHandler(userController.list));
router.post('/users', asyncHandler(userController.create));
router.get('/users/:userId', asyncHandler(userController.get));
router.patch('/users/:userId/password', asyncHandler(userController.updatePassword));
router.patch('/users/:userId', asyncHandler(userController.update));

module.exports = router;
