const express = require('express');
const { resetCustomers, resetOrders, resetAll } = require('../services/demoReset');

const router = express.Router();

router.post('/reset/customers', async (req, res, next) => {
  try {
    res.json(await resetCustomers());
  } catch (error) {
    next(error);
  }
});

router.post('/reset/orders', async (req, res, next) => {
  try {
    res.json(await resetOrders());
  } catch (error) {
    next(error);
  }
});

router.post('/reset/all', async (req, res, next) => {
  try {
    res.json(await resetAll());
  } catch (error) {
    next(error);
  }
});

module.exports = router;
