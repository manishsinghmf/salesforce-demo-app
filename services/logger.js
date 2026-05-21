const fs = require('fs/promises');
const path = require('path');

const logDir = path.join(__dirname, '..', 'logs');
const logFile = path.join(logDir, 'sync.log');

function formatTimestamp(date = new Date()) {
  return date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

async function logSyncEvent({ direction, recordType, externalId, status, error }) {
  await fs.mkdir(logDir, { recursive: true });

  const lines = [
    `[${formatTimestamp()}]`,
    direction,
    recordType,
    externalId || 'N/A',
    status
  ];

  if (error) {
    lines.push(typeof error === 'string' ? error : JSON.stringify(error));
  }

  await fs.appendFile(logFile, `${lines.join('\n')}\n\n`);
}

module.exports = {
  logSyncEvent
};
