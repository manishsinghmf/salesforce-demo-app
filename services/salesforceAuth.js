const axios = require('axios');
const { env, getMissingSalesforceConfig } = require('../config/env');

let tokenCache = null;
const EXPIRY_BUFFER_MS = 2 * 60 * 1000;
const DEFAULT_TOKEN_LIFETIME_MS = 15 * 60 * 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function salesforceErrorDetails(error) {
  if (error.response) {
    return {
      status: error.response.status,
      data: error.response.data
    };
  }

  return {
    code: error.code,
    message: error.message
  };
}

function isRetryableSalesforceError(error) {
  if (!error.response) {
    return ['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN'].includes(error.code);
  }

  return [401, 408, 429, 500, 502, 503, 504].includes(error.response.status);
}

async function authenticate() {
  const missing = getMissingSalesforceConfig();
  if (missing.length > 0) {
    throw new Error(`Missing Salesforce configuration: ${missing.join(', ')}`);
  }

  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: env.salesforce.clientId,
    client_secret: env.salesforce.clientSecret,
    refresh_token: env.salesforce.refreshToken
  });

  const response = await axios.post(`${env.salesforce.instanceUrl}/services/oauth2/token`, params, {
    timeout: 15000,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    }
  });

  const issuedAt = Date.now();
  const lifetimeMs = Number(response.data.expires_in)
    ? Number(response.data.expires_in) * 1000
    : DEFAULT_TOKEN_LIFETIME_MS;

  tokenCache = {
    accessToken: response.data.access_token,
    instanceUrl: (response.data.instance_url || env.salesforce.instanceUrl).replace(/\/+$/, ''),
    issuedAt,
    expiresAt: issuedAt + lifetimeMs
  };

  return tokenCache;
}

function isTokenUsable(cache) {
  return cache && cache.accessToken && Date.now() < cache.expiresAt - EXPIRY_BUFFER_MS;
}

async function getAuth(forceRefresh = false) {
  if (forceRefresh || !isTokenUsable(tokenCache)) {
    return authenticate();
  }

  return tokenCache;
}

async function salesforceRequest(config, options = {}) {
  const maxAttempts = options.maxAttempts || 3;
  const delays = [2000, 4000];
  let lastError;
  let alreadyForcedRefreshFor401 = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const shouldForceRefresh = lastError?.response?.status === 401 && !alreadyForcedRefreshFor401;
      if (shouldForceRefresh) {
        alreadyForcedRefreshFor401 = true;
      }

      const auth = await getAuth(shouldForceRefresh);
      console.log("patch API details:", {
        ...config,
        baseURL: `${auth.instanceUrl}/services/data/${env.apiVersion}`,
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          'Content-Type': 'application/json',
          ...(config.headers || {})
        }
      });
      return await axios({
        timeout: 15000,
        ...config,
        baseURL: `${auth.instanceUrl}/services/data/${env.apiVersion}`,
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          'Content-Type': 'application/json',
          ...(config.headers || {})
        }
      });
    } catch (error) {
      lastError = error;

      if (attempt >= maxAttempts || !isRetryableSalesforceError(error)) {
        error.salesforceDetails = salesforceErrorDetails(error);
        throw error;
      }

      await sleep(delays[attempt - 1] || delays[delays.length - 1]);
    }
  }

  throw lastError;
}

module.exports = {
  getAuth,
  salesforceRequest,
  salesforceErrorDetails
};
