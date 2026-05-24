# Salesforce Mock ERP Middleware Sync Prototype

This project demonstrates a bi-directional integration between Salesforce and a local Mock ERP middleware system. It uses Node.js, Express, REST APIs, OAuth refresh-token authentication, External ID upserts, lookup relationship mapping, polling, validation, retries, persistent sync state, and file-based operational logging.

The ERP in this project is intentionally mocked with local JSON files and REST endpoints. It is suitable for portfolio/demo use and for explaining middleware integration patterns without needing a real ERP platform.

## Salesforce Setup

Create these custom objects and fields manually in your Salesforce Dev Org before running sync.

### Customer_Profile__c

- `Name`: standard field
- `External_Customer_Id__c`: Text, External ID, Unique
- `Loyalty_Status__c`: Picklist, for example `Gold`, `Silver`, `Bronze`
- `Last_Updated_By_System__c`: Text

### Customer_Order__c

- `Name`: standard field
- `External_Order_Id__c`: Text, External ID, Unique
- `Order_Total__c`: Currency
- `Last_Updated_By_System__c`: Text
- `Customer_Profile__c`: Lookup Relationship to `Customer_Profile__c`

The integration payload uses the relationship name `Customer_Profile__r`. If your org generates a different relationship API name, update `services/salesforceOrderSync.js`.

### Validation Rule

Object: `Customer_Order__c`

Formula:

```text
Order_Total__c <= 0
```

Error message:

```text
Order total must be greater than 0
```

## Environment

Create `.env` from `.env.example`:

```bash
cp .env.example .env
```

Set:

- `CLIENT_ID`: Salesforce Connected App Consumer Key
- `CLIENT_SECRET`: Salesforce Connected App Consumer Secret
- `REFRESH_TOKEN`: refresh token generated from the same Connected App
- `INSTANCE_URL`: your Salesforce org base URL, for example `https://your-org.my.salesforce.com`
- `API_VERSION`, defaults to `v65.0`
- `PORT`, defaults to `3000`
- `POLL_CRON`, optional. Leave blank to disable scheduled polling.

The app builds the token endpoint from `INSTANCE_URL`:

```text
{INSTANCE_URL}/services/oauth2/token
```

Access tokens are cached in memory and refreshed through the refresh token. A `401` response forces one token refresh and the request is retried through the centralized Salesforce client.

## Install And Run

```bash
npm install
npm start
```

Health check:

```bash
curl http://localhost:3000/health
```

## Mock ERP APIs

```bash
curl http://localhost:3000/api/customers
curl http://localhost:3000/api/orders
```

Create a customer:

```bash
curl -X POST http://localhost:3000/api/customers \
  -H "Content-Type: application/json" \
  -d '{"customer_id":"CUST-2001","name":"Atlas Training Co","loyalty_status":"Gold"}'
```

Create an order:

```bash
curl -X POST http://localhost:3000/api/orders \
  -H "Content-Type: application/json" \
  -d '{"order_id":"ORD-9901","customer_id":"CUST-2001","order_total":450}'
```

## Demo Reset APIs

These endpoints are demo-only. They reset local JSON files from the seed data.

```bash
curl -X POST http://localhost:3000/demo/reset/customers
curl -X POST http://localhost:3000/demo/reset/orders
curl -X POST http://localhost:3000/demo/reset/all
```

`POST /demo/reset/all` also resets `data/sync-state.json`.

## Sync APIs

ERP customers to Salesforce:

```bash
curl -X POST http://localhost:3000/sync/erp-to-salesforce/customers
```

ERP orders to Salesforce:

```bash
curl -X POST http://localhost:3000/sync/erp-to-salesforce/orders
```

ERP customers and orders to Salesforce:

```bash
curl -X POST http://localhost:3000/sync/erp-to-salesforce/all
```

Salesforce to ERP:

```bash
curl -X POST http://localhost:3000/sync/salesforce-to-erp
```

Operational sync status:

```bash
curl http://localhost:3000/sync/status
```

Relationship query demo:

```bash
curl http://localhost:3000/sync/salesforce/order-relationships
```

## End-To-End Demo Workflow

1. Reset the local Mock ERP middleware data:

```bash
curl -X POST http://localhost:3000/demo/reset/all
```

