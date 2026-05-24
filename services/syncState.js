const fs = require('fs/promises');
const path = require('path');

const statePath = path.join(__dirname, '..', 'data', 'sync-state.json');

const defaultSyncState = {
  lastERPToSalesforceSync: null,
  lastSalesforceToERPSync: null,
  lastRunStartedAt: null,
  lastRunFinishedAt: null,
  lastRunStatus: 'NEVER_RUN',
  lastRunError: null,
  lastDirection: null,
  customersProcessed: 0,
  ordersProcessed: 0,
  failedRecords: 0
};

async function ensureStateFile() {
  await fs.mkdir(path.dirname(statePath), { recursive: true });

  try {
    await fs.access(statePath);
  } catch (error) {
    await writeSyncState(defaultSyncState);
  }
}

async function readSyncState() {
  await ensureStateFile();
  const content = await fs.readFile(statePath, 'utf8');
  return {
    ...defaultSyncState,
    ...JSON.parse(content)
  };
}

async function writeSyncState(state) {
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  const nextState = {
    ...defaultSyncState,
    ...state
  };
  await fs.writeFile(statePath, `${JSON.stringify(nextState, null, 2)}\n`);
  return nextState;
}

async function resetSyncState() {
  return writeSyncState(defaultSyncState);
}

function summarizeRun(direction, startedAt, finishedAt, customers, orders, error = null) {
  const customersProcessed = customers?.processed || 0;
  const ordersProcessed = orders?.processed || 0;
  const failedRecords = (customers?.failed || 0) + (orders?.failed || 0);
  const hasFailure = Boolean(error) || failedRecords > 0;

  return {
    lastRunStartedAt: startedAt.toISOString(),
    lastRunFinishedAt: finishedAt.toISOString(),
    lastRunStatus: hasFailure ? 'FAILURE' : 'SUCCESS',
    lastRunError: error || null,
    lastDirection: direction,
    customersProcessed,
    ordersProcessed,
    failedRecords
  };
}

module.exports = {
  defaultSyncState,
  readSyncState,
  writeSyncState,
  resetSyncState,
  summarizeRun
};
