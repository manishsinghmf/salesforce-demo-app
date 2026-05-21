# Salesforce ↔ Mock ERP Sync Prototype

This project demonstrates a bi-directional integration between a mock ERP service and Salesforce using Node.js, Express, REST APIs, External IDs, lookup relationship mapping, upserts, polling, validation, retries, and logging.

## Salesforce Setup

Create these custom objects and fields manually in your Salesforce Dev Org before running sync.

### Customer_Profile__c

Fields:

- `Name`: standard field
- `External_Customer_Id__c`: Text, External ID, Unique
- `Loyalty_Status__c`: Picklist, for example `Gold`, `Silver`, `Bronze`
- `Last_Updated_By_System__c`: Text

### Customer_Order__c

Fields:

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
- `INSTANCE_URL`: your Salesforce org base URL, for example `https://orgfarm-777853feab-dev-ed.develop.my.salesforce.com`
- `API_VERSION`, defaults to `v65.0`
- `PORT`, defaults to `3000`
- `POLL_CRON`, optional. Leave blank to disable scheduled polling.

The app builds the token endpoint from `INSTANCE_URL`:

```text
{INSTANCE_URL}/services/oauth2/token
```

This prototype uses OAuth refresh-token flow. Access tokens expire; the refresh token lets the app request new access tokens without storing Salesforce username, password, or security token. `USERNAME`, `PASSWORD`, and `SECURITY_TOKEN` are not used by the active auth flow.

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
  -d '{"customer_id":"ERP1003","name":"Maria Garcia","loyalty_status":"Bronze"}'
```

Create an order:

```bash
curl -X POST http://localhost:3000/api/orders \
  -H "Content-Type: application/json" \
  -d '{"order_id":"ORD1003","customer_id":"ERP1003","order_total":450}'
```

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

Sync status:

```bash
curl http://localhost:3000/sync/status
```

Relationship query demo:

```bash
curl http://localhost:3000/sync/salesforce/order-relationships
```

## Salesforce API Behavior

Customer upsert:

```http
PATCH /services/data/v65.0/sobjects/Customer_Profile__c/External_Customer_Id__c/{customer_id}
```

Payload:

```json
{
  "Name": "John Doe",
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
  "Name": "ORD1001",
  "Order_Total__c": 1200,
  "Last_Updated_By_System__c": "ERP",
  "Customer_Profile__r": {
    "External_Customer_Id__c": "ERP1001"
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

## Validation Scenarios

1. ERP customer creates Salesforce customer:
   - Run `POST /sync/erp-to-salesforce/customers`.
   - Verify `Customer_Profile__c.External_Customer_Id__c`.

2. ERP order creates Salesforce order with lookup:
   - Run `POST /sync/erp-to-salesforce/all`.
   - Run `GET /sync/salesforce/order-relationships`.

3. Salesforce customer update syncs back to ERP:
   - Update a Salesforce customer.
   - Set `Last_Updated_By_System__c` to `Salesforce`.
   - Run `POST /sync/salesforce-to-erp`.
   - Check `data/customers.json`.

4. Duplicate customer sync does not create duplicates:
   - Run `POST /sync/erp-to-salesforce/customers` twice.
   - External ID upsert updates the same Salesforce record.

5. Invalid order total triggers validation:
   - Try creating a local order with `order_total` <= 0.
   - Or create one directly in `data/orders.json` and run order sync.
   - The sync response and `logs/sync.log` should show failure.

## Error Handling

Salesforce API calls retry transient failures:

- network timeout
- `503`
- temporary auth failures

Retry timing:

- retry 1 after 2 seconds
- retry 2 after 4 seconds
- third failure returns an error

Validation failures, missing required fields, and invalid relationship mappings are not retried.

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
