# aidly-pay

Node.js + TypeScript migration of CodePagol/PayBridge, with all 16 gateway adapters. Original PHP sources and MIT attribution remain intact.

## Run locally

Requires Node.js 24 or later.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:3100 or GET /health. The default `AIDLY_MODE=local` disables outbound provider requests. Tests inject responses and never make payments.

Copy `.env.example` to `.env` and supply your own `AIDLY_API_TOKEN` for authenticated operations. Admin pages use HTTP Basic authentication: username `aidly`, password is the token. API clients use `Authorization: Bearer <token>`. Saving provider credentials requires a private `AIDLY_SETTINGS_KEY` containing 64 random hex characters. Keep `.env` private and untracked. Environment-only provider credentials need no settings encryption key.

```sh
npm test
```

The PHP differential tests use `PHP_BINARY` if set, otherwise `.runtime/php/usr/bin/php8.5`; they explicitly skip if unavailable. PHP is not needed by the running service. In this workspace a project-local official PHP runtime is available and all differential tests ran.

## HTTP API

- GET `/health`: service status and gateway count.
- GET `/api/gateways`: all 16 adapters.
- GET `/api/payment-gateways/active`: enabled gateways.
- POST `/api/payments/{gateway}/pay`: amount, optional currency/transaction_id and provider fields.
- POST `/api/payments/{gateway}/verify`: provider-specific identifiers.
- POST `/api/payments/{gateway}/refund`: transaction_id; only Stripe, PayPal and Binance have implemented refunds in the PHP source.
- GET/POST `/payment/{gateway}/success`, `/callback`, `/return`: verification callbacks.
- POST `/payment/{gateway}/webhook` or `/ipn`: webhook handling.
- GET `/admin/payment-gateways`: authenticated settings UI; POST `/{code}`, `/{code}/toggle`, `/{code}/default`: settings operations.

Payment API operations require a bearer token. Pay/refund also require `Idempotency-Key`. To contact a provider, supply sandbox credentials, set `AIDLY_MODE=provider`, and configure a provider-accessible APP_URL. Providers cannot call your loopback address.

See [openapi.json](openapi.json) for HTTP schemas, [gateway-contracts.json](gateway-contracts.json) for exact source input/config field inventories, [CLAUDE.md](CLAUDE.md) for the audited migration contract, and [VERIFICATION.md](VERIFICATION.md) for test evidence and limitations.

## Limits

This local development service does not fulfill orders, persist transaction settlement, calculate fees, or certify provider acceptance. Idempotency is process-local and does not survive restarts. Original unsupported refunds and provisional bank endpoints remain explicitly documented.

The new admin UI uses encrypted JSON settings in `.runtime/settings.json`. It does not import Laravel-encrypted database records or reproduce the Blade page visually. [Original PHP documentation](REFERENCE-PHP.md) remains available.

## Attribution

Derived from https://github.com/CodePagol/pay-bridge, commit `646c8c20ac546ef42959721364d7758e9121332f`. Original author: Md Jahangir Alam Rohan. See [LICENSE](LICENSE).

Admin settings show configuration presence separately from Enabled/Inactive. Configured means required checkout fields are present, not that the provider has accepted a test transaction. A disabled gateway cannot be default. Each expanded row has one Save changes action; saving returns to that gateway with feedback.
