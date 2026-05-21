# Salesforce ↔ Mock ERP Integration Prototype Plan

## Summary
Before implementation, create `plan.md` in the project root and write the finalized implementation plan there. Then scaffold and implement the Node.js + Express mock ERP integration prototype for Salesforce bi-directional sync.

Salesforce object/field setup remains manual, documented in `README.md`.

## Key Changes
- Create `plan.md` first with this implementation plan, so the repository contains the execution roadmap before code is added.
- Scaffold the Node project:
  - `server.js`
  - `package.json`
  - `.env.example`
  - `README.md`
  - `data/customers.json`
  - `data/orders.json`
  - `routes/customers.js`
  - `routes/orders.js`
  - `services/salesforceAuth.js`
  - `services/salesforceCustomerSync.js`
  - `services/salesforceOrderSync.js`
  - `services/pollingService.js`
  - `services/logger.js`
  - `config/env.js`
  - `logs/.gitkeep`

- Use:
  - `express`
  - `axios`
  - `dotenv`
  - `node-cron`
  - built-in `fs/promises`

## Implementation
- Add mock ERP REST APIs:
  - `GET /api/customers`
  - `POST /api/customers`
  - `PUT /api/customers/:customer_id`
  - `GET /api/orders`
  - `POST /api/orders`
  - `PUT /api/orders/:order_id`

- Add sync APIs:
  - `POST /sync/erp-to-salesforce/customers`
  - `POST /sync/erp-to-salesforce/orders`
  - `POST /sync/erp-to-salesforce/all`
  - `POST /sync/salesforce-to-erp`
  - `GET /sync/status`

- Implement Salesforce OAuth refresh-token authentication using env vars:
  - `CLIENT_ID`
  - `CLIENT_SECRET`
  - `REFRESH_TOKEN`
  - `INSTANCE_URL`
  - `API_VERSION`, default `v65.0`
  - `PORT`, default `3000`
  - `POLL_CRON`, default disabled or documented

- ERP → Salesforce customer sync:
  - Read `data/customers.json`.
  - Validate `customer_id`, `name`, and `loyalty_status`.
  - Upsert by `External_Customer_Id__c`.
  - Set `Last_Updated_By_System__c = "ERP"`.

- ERP → Salesforce order sync:
  - Read `data/orders.json`.
  - Validate `order_id`, `customer_id`, and `order_total > 0`.
  - Upsert by `External_Order_Id__c`.
  - Map lookup using parent external id:
    `Customer_Profile__r.External_Customer_Id__c`.
  - Set `Last_Updated_By_System__c = "ERP"`.

- Salesforce → ERP sync:
  - Query records changed after the last sync timestamp.
  - Ignore Salesforce records where `Last_Updated_By_System__c = "ERP"`.
  - Upsert changed Salesforce customer/order data into local JSON files by external id.
  - Keep basic sync status in memory for prototype use.

- Add Salesforce relationship query demo:
  - Query `Customer_Order__c` with `Customer_Profile__r.Name` and `Customer_Profile__r.External_Customer_Id__c`.

## Error Handling And Logging
- Add retry wrapper for Salesforce API calls:
  - Retry after 2 seconds, then 4 seconds, then fail.
  - Retry network timeouts, HTTP `503`, and temporary auth failures.
  - Do not retry validation failures, missing required fields, or invalid relationship mappings.

- Log sync events to `logs/sync.log`:
  - timestamp
  - direction
  - record type
  - external id
  - success/failure
  - error details

- Return structured sync responses with:
  - `success`
  - `processed`
  - `createdOrUpdated`
  - `failed`
  - per-record result details

## Documentation
- `README.md` will include:
  - Salesforce custom object setup steps.
  - Required fields and validation rule.
  - `.env` setup.
  - Install/start commands.
  - Postman/curl examples.
  - Validation scenarios.
  - SOQL relationship query example.

- Manual Salesforce setup:
  - `Customer_Profile__c`
    - `External_Customer_Id__c`: Text, External ID, Unique
    - `Loyalty_Status__c`: Picklist
    - `Last_Updated_By_System__c`: Text
  - `Customer_Order__c`
    - `External_Order_Id__c`: Text, External ID, Unique
    - `Order_Total__c`: Currency
    - `Last_Updated_By_System__c`: Text
    - Lookup to `Customer_Profile__c`
  - Validation rule:
    - Formula: `Order_Total__c <= 0`
    - Message: `Order total must be greater than 0`

## Test Plan
- Run `npm install`.
- Run `npm start`.
- Verify:
  - ERP customer creates Salesforce customer.
  - ERP order creates Salesforce order with lookup relationship.
  - Salesforce customer update syncs back to ERP.
  - Duplicate customer sync does not create duplicates.
  - Invalid order total triggers validation failure.
  - Logs are written to `logs/sync.log`.
  - SOQL relationship query confirms parent-child mapping.

## Assumptions
- Salesforce objects and fields will be created manually before running sync.
- The lookup relationship name is `Customer_Profile__r`; if Salesforce generates a different relationship name, update the config/documented payload.
- JSON file persistence is acceptable for the prototype.
- Conflict handling is intentionally basic and uses `Last_Updated_By_System__c` plus `LastModifiedDate`.
