const cron = require('node-cron');
const { env } = require('../config/env');
const {
  queryUpdatedSalesforceCustomers,
  applySalesforceCustomersToErp
} = require('./salesforceCustomerSync');
const {
  queryUpdatedSalesforceOrders,
  applySalesforceOrdersToErp
} = require('./salesforceOrderSync');

const syncState = {
  lastSalesforceToErpSync: new Date(0).toISOString(),
  lastRunStartedAt: null,
  lastRunFinishedAt: null,
  lastRunStatus: 'NEVER_RUN',
  lastRunError: null
};

function toSoqlDateTime(isoValue) {
  return isoValue.replace(/\.\d{3}Z$/, 'Z');
}

async function syncSalesforceToErp() {
  const startedAt = new Date();
  syncState.lastRunStartedAt = startedAt.toISOString();
  syncState.lastRunStatus = 'RUNNING';
  syncState.lastRunError = null;

  try {
    const since = toSoqlDateTime(syncState.lastSalesforceToErpSync);
    const [customerRecords, orderRecords] = await Promise.all([
      queryUpdatedSalesforceCustomers(since),
      queryUpdatedSalesforceOrders(since)
    ]);

    const [customers, orders] = await Promise.all([
      applySalesforceCustomersToErp(customerRecords),
      applySalesforceOrdersToErp(orderRecords)
    ]);

    const finishedAt = new Date();
    syncState.lastSalesforceToErpSync = startedAt.toISOString();
    syncState.lastRunFinishedAt = finishedAt.toISOString();
    syncState.lastRunStatus = 'SUCCESS';

    return {
      success: customers.success && orders.success,
      since,
      customers,
      orders,
      state: syncState
    };
  } catch (error) {
    syncState.lastRunFinishedAt = new Date().toISOString();
    syncState.lastRunStatus = 'FAILURE';
    syncState.lastRunError = error.salesforceDetails || error.message;
    throw error;
  }
}

function getSyncStatus() {
  return { ...syncState };
}

function startPolling() {
  if (!env.pollCron) {
    return null;
  }

  if (!cron.validate(env.pollCron)) {
    throw new Error(`Invalid POLL_CRON expression: ${env.pollCron}`);
  }

  return cron.schedule(env.pollCron, async () => {
    try {
      await syncSalesforceToErp();
    } catch (error) {
      // The state already captures the failure. Keep the scheduled task alive.
      console.error('Scheduled Salesforce → ERP sync failed:', error.message);
    }
  });
}

module.exports = {
  syncSalesforceToErp,
  getSyncStatus,
  startPolling
};
