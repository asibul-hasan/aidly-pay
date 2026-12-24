# Verification report — aidly-pay

Verified 2026-12-20 in `/home/asibul/app/features/aidly-pay` against original commit `646c8c20ac546ef42959721364d7758e9121332f`.

## Completed

- Phase 1: `CLAUDE.md` and `AGENT.md` were written before migration code. The contract contains all 16 gateways, source request/response branches, routes, config aliases, domain gaps and verification gates. Exact source excerpts remain frozen in the appendix.
- Phase 2: Node 24.21.0, TypeScript strict/ESM, all 16 adapters, HTTP API, local admin interface, encrypted settings, environment mapping, OpenAPI schema, tests, dependency lockfile and local server.
- `npm test`: **191 passed, 0 failed, 0 skipped**. Includes **94 direct comparisons against the unchanged PHP implementation** and 97 adapter/webhook/HTTP/settings checks.
- Direct PHP comparison covers initiation success/failure for 14 HTTP adapters, full QR initiation, Nagad two-step encrypted initiation, verification success/failure/missing fields for all 16, all 13 unsupported refunds, and all three implemented refund result formats.
- Complete outbound request comparisons cover happy-path initiation and verification. Time/generated order fields are normalized where unavoidable. Binance timestamp/nonce/signature are independently checked in TypeScript fixtures rather than compared byte-for-byte against random PHP values. Nagad encrypted completion payloads are decrypted with generated fixture keys and compared semantically; randomized initial challenges/ciphertexts are not equated.
- Webhook tests cover the 16 adapters, valid/invalid/missing signature cases, stale Stripe timestamps, raw request bytes, provider inquiry, and explicitly unsupported bKash webhooks.
- HTTP integration tests cover health, registry, auth, JSON/form/query callbacks, body limits, invalid amounts, aliases, local-mode blocking, concurrent idempotency replay/conflict, active/default settings, encrypted persistence and admin form defaults.
- Build succeeds. Dependency installation reported zero known vulnerabilities in the installed five-package tree. `git diff --check` passes. Original PHP drivers/config/routes/views/migrations/Composer files/LICENSE have no diff.
- An official Ubuntu PHP 8.5 CLI package was extracted under ignored `.runtime/php`, without installing system packages. Its SHA-512 checksum was checked against package metadata. PHP is used only by tests, not the server.

## Running service

- URL: http://127.0.0.1:3100
- Health: GET /health -> HTTP 200, status=ok, service=aidly-pay, gateways=16, mode=local.
- GET /api/gateways -> 16 entries.
- Authenticated POST /api/payments/bangla_qr/pay -> success, amount=1, currency=BDT, transaction_id=local-smoke-check. This generates a QR payload; it does not prove payment or settlement and did not contact the QR image service.
- Authenticated GET /admin/payment-gateways -> HTTP 200 and aidly-pay HTML. No visual browser audit was performed.
- **No provider network calls were made.**
- A private, ignored, mode-0600 `.env` contains locally generated AIDLY_API_TOKEN and AIDLY_SETTINGS_KEY. Values were not printed. Admin username is `aidly`; password is the AIDLY_API_TOKEN from that local file. Keep it private.
- Restart using `npm start`. Build using `npm run build`. Run all tests using `npm test`. PHP tests explicitly skip on a machine without PHP_BINARY or the optional project-local PHP runtime.

## Gateway verification matrix

All rows have mocked initiation and verification coverage. No row has been exercised against a real provider account.

| Gateway | Local initiation/status | Refund behavior | External work still required |
|---|---|---|---|
| bKash Tokenized | PHP compared | Original unsupported response | Sandbox grant/create/execute; merchant callback; refund/webhook definitions |
| bKash PWG | PHP compared | Original unsupported response | Same; verify PWG endpoint/version assigned to merchant |
| Nagad | PHP compared, generated RSA fixture keys | Original unsupported response | Merchant/provider keys, real two-step challenge exchange and callback |
| Rocket/DBBL | PHP compared, JSON and text branches tested | Original unsupported response | Confirm assigned SOAP/REST protocol and endpoints; source calls its flow a modernized representation |
| Upay | PHP compared | Original unsupported response | Merchant-auth/init/status against assigned UAT account |
| Bangla QR | PHP compared, CRC standard vector | Original unsupported response | Acquirer merchant/terminal registration, EMV acceptance, verification endpoint and IPN agreement |
| Binance Pay | PHP compared; source HMAC serialization tested | Original request/result preserved | Confirm live merchant API/protocol, webhook signature protocol and source spelling `prepardId`; source ignores sandbox flag and uses one host |
| NOWPayments | PHP compared | Original unsupported response | Sandbox API key/IPN secret; nested payload canonicalization; actual invoice settlement |
| SSLCommerz | PHP compared; form/IPN fixtures tested | Original unsupported response | Sandbox store credentials and end-to-end validation/IPN |
| AamarPay | PHP compared | Original unsupported response | Merchant signature key and status inquiry; network IPN handling |
| SurjoPay | PHP compared | Original unsupported response | Merchant token/prefix and sandbox secret-pay/verification |
| PortPay | PHP compared | Original unsupported response | Source explicitly uses example URLs/payload assumptions; obtain actual merchant API contract |
| Sonali Pay | PHP compared; form/XML/fallback tested | Original unsupported response | Source assumes modern endpoints; confirm real bank protocol, credentials and amount reconciliation |
| EPS | PHP compared | Original unsupported response | Merchant/store IDs, API user/password/hash key, actual response variants |
| Stripe | PHP compared; signed webhook tested | Source payment-intent refund | Test secret/webhook secret, Checkout request encoding acceptance and currency behavior |
| PayPal | PHP compared; webhook verification mocked | Capture-ID refund | Sandbox client credentials/webhook ID; capture/refund and official verification endpoint |

