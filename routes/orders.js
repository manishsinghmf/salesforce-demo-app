const express = require('express');
const {
  readOrders,
  writeOrders,
  validateOrder
} = require('../services/salesforceOrderSync');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    res.json(await readOrders());
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const order = req.body;
    const validationError = validateOrder(order);
    if (validationError) {
      return res.status(400).json({ success: false, error: validationError });
    }

    const orders = await readOrders();
    if (orders.some((item) => item.order_id === order.order_id)) {
      return res.status(409).json({ success: false, error: 'order_id already exists' });
    }

    orders.push({ ...order, order_total: Number(order.order_total) });
    await writeOrders(orders);
    return res.status(201).json({ success: true, order });
  } catch (error) {
    return next(error);
  }
});

router.put('/:order_id', async (req, res, next) => {
  try {
    const orders = await readOrders();
    const index = orders.findIndex((order) => order.order_id === req.params.order_id);

    if (index < 0) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    const nextOrder = {
      ...orders[index],
      ...req.body,
      order_id: req.params.order_id
    };
    const validationError = validateOrder(nextOrder);
    if (validationError) {
      return res.status(400).json({ success: false, error: validationError });
    }

    orders[index] = { ...nextOrder, order_total: Number(nextOrder.order_total) };
    await writeOrders(orders);
    return res.json({ success: true, order: orders[index] });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
