# Frontend AI Handoff

Use this backend contract exactly as implemented today.

## Base URL and Auth

- Local API base URL: `http://localhost:3000`
- Protected endpoints require:
  - `Authorization: Bearer <token>`

## OAuth Flow

1. Call `POST /auth/google/url`
   - Body:

     ```json
     {
       "platform": "web"
     }
     ```

   - Use `platform: "app"` for native apps.
2. Redirect the browser to the returned `url`
3. Google returns to backend callback
4. Backend redirects to:
   - `WEB_OAUTH_SUCCESS_URL?status=success&email=user@gmail.com`
   - or `WEB_OAUTH_ERROR_URL?status=error&message=...`

For native apps, backend redirects to:

- `APP_OAUTH_SUCCESS_URL?status=success&email=user@gmail.com`
- `APP_OAUTH_ERROR_URL?status=error&message=...`

Automatic emails:

- A welcome email is sent after successful registration
- A confirmation email is sent after Gmail is connected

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

## Dashboard

### `GET /users/me/dashboard`

Optional query param:

- `days=30`

Default behavior:

- returns analytics for the last 30 days irrespective of calendar month boundaries

Response:

```json
{
  "period": {
    "days": 30,
    "startDate": "2026-03-04T00:00:00.000Z",
    "endDate": "2026-04-02T12:00:00.000Z"
  },
  "summary": {
    "transactionCount": 42,
    "creditCount": 10,
    "debitCount": 32,
    "totalCreditAmount": 420000,
    "totalDebitAmount": 265500.75,
    "netFlow": 154499.25,
    "averageCreditAmount": 42000,
    "averageDebitAmount": 8296.9,
    "activeDays": 18,
    "latestBalance": 36963.88,
    "latestBalanceDate": "2026-04-01T11:24:00.000Z"
  },
  "dailySeries": [
    {
      "date": "2026-04-01",
      "transactionCount": 4,
      "creditAmount": 50000,
      "debitAmount": 1700,
      "netFlow": 48300
    }
  ],
  "topSpendingMerchants": [
    {
      "merchant": "Bills-YouTube",
      "transactionCount": 3,
      "totalAmount": 5100
    }
  ],
  "topIncomeSources": [
    {
      "merchant": "Salary",
      "transactionCount": 1,
      "totalAmount": 200000
    }
  ],
  "largestTransactions": [
    {
      "id": "cm...",
      "transaction_type": "credit",
      "merchant_or_sender": "Salary",
      "amount": 200000,
      "currency": "NGN",
      "date": "2026-03-29T08:00:00.000Z",
      "connectedAccount": {
        "id": "cm...",
        "email_address": "user@gmail.com"
      }
    }
  ],
  "accountBreakdown": [
    {
      "connectedAccountId": "cm...",
      "email_address": "user@gmail.com",
      "status": "CONNECTED",
      "transactionCount": 42,
      "creditAmount": 420000,
      "debitAmount": 265500.75,
      "netFlow": 154499.25,
      "lastSyncAt": "2026-04-02T11:45:00.000Z",
      "lastSyncError": null
    }
  ],
  "insights": {
    "summary": "Cash flow remained positive over the last 30 days, driven by a few large incoming credits while recurring digital bill payments made up most debits.",
    "highlights": [
      "Salary was the largest income source.",
      "Bills-YouTube was the top spending merchant."
    ],
    "risks": [
      "A high share of outgoing transactions is concentrated in a small set of merchants."
    ],
    "opportunities": [
      "Review recurring digital subscriptions to reduce monthly spend."
    ],
    "generatedBy": "ai"
  }
}
```

Frontend usage:

- call this endpoint on dashboard load
- use `summary` for KPI cards
- use `dailySeries` for charts
- use `topSpendingMerchants`, `topIncomeSources`, and `largestTransactions` for leaderboard widgets
- use `accountBreakdown` for account-level analytics
- use `insights` for the AI summary panel

## Insight Emails

The backend can send AI-generated transaction insight emails on a schedule.

- Weekly cadence: controlled by `WEEKLY_INSIGHT_CRON`
- Monthly cadence: controlled by `MONTHLY_INSIGHT_CRON`
- Scheduler is enabled only when `ENABLE_INSIGHT_EMAILS=true`

Important:

- These emails are insight-only
- They must not include exact monetary amounts
- They are generated from stored transaction trends

### `POST /users/me/insight-emails/send`

Manual trigger for testing:

```json
{
  "period": "WEEKLY"
}
```

or

```json
{
  "period": "MONTHLY"
}
```

Response:

```json
{
  "status": "SENT",
  "message": "Insight email sent successfully.",
  "generatedBy": "ai"
}
```

Possible statuses:

- `SENT`
- `SKIPPED`
- `FAILED`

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

type DashboardResponse = {
  period: {
    days: number;
    startDate: string;
    endDate: string;
  };
  summary: {
    transactionCount: number;
    creditCount: number;
    debitCount: number;
    totalCreditAmount: number;
    totalDebitAmount: number;
    netFlow: number;
    averageCreditAmount: number;
    averageDebitAmount: number;
    activeDays: number;
    latestBalance: number | null;
    latestBalanceDate: string | null;
  };
  dailySeries: Array<{
    date: string;
    transactionCount: number;
    creditAmount: number;
    debitAmount: number;
    netFlow: number;
  }>;
  topSpendingMerchants: Array<{
    merchant: string;
    transactionCount: number;
    totalAmount: number;
  }>;
  topIncomeSources: Array<{
    merchant: string;
    transactionCount: number;
    totalAmount: number;
  }>;
  largestTransactions: Array<{
    id: string;
    transaction_type: string;
    merchant_or_sender: string;
    amount: number;
    currency: string | null;
    date: string;
    connectedAccount: {
      id: string;
      email_address: string;
    };
  }>;
  accountBreakdown: Array<{
    connectedAccountId: string;
    email_address: string;
    status: "CONNECTED" | "SYNCING" | "ERROR" | "REQUIRES_REAUTH";
    transactionCount: number;
    creditAmount: number;
    debitAmount: number;
    netFlow: number;
    lastSyncAt: string | null;
    lastSyncError: string | null;
  }>;
  insights: {
    summary: string;
    highlights: string[];
    risks: string[];
    opportunities: string[];
    generatedBy: "ai" | "rule_based";
  };
};
```