2. Confirm the app and JSON-backed ERP endpoints work:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/api/customers
curl http://localhost:3000/api/orders
```

3. Sync ERP data into Salesforce:

```bash
curl -X POST http://localhost:3000/sync/erp-to-salesforce/all
```

4. Verify Salesforce lookup relationships:

```bash
curl http://localhost:3000/sync/salesforce/order-relationships
```

5. Update a Salesforce customer record manually:

- Change `Name` or `Loyalty_Status__c`.
- Set `Last_Updated_By_System__c` to `Salesforce`.
- Keep `External_Customer_Id__c` populated.

Then run reverse sync:

```bash
curl -X POST http://localhost:3000/sync/salesforce-to-erp
curl http://localhost:3000/api/customers
```

6. Check the operational dashboard:

```bash
curl http://localhost:3000/sync/status
```

Expected status shape:

```json
{
  "success": true,
  "state": {
    "lastERPToSalesforceSync": "2026-05-21T10:00:00.000Z",
    "lastSalesforceToERPSync": "2026-05-21T10:05:00.000Z",
    "lastRunStatus": "SUCCESS",
    "lastRunError": null,
    "lastDirection": "Salesforce → ERP",
    "customersProcessed": 1,
    "ordersProcessed": 0,
    "failedRecords": 0
  }
}
```

7. Review logs:

```bash
tail -n 80 logs/sync.log
```

## Validation And Error Demos

Duplicate External IDs:

- Run `POST /sync/erp-to-salesforce/all` twice.
- Salesforce External ID upsert updates existing records instead of creating duplicates.

Invalid order total:

- Temporarily add this object to `data/orders.json`, then run order sync:

```json
{
  "order_id": "ORD-BAD-1",
  "customer_id": "CUST-1001",
  "order_total": 0
}
```

The sync response should include a failed record, and `logs/sync.log` should include `order_total must be greater than 0`.

Missing customer lookup:

- Temporarily add this object to `data/orders.json`, then run order sync:

```json
{
  "order_id": "ORD-BAD-2",
  "customer_id": "CUST-9999",
  "order_total": 250
}
```

Salesforce should reject the relationship mapping because no customer exists with `External_Customer_Id__c = CUST-9999`.

Expired access token:

- The centralized Salesforce client caches tokens and retries retryable failures.
- If Salesforce returns `401`, the client forces a refresh-token authentication attempt and retries the request.

## Salesforce API Behavior

Customer upsert:

```http
PATCH /services/data/v65.0/sobjects/Customer_Profile__c/External_Customer_Id__c/{customer_id}
```

Payload:

```json
{
  "Name": "Acme Retail",
  "Loyalty_Status__c": "Gold",
  "Last_Updated_By_System__c": "ERP"
}
```

Order upsert:

```http
PATCH /services/data/v65.0/sobjects/Customer_Order__c/External_Order_Id__c/{order_id}
```

Payload:

```json
{
  "Name": "ORD-9001",
  "Order_Total__c": 1250.5,
  "Last_Updated_By_System__c": "ERP",
  "Customer_Profile__r": {
    "External_Customer_Id__c": "CUST-1001"
  }
}
```

SOQL relationship query:

```sql
SELECT Id,
       Name,
       External_Order_Id__c,
       Order_Total__c,
       Customer_Profile__r.Name,
       Customer_Profile__r.External_Customer_Id__c
FROM Customer_Order__c
```

## Postman Collection

Import:

```text
postman/salesforce-mock-erp.postman_collection.json
```

The collection includes health checks, seed reset, CRUD examples, sync commands, status checks, relationship verification, and an invalid order demo request.

## Screenshots To Capture

For GitHub, resume, or interview walkthroughs, capture:

- Salesforce custom objects and field setup.
- Synced `Customer_Profile__c` records.
- Synced `Customer_Order__c` records.
- Lookup relationship from order to customer.
- `POST /sync/erp-to-salesforce/all` API response.
- `GET /sync/status` API response.
- `GET /sync/salesforce/order-relationships` API response.
- `logs/sync.log` showing one success and one validation failure.
- Postman collection run summary.

## Logging

Sync logs are written to:

```text
logs/sync.log
```

Each sync attempt logs:

- timestamp
- sync direction
- record type
- external id
- success or failure
- error details when available

## Architecture Notes

- `services/salesforceClient.js` centralizes Salesforce API calls, SOQL queries, External ID upserts, retry handling, and normalized error details.
- `services/salesforceAuth.js` owns OAuth refresh-token authentication and in-memory token cache.
- `data/sync-state.json` persists sync dashboard state across app restarts.
- `seed/*.json` files provide repeatable demo datasets.
