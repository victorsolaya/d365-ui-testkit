---
app: Sales Hub
---
# Accounts

Example scenarios for the account form. Every second level heading is a scenario, every list item is a step.
Try them without any environment: `npx d365-test demo`

## Background
- Create a new account

## Create an account @smoke
- Fill in the form:
  - Account Name: Contoso {{random}}
  - Main Phone: 555 0100
  - Relationship Type: Customer
  - Primary Contact: Jane Doe
- Open the Details tab
- Set Credit Limit to 50000
- Select "DHL" in Shipping Method
- Save
- The record is saved
- Remember the record as customer
- Account Name is "Contoso {{random}}"
- Relationship Type is "Customer"
- Primary Contact is "Jane Doe"
- Credit Limit is greater than 1000

### Cleanup
- Delete {{customer}} via API

## The credit limit is locked while the account is on credit hold
- Open the Details tab
- Credit Limit is editable
- Set Credit Hold to Yes
- Credit Limit is locked
- Set Credit Hold to No
- Credit Limit is editable

## Preferred customers need a credit limit
- Credit Limit is optional
- Set Relationship Type to "Preferred Customer"
- Credit Limit is required

## An account can't be saved without a name
- Set Main Phone to "555 0199"
- Saving fails with "Account Name"
