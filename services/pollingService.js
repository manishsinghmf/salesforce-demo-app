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
const {
  readSyncState,
  writeSyncState,
  summarizeRun
} = require('./syncState');

function toSoqlDateTime(isoValue) {
  return isoValue.replace(/\.\d{3}Z$/, 'Z');
}

async function syncSalesforceToErp() {
  const startedAt = new Date();
  const currentState = await readSyncState();
  await writeSyncState({
    ...currentState,
    lastRunStartedAt: startedAt.toISOString(),
    lastRunStatus: 'RUNNING',
    lastRunError: null,
    lastDirection: 'Salesforce → ERP'
  });

  try {
    const since = toSoqlDateTime(currentState.lastSalesforceToERPSync || new Date(0).toISOString());
    const [customerRecords, orderRecords] = await Promise.all([
      queryUpdatedSalesforceCustomers(since),
      queryUpdatedSalesforceOrders(since)
    ]);

    const [customers, orders] = await Promise.all([
      applySalesforceCustomersToErp(customerRecords),
      applySalesforceOrdersToErp(orderRecords)
    ]);

    const finishedAt = new Date();
    const state = await writeSyncState({
      ...currentState,
      ...summarizeRun('Salesforce → ERP', startedAt, finishedAt, customers, orders),
      lastSalesforceToERPSync: startedAt.toISOString()
    });

    return {
      success: customers.success && orders.success,
      since,
      customers,
      orders,
      state
    };
  } catch (error) {
    await writeSyncState({
      ...currentState,
      ...summarizeRun(
        'Salesforce → ERP',
        startedAt,
        new Date(),
        null,
        null,
        error.salesforceDetails || error.message
      )
    });
    throw error;
  }
}

async function recordErpToSalesforceSync({ startedAt, customers, orders, error = null }) {
  const currentState = await readSyncState();
  const finishedAt = new Date();
  return writeSyncState({
    ...currentState,
    ...summarizeRun('ERP → Salesforce', startedAt, finishedAt, customers, orders, error),
    lastERPToSalesforceSync: error ? currentState.lastERPToSalesforceSync : startedAt.toISOString()
  });
}

async function getSyncStatus() {
  return readSyncState();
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
  recordErpToSalesforceSync,
  getSyncStatus,
  startPolling
};
