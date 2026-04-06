# Secure Bank Email Parsing API

This project is a TypeScript/Express backend for connecting Gmail inboxes, reading bank alert emails, sending the raw email text to an LLM parser, and storing selected transaction fields with encryption at rest.

Users do not provide raw sender email addresses anymore. They choose bank names. For known banks, the backend uses its internal sender allowlist. For unknown banks, the backend first verifies the bank against the user's connected Gmail using Gmail search plus message metadata headers only, then accepts the bank if a matching sender is found. During sync, the backend validates sender headers before fetching any email body.

## Folder Structure

```text
.
|-- prisma/
|   `-- schema.prisma
|-- src/
|   |-- app.ts
|   |-- server.ts
|   |-- config/
|   |   |-- banks.ts
|   |   `-- env.ts
|   |-- lib/
|   |   |-- google.ts
|   |   `-- prisma.ts
|   |-- routes/
|   |   |-- banks.ts
|   |   |-- auth.ts
|   |   `-- sync.ts
|   |-- services/
|   |   |-- llm.ts
|   |   `-- sync.ts
|   |-- types/
|   |   `-- transaction.ts
|   |-- utils/
|   |   |-- crypto.ts
|   |   `-- oauthState.ts
|-- .env.example
|-- .gitignore
|-- package.json
`-- tsconfig.json
```

## Security Notes

- `ConnectedAccount.encrypted_refresh_token` is encrypted with AES-256-GCM.
- Transaction fields are encrypted separately, each with its own IV and auth tag. This is a necessary hardening over a single shared `iv/auth_tag`, because AES-GCM nonces must not be reused across distinct encryptions.
- OAuth state is HMAC-signed to prevent tampering during the Google redirect flow.
- The sync job uses `gmail.readonly`, so it cannot mark emails as read after processing. The `Transaction.source_message_id` field is included to keep sync idempotent and prevent duplicate inserts.

## Quick Start

1. Copy `.env.example` to `.env` and fill in the secrets.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Generate the Prisma client:

   ```bash
   npx prisma generate
   ```

4. Run migrations:

   ```bash
   npx prisma migrate dev --name init
   ```

5. Start the API:

   ```bash
   npm run dev
   ```

## Docker

1. Copy `.env.example` to `.env` and fill in the required secrets.
2. Keep your Google and app secrets in `.env`.
3. Start the API and PostgreSQL with Docker Compose:

   ```bash
   docker compose up --build
   ```

4. The API will be available at `http://localhost:3000`.
5. PostgreSQL will be available at `localhost:5432`.

Notes:

- `docker-compose.yml` overrides `DATABASE_URL` for the API container so it connects to the `postgres` service instead of `localhost`.
- The container startup script runs `prisma migrate deploy` before launching the server.
- For production, replace the default Postgres credentials in `docker-compose.yml` and use real secrets in `.env`.

## API Endpoints

### Public

- `POST /users/register`
  - Body:

    ```json
    {
      "email": "user@example.com",
      "password": "strong-password"
    }
    ```

  - Response:

    ```json
    {
      "user": {
        "id": "ck...",
        "email": "user@example.com"
      },
      "token": "base64url.signature"
    }
    ```
  - Sends a welcome email when email delivery is configured.

- `POST /users/login`
  - Body:

    ```json
    {
      "email": "user@example.com",
      "password": "strong-password"
    }
    ```

- `GET /auth/google/callback`
  - Google redirect target. Exchanges the auth code, encrypts the refresh token, and stores the connected Gmail account.
  - Sends a Gmail-connected confirmation email when email delivery is configured.
  - Redirects to configured web or app success/error URLs after completion.

### Protected

Send `Authorization: Bearer <token>` on every protected request.

- `GET /users/me`
  - Returns the current user profile and counts.

- `GET /users/me/connected-accounts`
  - Lists Gmail accounts already connected.

- `DELETE /users/me/connected-accounts/:connectedAccountId`
  - Disconnects a Gmail account and cascades its transactions.

- `GET /users/me/bank-targets`
  - Lists all selected banks for the current user.

