const fs = require('fs/promises');
const path = require('path');
const { resetSyncState } = require('./syncState');

const paths = {
  customersSeed: path.join(__dirname, '..', 'seed', 'customers.seed.json'),
  ordersSeed: path.join(__dirname, '..', 'seed', 'orders.seed.json'),
  customersData: path.join(__dirname, '..', 'data', 'customers.json'),
  ordersData: path.join(__dirname, '..', 'data', 'orders.json')
};

async function copyJsonFile(source, destination) {
  const content = await fs.readFile(source, 'utf8');
  JSON.parse(content);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, content.endsWith('\n') ? content : `${content}\n`);
  return JSON.parse(content);
}

async function resetCustomers() {
  const customers = await copyJsonFile(paths.customersSeed, paths.customersData);
  return { success: true, customers: customers.length };
}

async function resetOrders() {
  const orders = await copyJsonFile(paths.ordersSeed, paths.ordersData);
  return { success: true, orders: orders.length };
}

async function resetAll() {
  const [customers, orders, state] = await Promise.all([
    resetCustomers(),
    resetOrders(),
    resetSyncState()
  ]);

  return {
    success: true,
    customers: customers.customers,
    orders: orders.orders,
    state
  };
}

module.exports = {
  resetCustomers,
  resetOrders,
  resetAll
};
