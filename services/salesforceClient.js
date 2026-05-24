const {
  getAuth,
  salesforceRequest,
  salesforceErrorDetails
} = require('./salesforceAuth');

async function request(config, options = {}) {
  return salesforceRequest(config, options);
}

async function query(soql) {
  const response = await request({
    method: 'GET',
    url: '/query',
    params: { q: soql.replace(/\s+/g, ' ').trim() }
  });

  return response.data.records || [];
}

async function upsertByExternalId(objectApiName, externalIdField, externalIdValue, data) {
  return request({
    method: 'PATCH',
    url: `/sobjects/${objectApiName}/${externalIdField}/${encodeURIComponent(externalIdValue)}`,
    data
  });
}

module.exports = {
  getAuth,
  request,
  query,
  upsertByExternalId,
  salesforceErrorDetails
};
