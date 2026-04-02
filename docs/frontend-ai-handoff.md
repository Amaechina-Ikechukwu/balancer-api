# Frontend AI Handoff

Use this backend contract exactly as implemented today.

## Base URL and Auth

- Local API base URL: `http://localhost:3000`
- Protected endpoints require:
  - `Authorization: Bearer <token>`

## OAuth Flow

1. Call `POST /auth/google/url`
2. Redirect the browser to the returned `url`
3. Google returns to backend callback
4. Backend redirects to:
   - `FRONTEND_OAUTH_SUCCESS_URL?status=success&email=user@gmail.com`
   - or `FRONTEND_OAUTH_ERROR_URL?status=error&message=...`

## Supported Banks

### `GET /banks`

```json
{
  "banks": [
    {
      "key": "gtbank",
      "name": "GTBank",
      "aliases": ["gtbank", "guaranty trust bank", "guaranty trust", "gtb"]
    },
    {
      "key": "opay",
      "name": "OPay",
      "aliases": ["opay", "o pay"]
    }
  ]
}
```

### `GET /banks/search?q=monie`

```json
{
  "banks": []
}
```

- Search returns partial matches against canonical bank name and aliases.
- Bank objects are:
  - `key: string`
  - `name: string`
  - `aliases: string[]`

## Bank Targets

### `POST /users/me/bank-targets`

Request:

```json
{
  "banks": ["Moniepoint", "GTBank"]
}
```

Success response:

```json
{
  "bankTargets": [
    {
      "id": "cm...",
      "userId": "cm...",
      "bank_key": "moniepoint",
      "bank_name": "Moniepoint",
      "createdAt": "2026-04-02T10:00:00.000Z",
      "updatedAt": "2026-04-02T10:00:00.000Z"
    }
  ],
  "createdCount": 1,
  "skippedCount": 0
}
```

Failure response:

```json
{
  "error": "One or more banks could not be verified from Gmail.",
  "unsupportedBanks": ["UnknownBank"]
}
```

### `GET /users/me/bank-targets`

```json
{
  "bankTargets": [
    {
      "id": "cm...",
      "userId": "cm...",
      "bank_key": "gtbank",
      "bank_name": "GTBank",
      "createdAt": "2026-04-02T10:00:00.000Z",
      "updatedAt": "2026-04-02T10:00:00.000Z"
    }
  ]
}
```

### `DELETE /users/me/bank-targets/:bankTargetId`

```json
{
  "message": "Bank target removed."
}
```

- Delete is by `id`.
- There is no update endpoint yet.

## Connected Accounts

### `GET /users/me/connected-accounts`

```json
{
  "connectedAccounts": [
    {
      "id": "cm...",
      "email_address": "user@gmail.com",
      "status": "CONNECTED",
      "lastSyncAt": "2026-04-02T11:00:00.000Z",
      "lastSyncError": null,
      "createdAt": "2026-04-02T09:00:00.000Z",
      "updatedAt": "2026-04-02T11:00:00.000Z"
    }
  ]
}
```

Allowed status values:

- `CONNECTED`
- `SYNCING`
- `ERROR`
- `REQUIRES_REAUTH`

Use:

- `email_address` for Gmail email
- `lastSyncAt` for last successful sync timestamp
- `lastSyncError` for UI error state

## Sync

### `POST /sync/me`

Request:

```json
{
  "month": 3,
  "year": 2026
}
```

Response:

```json
{
  "connectedAccountsScanned": 1,
  "candidateMessagesFound": 12,
  "messagesExamined": 8,
  "messagesFilteredOut": 3,
  "transactionsStored": 5
}
```

- `month` and `year` are optional but recommended for speed.
- Frontend should default them to the current month/year.

## Transactions

### `GET /users/me/transactions?limit=50`

Supported query params:

- `limit=50`
- `month=3&year=2026`
- `date_from=2026-03-01T00:00:00.000Z&date_to=2026-03-31T23:59:59.999Z`

- You may use `month` and `year` together.
- Or use `date_from` and/or `date_to`.
- If both month/year and explicit dates are sent, explicit dates win for overlapping bounds.

```json
{
  "transactions": [
    {
      "id": "cm...",
      "source_message_id": "19d403749b39e358",
      "transaction_type": "debit",
      "currency": "NGN",
      "date": "2026-03-30T19:27:02.000Z",
      "amount": "1700.00",
      "merchant_or_sender": "Bills-YouTube",
      "balance": "36963.88",
      "connectedAccount": {
        "id": "cm...",
        "email_address": "user@gmail.com"
      }
    }
  ],
  "filters": {
    "limit": 50,
    "month": 3,
    "year": 2026,
    "date_from": null,
    "date_to": null
  }
}
```

Field notes:

- `amount` is a string
- `balance` is a string
- `currency` is a nullable string
- Gmail account email is `connectedAccount.email_address`

## Frontend Flow

1. Register or login
2. Connect Gmail
3. User types bank names
4. Save bank names with `POST /users/me/bank-targets`
5. Read connected accounts and bank targets
6. Run `POST /sync/me` with current `month` and `year`
7. Read `GET /users/me/transactions?limit=50`

## Frontend Data Models

```ts
type Bank = {
  key: string;
  name: string;
  aliases: string[];
};

type BankTarget = {
  id: string;
  userId: string;
  bank_key: string;
  bank_name: string;
  createdAt: string;
  updatedAt: string;
};

type ConnectedAccount = {
  id: string;
  email_address: string;
  status: "CONNECTED" | "SYNCING" | "ERROR" | "REQUIRES_REAUTH";
  lastSyncAt: string | null;
  lastSyncError: string | null;
  createdAt: string;
  updatedAt: string;
};

type Transaction = {
  id: string;
  source_message_id: string;
  transaction_type: string;
  currency: string | null;
  date: string;
  amount: string;
  merchant_or_sender: string;
  balance: string;
  connectedAccount: {
    id: string;
    email_address: string;
  };
};
```