- `POST /users/me/bank-targets`
  - Body:

    ```json
    {
      "banks": ["GTBank", "UBA", "Access Bank"]
    }
    ```

  - You can also send `{ "bank_name": "GTBank" }` or `{ "bank_key": "gtbank" }`.
  - Response includes `bankTargets`, `createdCount`, and `skippedCount`.

- `DELETE /users/me/bank-targets/:bankTargetId`
  - Removes a selected bank.

- `POST /auth/google/url`
  - Returns a Google OAuth URL with `gmail.readonly` and `access_type=offline`.
  - Body:

    ```json
    {
      "platform": "web"
    }
    ```

  - Use `platform: "app"` for native deep-link redirect.
  - Response:

    ```json
    {
      "url": "https://accounts.google.com/o/oauth2/v2/auth?..."
    }
    ```

- `POST /sync/me`
  - Runs the Gmail fetch + LLM parse + encrypted transaction storage flow for the authenticated user.
  - Only emails whose senders match the allowlisted domains or addresses for the user's selected banks are fetched.
  - Supports optional month filtering:

    ```json
    {
      "month": 3,
      "year": 2026
    }
    ```

  - Response:

    ```json
    {
      "connectedAccountsScanned": 1,
      "candidateMessagesFound": 12,
      "messagesExamined": 12,
      "messagesFilteredOut": 4,
      "transactionsStored": 8
    }
    ```

- `GET /users/me/transactions?limit=20`
  - Returns decrypted transaction data for frontend display.
  - Supports optional filtering with:

    ```text
    ?limit=50&month=3&year=2026
    ```

    or

    ```text
    ?limit=50&date_from=2026-03-01T00:00:00.000Z&date_to=2026-03-31T23:59:59.999Z
    ```

  - Response:

    ```json
    {
      "transactions": [
        {
          "id": "ck...",
          "source_message_id": "1957...",
          "transaction_type": "debit",
          "date": "2026-04-01T10:15:00.000Z",
          "amount": "4500.00",
          "merchant_or_sender": "ACME STORE",
          "balance": "12000.50",
          "connectedAccount": {
            "id": "ck...",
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

- `GET /users/me/dashboard`
  - Returns dashboard analytics for the last 30 days by default.
  - Optional query:

    ```text
    ?days=30
    ```

  - Response includes:
    - KPI summary totals
    - daily cashflow series
    - top spending merchants
    - top income sources
    - largest transactions
    - account breakdown
    - AI-generated insights

- `POST /users/me/insight-emails/send`
  - Manually sends an insight-only email for testing.
  - Body:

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

  - These emails intentionally avoid exact monetary amounts.

## Frontend Integration Notes

- Base URL: `http://localhost:3000`
- Frontend origin must match `FRONTEND_ORIGIN` in `.env`.
- Store the `token` returned from `register` or `login`, then send it as a bearer token.
- Use bank-name selection, not freeform sender-email entry.
- Recommended connect flow:
  1. User logs in.
  2. Frontend loads `GET /banks` or `GET /banks/search?q=...`.
  3. User selects one or more banks by name.
  4. Frontend saves those banks with `POST /users/me/bank-targets`.
  5. Frontend calls `POST /auth/google/url`.
  6. Frontend redirects the browser to the returned Google URL.
  7. Google sends the user back to `/auth/google/callback`.
  8. Frontend refreshes `GET /users/me/connected-accounts`.
  9. Frontend calls `POST /sync/me`.
  10. Frontend reads `GET /users/me/transactions`.

## Bank Discovery Endpoints

- `GET /banks`
  - Returns the supported bank catalog.

- `GET /banks/search?q=gt`
  - Returns matching supported banks for autocomplete/search UI.

## Why This Matches Your Requirement

- The user enters a bank name, not an email address.
- The backend can verify unknown bank names from the user's Gmail before saving them.
- During sync, sender headers are checked before any full email body is read.
- Only the matched messages are fetched and parsed.
- No other unrelated email body is read by the sync flow.

## Frontend State You Should Keep

- `token`
- `currentUser`
- `connectedAccounts`
- `bankTargets`
- `transactions`
- `syncStatus`

## Important Production Note

- The included bearer token is intentionally lightweight for frontend integration. For production, you should replace it with a stronger session or JWT strategy, add refresh tokens, rate limiting, audit logging, and CSRF protection where browser cookies are used.
