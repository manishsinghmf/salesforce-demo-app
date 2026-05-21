const express = require('express');
const customersRouter = require('./routes/customers');
const ordersRouter = require('./routes/orders');
const { env } = require('./config/env');
const { syncCustomersToSalesforce } = require('./services/salesforceCustomerSync');
const { syncOrdersToSalesforce, queryOrderRelationships } = require('./services/salesforceOrderSync');
const { syncSalesforceToErp, getSyncStatus, startPolling } = require('./services/pollingService');

const app = express();

app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ success: true, service: 'salesforce-mock-erp-sync' });
});

app.use('/api/customers', customersRouter);
app.use('/api/orders', ordersRouter);

app.post('/sync/erp-to-salesforce/customers', async (req, res, next) => {
  try {
    res.json(await syncCustomersToSalesforce());
  } catch (error) {
    next(error);
  }
});

app.post('/sync/erp-to-salesforce/orders', async (req, res, next) => {
  try {
    res.json(await syncOrdersToSalesforce());
  } catch (error) {
    next(error);
  }
});

app.post('/sync/erp-to-salesforce/all', async (req, res, next) => {
  try {
    const customers = await syncCustomersToSalesforce();
    const orders = await syncOrdersToSalesforce();
    res.json({
      success: customers.success && orders.success,
      customers,
      orders
    });
  } catch (error) {
    next(error);
  }
});

app.post('/sync/salesforce-to-erp', async (req, res, next) => {
  try {
    res.json(await syncSalesforceToErp());
  } catch (error) {
    next(error);
  }
});

app.get('/sync/status', (req, res) => {
  res.json({ success: true, state: getSyncStatus() });
});

app.get('/sync/salesforce/order-relationships', async (req, res, next) => {
  try {
    res.json({ success: true, records: await queryOrderRelationships() });
  } catch (error) {
    next(error);
  }
});

app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Route not found' });
});

app.use((error, req, res, next) => {
  const status = error.response?.status || 500;
  res.status(status).json({
    success: false,
    error: error.message,
    details: error.salesforceDetails || error.response?.data || undefined
  });
});

startPolling();

app.listen(env.port, () => {
  console.log(`Mock ERP Salesforce sync API listening on http://localhost:${env.port}`);
  if (env.pollCron) {
    console.log(`Salesforce → ERP polling enabled: ${env.pollCron}`);
  }
});
