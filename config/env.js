require('dotenv').config();

function normalizeBaseUrl(value) {
  return (value || '').replace(/\/+$/, '');
}

const env = {
  port: Number(process.env.PORT || 3000),
  apiVersion: process.env.API_VERSION || 'v65.0',
  pollCron: process.env.POLL_CRON || '',
  salesforce: {
    clientId: process.env.CLIENT_ID,
    clientSecret: process.env.CLIENT_SECRET,
    refreshToken: process.env.REFRESH_TOKEN,
    instanceUrl: normalizeBaseUrl(process.env.INSTANCE_URL)
  }
};

function getMissingSalesforceConfig() {
  const required = {
    CLIENT_ID: env.salesforce.clientId,
    CLIENT_SECRET: env.salesforce.clientSecret,
    REFRESH_TOKEN: env.salesforce.refreshToken,
    INSTANCE_URL: env.salesforce.instanceUrl
  };

  return Object.entries(required)
    .filter(([, value]) => !value)
    .map(([key]) => key);
}

module.exports = {
  env,
  getMissingSalesforceConfig
};