## Exact assumptions and intentional differences

1. The source library is the behavioral baseline, not proof of provider acceptance. Some source URLs and schemas are explicitly provisional. All 16 codes are preserved; unsupported features stay unsupported rather than being invented.
2. The service retains source monetary mappings, including Stripe's fixed two-decimal minor-unit conversion and BDT-only outputs for certain banks. Decimal rounding is explicit; currencies with other scales need provider validation. No fees are added. No FX conversion exists.
3. A successful initiation means a checkout/QR was created. There is no order fulfillment or durable transaction state machine. A failed verification may mean pending. Consumers must reconcile expected order ID, amount and currency before fulfillment.
4. Public status-only webhook handlers now perform server verification (AamarPay, Nagad, Rocket, Upay, PortPay, Sonali). Their former status-only messages/raw results therefore differ. Stripe now validates its timestamped signature; PayPal calls its webhook-verification endpoint. Binance and Bangla QR now require signature/secret presence for the source-defined signature format. EPS ignores callback fallback status/amount when its server inquiry lacks these fields. Bangla QR verification requires an acquirer endpoint. These are deliberate differences and prevent claiming literal 100% behavior parity.
5. The source-defined Binance HMAC webhook scheme, NOWPayments top-level key sorting, SSLCommerz digest format and QR scheme are implemented for compatibility. Provider-issued protocol/certificate details still require verification. No claim of cryptographic protocol certification is made.
6. Error exceptions return a generic failure rather than echoing potentially sensitive transport exception text. Requests use a 30-second timeout, TLS verification, and no automatic retries. Failure fixtures verify no retries; real timeout expiry/network outages were not exercised against providers.
7. New HTTP operations require authentication, validate positive amounts up to 1e12 and body size <=256 KiB, and prohibit untrusted EPS extra_payload overrides. Trusted library callers retain extra_payload behavior. Upstream URL path identifiers are encoded; malformed/scientific numeric input is rejected by HTTP.
8. New idempotency coalesces identical pay/refund requests within one process; reusing a key with different serialized input returns 409. Keys are scoped by gateway/action; memory is capped at 10,000 entries. This does not survive restart, provide multi-worker guarantees, or deduplicate webhook fulfillment. Input key order affects comparison. Durable order/settlement storage must be added for production.
9. Generated IDs use UUIDs rather than PHP uniqid prefixes. Dates use UTC in the Node adapters; PHP date formatting depends on the host timezone. Typical IDs and ASCII QR fields are verified; exact invalid UTF-8 truncation behavior is not claimed.
10. Admin metadata is initialized on service creation, rather than lazily on the first Laravel admin request. Settings use AES-256-GCM-encrypted credential JSON in a local file; no plaintext fallback and no Laravel encrypted-data importer. Basic/Bearer auth and same-origin form checks replace Laravel sessions/middleware. The UI is functional but not visually identical. Blank key/secret/password inputs retain existing values; non-secret fields show effective config. Environment config plus saved credentials is supported. Provider calls remain a separate authenticated API; enabled/default metadata does not enforce order access policy.
11. The source's sample GET /payment/checkout and its hardcoded example order/host-app /home and /dashboard pages are not exposed. The Node service instead provides authenticated POST payment initiation and JSON callback results; fail/cancel redirects to its root. This is explicitly a new HTTP service, not a drop-in Laravel host application. Gateway callback/ipn/return routes absent from the original installed routes are now registered.
12. Plugin identity is unbound; no other project's MCP, memory, servers or credentials were used. Origin remains CodePagol/pay-bridge; local project/package name is aidly-pay. No new GitHub repository was created and nothing was committed or pushed.

## What “100% parity” does not mean here

The tests establish the documented fixture behavior, including direct PHP comparison. They are not exhaustive branch equivalence or live provider certification. Security changes, new HTTP behavior and replacement admin persistence are deliberate deviations listed above. All gateways need merchant sandbox verification before real payment use. This service is ready for local development, not certified production payment processing.

## Admin audit follow-up — 2026-12-20

All six UI audit findings corrected. Full suite: **197 passed, 0 failed, 0 skipped**, including the existing 94 PHP differential comparisons. New regression cases cover readiness for all 16 gateways, default invariants and older settings, one form per row, mobile environment visibility in CSS, placeholder contrast, authenticated browser-style POST/redirect/GET feedback and failed-save rollback. No provider calls made. BrowserOS neo is disconnected, so visual viewport rendering remains unverified. No promotional text or external builder links were found in project files.
