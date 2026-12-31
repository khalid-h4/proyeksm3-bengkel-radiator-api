'use strict';

const express = require('express');
const authenticate = require('../middleware/authenticate');
const authorizeRoles = require('../middleware/authorizeRoles');
const asyncHandler = require('../middleware/asyncHandler');
const sparepartController = require('../controllers/sparepartController');
const serviceCatalogController = require('../controllers/serviceCatalogController');

const router = express.Router();
const authenticatedCatalogAccess = [asyncHandler(authenticate), authorizeRoles('Admin', 'Kasir')];

router.use('/spareparts', ...authenticatedCatalogAccess);
router.get('/spareparts', asyncHandler(sparepartController.list));
router.get('/spareparts/:sparepartId', asyncHandler(sparepartController.get));
router.post('/spareparts', authorizeRoles('Admin'), asyncHandler(sparepartController.create));
router.patch('/spareparts/:sparepartId', authorizeRoles('Admin'), asyncHandler(sparepartController.update));
router.delete('/spareparts/:sparepartId', authorizeRoles('Admin'), asyncHandler(sparepartController.deactivate));

router.use('/services', ...authenticatedCatalogAccess);
router.get('/services', asyncHandler(serviceCatalogController.list));
router.get('/services/:serviceId', asyncHandler(serviceCatalogController.get));
router.post('/services', authorizeRoles('Admin'), asyncHandler(serviceCatalogController.create));
router.patch('/services/:serviceId', authorizeRoles('Admin'), asyncHandler(serviceCatalogController.update));
router.delete('/services/:serviceId', authorizeRoles('Admin'), asyncHandler(serviceCatalogController.deactivate));

module.exports = router;
