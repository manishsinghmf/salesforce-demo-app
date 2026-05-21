const express = require('express');
const {
  readCustomers,
  writeCustomers,
  validateCustomer
} = require('../services/salesforceCustomerSync');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    res.json(await readCustomers());
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const customer = req.body;
    const validationError = validateCustomer(customer);
    if (validationError) {
      return res.status(400).json({ success: false, error: validationError });
    }

    const customers = await readCustomers();
    if (customers.some((item) => item.customer_id === customer.customer_id)) {
      return res.status(409).json({ success: false, error: 'customer_id already exists' });
    }

    customers.push(customer);
    await writeCustomers(customers);
    return res.status(201).json({ success: true, customer });
  } catch (error) {
    return next(error);
  }
});

router.put('/:customer_id', async (req, res, next) => {
  try {
    const customers = await readCustomers();
    const index = customers.findIndex((customer) => customer.customer_id === req.params.customer_id);

    if (index < 0) {
      return res.status(404).json({ success: false, error: 'Customer not found' });
    }

    const nextCustomer = {
      ...customers[index],
      ...req.body,
      customer_id: req.params.customer_id
    };
    const validationError = validateCustomer(nextCustomer);
    if (validationError) {
      return res.status(400).json({ success: false, error: validationError });
    }

    customers[index] = nextCustomer;
    await writeCustomers(customers);
    return res.json({ success: true, customer: nextCustomer });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
