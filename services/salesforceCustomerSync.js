const fs = require('fs/promises');
const path = require('path');
const { salesforceRequest, salesforceErrorDetails } = require('./salesforceAuth');
const { logSyncEvent } = require('./logger');

const customersPath = path.join(__dirname, '..', 'data', 'customers.json');

async function readCustomers() {
  const content = await fs.readFile(customersPath, 'utf8');
  return JSON.parse(content);
}

async function writeCustomers(customers) {
  await fs.writeFile(customersPath, `${JSON.stringify(customers, null, 2)}\n`);
}

function validateCustomer(customer) {
  if (!customer.customer_id) return 'customer_id is required';
  if (!customer.name) return 'name is required';
  if (!customer.loyalty_status) return 'loyalty_status is required';
  return null;
}

async function upsertCustomerToSalesforce(customer) {
  const validationError = validateCustomer(customer);
  if (validationError) {
    throw new Error(validationError);
  }

  const payload = {
    Name: customer.name,
    Loyalty_Status__c: customer.loyalty_status,
    Last_Updated_By_System__c: 'ERP'
  };

  return salesforceRequest({
    method: 'PATCH',
    url: `/sobjects/Customer_Profile__c/External_Customer_Id__c/${encodeURIComponent(customer.customer_id)}`,
    data: payload
  });
}

function summarizeResults(results) {
  const failed = results.filter((result) => result.status === 'FAILURE').length;
  return {
    success: failed === 0,
    processed: results.length,
    createdOrUpdated: results.length - failed,
    failed,
    results
  };
}

async function syncCustomersToSalesforce() {
  const customers = await readCustomers();
  const results = [];

  for (const customer of customers) {
    try {
      await upsertCustomerToSalesforce(customer);
      await logSyncEvent({
        direction: 'ERP → Salesforce',
        recordType: 'Customer',
        externalId: customer.customer_id,
        status: 'SUCCESS'
      });
      results.push({ externalId: customer.customer_id, status: 'SUCCESS' });
    } catch (error) {
      const details = error.salesforceDetails || salesforceErrorDetails(error);
      await logSyncEvent({
        direction: 'ERP → Salesforce',
        recordType: 'Customer',
        externalId: customer.customer_id,
        status: 'FAILURE',
        error: details
      });
      results.push({ externalId: customer.customer_id, status: 'FAILURE', error: details });
    }
  }

  return summarizeResults(results);
}

async function queryUpdatedSalesforceCustomers(lastSyncTime) {
  const soql = `
    SELECT Id, Name, External_Customer_Id__c, Loyalty_Status__c, LastModifiedDate, Last_Updated_By_System__c
    FROM Customer_Profile__c
    WHERE LastModifiedDate > ${lastSyncTime}
  `;

  const response = await salesforceRequest({
    method: 'GET',
    url: '/query',
    params: { q: soql.replace(/\s+/g, ' ').trim() }
  });

  return response.data.records || [];
}

async function applySalesforceCustomersToErp(records) {
  const customers = await readCustomers();
  const results = [];

  for (const record of records) {
    if (record.Last_Updated_By_System__c === 'ERP') {
      results.push({ externalId: record.External_Customer_Id__c, status: 'SKIPPED_ERP_OWNED' });
      continue;
    }

    if (!record.External_Customer_Id__c) {
      results.push({ externalId: record.Id, status: 'FAILURE', error: 'Missing External_Customer_Id__c' });
      continue;
    }

    const nextCustomer = {
      customer_id: record.External_Customer_Id__c,
      name: record.Name,
      loyalty_status: record.Loyalty_Status__c || 'Unknown'
    };
    const index = customers.findIndex((customer) => customer.customer_id === nextCustomer.customer_id);

    if (index >= 0) {
      customers[index] = { ...customers[index], ...nextCustomer };
    } else {
      customers.push(nextCustomer);
    }

    await logSyncEvent({
      direction: 'Salesforce → ERP',
      recordType: 'Customer',
      externalId: nextCustomer.customer_id,
      status: 'SUCCESS'
    });
    results.push({ externalId: nextCustomer.customer_id, status: 'SUCCESS' });
  }

  await writeCustomers(customers);
  return summarizeResults(results.filter((result) => result.status !== 'SKIPPED_ERP_OWNED'));
}

module.exports = {
  readCustomers,
  writeCustomers,
  validateCustomer,
  syncCustomersToSalesforce,
  queryUpdatedSalesforceCustomers,
  applySalesforceCustomersToErp
};
