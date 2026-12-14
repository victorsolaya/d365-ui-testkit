# Contacts of an account

Shows test data created through the Web API, lists, subgrids and buttons.

## Existing accounts are found in the list
- Show all accounts
- The list shows at least 3 records
- Open the account "Contoso"
- The subgrid Contacts has at least 1 record
- Click the button "Check Credit"
- Description is "Credit checked"

## A contact created from the subgrid belongs to the account @smoke
- Create an account via API as customer

  | Column | Value |
  | --- | --- |
  | name | Fabrikam {{random}} |

- Open the record {{customer}}
- The subgrid Contacts is empty
- Add a new record in the subgrid Contacts
- Set Last Name to "Lovelace {{random}}"
- Company Name is {{customer}}
- Save
- Remember the record as person
- Open the record {{customer}}
- The subgrid Contacts has 1 record

### Cleanup
- Delete {{person}} via API
- Delete {{customer}} via API
