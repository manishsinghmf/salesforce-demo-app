const fs = require('fs/promises');
const path = require('path');
const { salesforceRequest, salesforceErrorDetails } = require('./salesforceAuth');
const { logSyncEvent } = require('./logger');

const ordersPath = path.join(__dirname, '..', 'data', 'orders.json');

async function readOrders() {
  const content = await fs.readFile(ordersPath, 'utf8');
  return JSON.parse(content);
}

async function writeOrders(orders) {
  await fs.writeFile(ordersPath, `${JSON.stringify(orders, null, 2)}\n`);
}

function validateOrder(order) {
  if (!order.order_id) return 'order_id is required';
  if (!order.customer_id) return 'customer_id is required';
  if (order.order_total === undefined || order.order_total === null) return 'order_total is required';
  if (Number(order.order_total) <= 0) return 'order_total must be greater than 0';
  return null;
}

async function upsertOrderToSalesforce(order) {
  const validationError = validateOrder(order);
  if (validationError) {
    throw new Error(validationError);
  }

  const payload = {
    Name: order.order_id,
    Order_Total__c: Number(order.order_total),
    Last_Updated_By_System__c: 'ERP',
    Customer_Profile__r: {
      External_Customer_Id__c: order.customer_id
    }
  };

  return salesforceRequest({
    method: 'PATCH',
    url: `/sobjects/Customer_Order__c/External_Order_Id__c/${encodeURIComponent(order.order_id)}`,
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

async function syncOrdersToSalesforce() {
  const orders = await readOrders();
  const results = [];

  for (const order of orders) {
    try {
      await upsertOrderToSalesforce(order);
      await logSyncEvent({
        direction: 'ERP → Salesforce',
        recordType: 'Order',
        externalId: order.order_id,
        status: 'SUCCESS'
      });
      results.push({ externalId: order.order_id, status: 'SUCCESS' });
    } catch (error) {
      const details = error.salesforceDetails || salesforceErrorDetails(error);
      await logSyncEvent({
        direction: 'ERP → Salesforce',
        recordType: 'Order',
        externalId: order.order_id,
        status: 'FAILURE',
        error: details
      });
      results.push({ externalId: order.order_id, status: 'FAILURE', error: details });
    }
  }

  return summarizeResults(results);
}

async function queryUpdatedSalesforceOrders(lastSyncTime) {
  const soql = `
    SELECT Id, Name, External_Order_Id__c, Order_Total__c, LastModifiedDate, Last_Updated_By_System__c,
           Customer_Profile__r.External_Customer_Id__c
    FROM Customer_Order__c
    WHERE LastModifiedDate > ${lastSyncTime}
  `;

  const response = await salesforceRequest({
    method: 'GET',
    url: '/query',
    params: { q: soql.replace(/\s+/g, ' ').trim() }
  });

  return response.data.records || [];
}

async function applySalesforceOrdersToErp(records) {
  const orders = await readOrders();
  const results = [];

  for (const record of records) {
    if (record.Last_Updated_By_System__c === 'ERP') {
      results.push({ externalId: record.External_Order_Id__c, status: 'SKIPPED_ERP_OWNED' });
      continue;
    }

    if (!record.External_Order_Id__c) {
      results.push({ externalId: record.Id, status: 'FAILURE', error: 'Missing External_Order_Id__c' });
      continue;
    }

    const customerId = record.Customer_Profile__r?.External_Customer_Id__c;
    if (!customerId) {
      results.push({ externalId: record.External_Order_Id__c, status: 'FAILURE', error: 'Missing related customer external id' });
      continue;
    }

    const nextOrder = {
      order_id: record.External_Order_Id__c,
      customer_id: customerId,
      order_total: Number(record.Order_Total__c)
    };
    const index = orders.findIndex((order) => order.order_id === nextOrder.order_id);

    if (index >= 0) {
      orders[index] = { ...orders[index], ...nextOrder };
    } else {
      orders.push(nextOrder);
    }

    await logSyncEvent({
      direction: 'Salesforce → ERP',
      recordType: 'Order',
      externalId: nextOrder.order_id,
      status: 'SUCCESS'
    });
    results.push({ externalId: nextOrder.order_id, status: 'SUCCESS' });
  }

  await writeOrders(orders);
  return summarizeResults(results.filter((result) => result.status !== 'SKIPPED_ERP_OWNED'));
}

async function queryOrderRelationships() {
  const soql = `
    SELECT Id, Name, External_Order_Id__c, Order_Total__c,
           Customer_Profile__r.Name,
           Customer_Profile__r.External_Customer_Id__c
    FROM Customer_Order__c
  `;

  const response = await salesforceRequest({
    method: 'GET',
    url: '/query',
    params: { q: soql.replace(/\s+/g, ' ').trim() }
  });

  return response.data.records || [];
}

module.exports = {
  readOrders,
  writeOrders,
  validateOrder,
  syncOrdersToSalesforce,
  queryUpdatedSalesforceOrders,
  applySalesforceOrdersToErp,
  queryOrderRelationships
};
