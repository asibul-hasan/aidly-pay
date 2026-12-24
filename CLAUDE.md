# aidly-pay migration contract

Written before any TypeScript migration code. Audit date: 2026-12-20. Environment: local development only. Source: CodePagol/pay-bridge, commit 646c8c20ac546ef42959721364d7758e9121332f. Preserve original MIT attribution and PHP sources as the reference implementation.

## Meaning of parity

This repository is a library, not a running Laravel application. There is no transaction database, fee engine, order fulfillment, durable idempotency, or reconciliation scheduler. README claims are not executable behavior. Exact source contracts are incorporated below, including every driver request, response branch, default, header, query parameter and message. The appended source is normative where this summary omits a detail.

100% parity is a target, not a claim: every pay/verify/refund/webhook branch, HTTP encoding, null/missing field, numeric/string comparison, exception and side effect must have an independent fixture and a passing PHP-versus-Node comparison (excluding injected time/random identifiers). Mock tests alone establish only fixture compatibility. Real provider acceptance additionally requires merchant sandbox credentials and provider-approved endpoints. Any unchecked item must be reported as unverified.

## Inventory

| Code | Initiation | Verification / reconciliation | Webhook / IPN in PHP | Refund |
|---|---|---|---|---|
| bkash_tokenize | token grant then checkout/create JSON; statusCode string 0000; bkashURL | paymentID/payment_id + status=success; grant then execute; returns trxID | always false, pending | unsupported |
| bkash_pwg | tokenized/checkout/token/grant then create | paymentID/payment_id; execute; status not required | always false, pending | unsupported |
| nagad | two-step initialize and complete; RSA encrypted JSON and SHA256 signatures; BDT 050 | GET verify/payment/{reference}; success case-insensitive; returns orderId | status=Success only; no signature check | unsupported |
| rocket | form createTransaction; JSON transactionId or TRANSACTION_ID text; distinct redirect paths | form verifyTransaction; ACCEPTED JSON or RESULT: OK text | RESULT=OK only | unsupported |
| upay | merchant-auth then merchant-payment-init JSON | GET single-payment-status/{txn_id}; successful | successful status only | unsupported |
| bangla_qr | optional acquirer JSON; fallback EMV TLV and CRC16; extra qr_payload/qr_image_url | optional acquirer verify JSON; otherwise trusts supplied status | optional sorted JSON SHA256 HMAC; status SUCCESS/PAID/COMPLETED/0000 | unsupported |
| binance_pay | JSON v2/order; HMAC SHA512 uppercase timestamp-newline-nonce-newline-body-newline; redirect fallback universalUrl/checkoutUrl/deeplink | v2/order/query; status SUCCESS and data.status PAID; returns tradeNo | source HMAC format; bizStatus PAY_SUCCESS; data object or encoded JSON | v1/refund/order; source field is literally prepardId |
| nowpayments | POST invoice JSON; x-api-key; invoice_url | GET payment/{payment_id}; finished/confirmed success; waiting/confirming/sending pending | required x-nowpayments-sig; SHA512 HMAC top-level key-sorted JSON | unsupported |
| sslcommerz | form gwprocess/v4/api.php; SUCCESS/GatewayPageURL | POST validator/api/validationserverAPI.php with val_id,store_id,store_passwd,v=1,format=json query; VALID/VALIDATED | verify_key-selected sorted key=value joined by &, MD5 store password, MD5 digest | unsupported |
| aamarpay | JSON jsonpost.php; payment_url; result absent/true/string true | form api/v1/trxcheck/request.php; request_id/store_id/signature_key/type; successful | pay_status=Successful only | unsupported |
| surjopay | JSON api/get_token then api/secret-pay; Bearer | JSON api/verification; array first sp_code loosely equals 1000 | delegates verify | unsupported |
| portpay | JSON checkout/create; success strictly true | JSON checkout/verify; paid | paid status only | unsupported; source endpoints explicitly examples |
| sonalipay | form api/pay; checkout_url or false + direct form payload | text/xml api/verify; literal Status SUCCESS; callback amount | status SUCCESS only | unsupported; source endpoints/response explicitly assumptions |
| eps | JSON Auth/GetToken; x-hash Base64 HMAC SHA512(username); InitializeEPS uses transaction ID hash and Bearer | GET CheckMerchantTransactionStatus?merchantTransactionId=; aliases and nested status; SUCCESS/SUCCESSFUL/COMPLETED/PAID | requires identifier then delegates verify | unsupported |
| stripe | checkout/sessions JSON in source; rounds amount*100; url | GET session; payment_status paid; amount_total/100 | checkout.session.completed and paid; no signature checked in source | form refunds with payment_intent; succeeded |
| paypal | Basic OAuth form token; JSON v2/checkout/orders; approve link | POST capture using token query field; COMPLETED; capture amount | PAYMENT.CAPTURE.COMPLETED only, resource.id | POST v2/payments/captures/{captureId}/refund; COMPLETED |

## Existing HTTP contract

Only routes/web.php is installed by the Laravel service provider, and only when PAY_BRIDGE_ADMIN_ENABLED=true. Laravel authentication/session/CSRF behavior is supplied by the host application; its login route and middleware are not defined here.

- GET /admin/payment-gateways: HTML settings page; seeds missing gateways inactive, sandbox=true, SSLCommerz default. Fields are in PaymentGatewaySetting::getFieldDefinitions below.
- POST /admin/payment-gateways/{code}: credentials object plus is_active,is_sandbox,optional is_default; password fields left blank retain prior value; default forces active and clears others; 302 back with flash message. Unknown code: framework 404.
- POST /admin/payment-gateways/{code}/toggle: toggles active; Accept application/json returns 200 {success:true,is_active:boolean,message:string}; otherwise 302 back.
- POST /admin/payment-gateways/{code}/default: sets/unsets default, enables new default, clears others; JSON 200 {success:true,message:string} or 302 back.
- GET /api/payment-gateways/active: 200 {success:true,gateways:[{code,name,category,is_default,is_sandbox}]}, ordered by sort_order.
- examples/web.php is NOT installed automatically. GET /payment/checkout accepts ?gateway=sslcommerz and uses hardcoded sample order; redirects. POST /payment/{gateway}/success calls verify and redirects /dashboard or /home. POST fail/cancel redirects /home. POST webhook returns 200 {message:"Processed successfully"}, 400 {message:"Invalid Webhook Signature or Status"}, or 500 {error:"Server Error"}.
- callback, ipn, return paths emitted by drivers are often not registered by examples. Node must support these aliases, plus GET redirects, explicitly as additions.

### Library schema

pay(input object), verify(input object), refund(transactionId string), webhook(payload object, request context). Common response always contains success:boolean,message:string,transaction_id:string|null,redirect_url:string|null,amount:number|null,currency:string|null,raw_response:object|array. Bangla QR additionally returns qr_payload:string and qr_image_url:string on success. Each driver has differing transaction identifier semantics: preserve provider IDs rather than falsely mapping them to order IDs.

Pay amount is required by most drivers; currency,transaction_id,customer_name/email/phone/address/city/state/postcode/post_code/country,product_name are optional. Gateway-specific accepted properties and their types/defaults are exactly expressed in the source appendix. PHP has no input JSON Schema and no HTTP status codes at driver level; do not invent a legacy contract. Node adds validation at its HTTP boundary.

## Domain rules

- No fee calculation or fee addition exists. Never invent fees.
- PHP floats are used; Stripe rounds amount*100, PayPal/Nagad/QR format two decimals, EPS/Binance/NOWPayments cast to float; other amounts pass through. BDT-only outputs: Nagad/QR/Sonali/EPS. Stripe/PayPal default USD, Binance USDT, NOWPayments usd, others BDT. Zero-decimal currency handling does not exist in source.
- UUID v4 for base helper; some other drivers use PHP uniqid prefixes. Node will use UUIDs and record this intentional difference.
- Guzzle timeout is 30 seconds. No retry, token cache, idempotency key or durable state machine. Never automatically retry payment creation, capture, or refund.
- No transaction transitions are persisted. Initiation success means checkout created, NOT paid. Failed verify may mean pending. PHP emits PaymentSuccess on any successful formatted result with ID, including initiation/refund, and PaymentFailed on failed results with ID; event errors swallowed. Node library emits compatible events but must not equate these events with fulfillment.
- Database credentials override environment config; database default overrides PAY_BRIDGE_DRIVER. The original fallback permits plaintext credentials; Node must not store plaintext credentials.

## Target architecture and deliberate differences

Use Node 24+, TypeScript strict, ESM, node:test; node:http for small explicit router; injectable HTTP transport and request context; native crypto for established signature operations; no custom cryptographic algorithms. Keep PHP unchanged. Source under node/ (core.ts, config.ts, gateways/, registry.ts, server.ts), tests under test/, build to dist/. Files use descriptive camelCase functions, exported typed contracts, no console logging of credentials, and per-gateway adapters. Preserve original branding in attribution, use aidly-pay for new package/service.

Local server binds 127.0.0.1:3100. New GET /health returns {status:"ok",service:"aidly-pay",gateways:16}. GET /api/gateways returns registry metadata. POST /api/payments/{gateway}/{pay|verify|refund} accepts JSON; refund requires transaction_id. 200 driver result; 400 malformed input; 401 missing/invalid service bearer token; 404 unknown route/gateway; 413 body too large; 415 unsupported media; 409 duplicate idempotency key with changed input; 503 outbound disabled/unconfigured. Never accept credentials or arbitrary upstream URLs from payment callers. ENV-selected provider mode only; default local mode refuses provider network calls. Mock integration is injected only in tests.

New public callbacks GET/POST /payment/{gateway}/{success|callback|return}, POST /payment/{gateway}/{webhook|ipn}; aliases binance->binance_pay,banglaqr->bangla_qr. Callback data can be JSON, URL form or query. Raw webhook bytes and lowercased headers must be retained. Failed/cancelled browser return is not authoritative settlement. New service does not fulfill orders.

Security differences must be explicit: unsigned status-only public webhooks must use server-to-server verification or return failure; Binance/BanglaQR signature-bearing paths require configured secret and signature; Stripe public webhook uses standard signature validation; PayPal uses configured webhook ID and provider verification endpoint. EPS status/amount must come from server inquiry, not callback fallback. Bangla QR verify requires acquirer endpoint in the service. Use configured APP_URL instead of untrusted Host/proxy headers. TLS verification cannot be disabled. Sanitize transport errors. Source parity assertions apply to supported safe branches; these differences prevent literal 100% insecure-behavior parity.

HTTP idempotency is a service addition: require keys for pay/refund, coalesce concurrent identical requests, reject reuse with different input. Local memory scope is not crash-safe or multi-worker safe; report that limitation and never call this production-ready. Persistent settlement ledger and live provider certification are outside the source's existing functionality, but required before production use.

Admin migration must preserve route semantics, field definitions, active/default selection and encrypted settings storage; if not completed, report it as a parity gap rather than silently treating a JSON gateway list as the old admin UI.

## Environment and secrets

Preserve every legacy environment name, including EPS case-sensitive aliases. The exact mapping and defaults are appended from config/payment.php. Additional variables: HOST=127.0.0.1,PORT=3100,APP_URL=http://127.0.0.1:3100,NODE_ENV=development,AIDLY_MODE=local, AIDLY_API_TOKEN (required for payment mutations), PAYPAL_WEBHOOK_ID. Secrets only through environment/project vault, never hardcoded or logged. .env.example has empty secrets; .env remains ignored. No credentials supplied for this migration. No deployment/server targets configured; project MCP binding is not established, so no unrelated project MCP state may be used.

## Verification gates

- [ ] All 16 gateway adapters expose pay/verify/refund/webhook with source behavior accounted for.
- [ ] Exact outbound URL/method/headers/body/query fixtures for initiation, status and supported refunds.
- [ ] Independent response fixtures for successful, failed, pending, malformed, missing and alternate fields.
- [ ] Valid and invalid signature fixtures, missing header/secret rejection, raw-body preservation.
- [ ] Rounding, UTF-8 QR byte lengths/CRC, casing, alias normalization, identifier semantics.
- [ ] Timeout/error mapping, no retries, no secret leakage.
- [ ] HTTP health, auth, input limits, routes, callback formats, idempotency replay/conflict/concurrency.
- [ ] Legacy admin HTML/settings behavior and encrypted persistence verified.
- [ ] PHP differential suite executed against source baseline; if PHP unavailable explicitly unverified.
- [ ] npm install, build, tests pass; local server health and mocked gateway flows exercised.
- [ ] Provider sandbox tests separately reported for each gateway; mocked success never means live certification.

## Runtime references

Native RSA compatibility follows https://nodejs.org/api/crypto.html (PKCS1 private decryption depends on the OpenSSL build). Do not disable runtime protections to force compatibility; report unsupported runtime behavior. TypeScript strict configuration: https://www.typescriptlang.org/tsconfig/strict.html.

## Implementation verification record (2026-12-20)

The Node service is implemented and running locally with all 16 adapters. `npm test` passes 191 tests, including 94 PHP differential comparisons, with no skipped tests in this workspace. See [VERIFICATION.md](VERIFICATION.md) for the gateway-by-gateway evidence matrix and every deliberate difference. This is fixture parity, not a claim of exhaustive 100% parity or provider certification.

[openapi.json](openapi.json) defines the new service HTTP schemas. [gateway-contracts.json](gateway-contracts.json) inventories every source input, webhook and configuration key. The source appendix remains normative for original behavior; VERIFICATION.md records deviations. Admin key inputs left blank retain existing values, UTC date generation is used, and the Laravel sample checkout/host pages are replaced by the documented Node API. AIDLY_SETTINGS_KEY is an additional private environment variable for encrypted local settings.

## Admin audit fixes (2026-12-20)

User-approved UI corrections: required checkout setting presence is displayed separately from enabled status; this does not certify provider acceptance. Each gateway has one save form, including enable/sandbox/default controls. Saving redirects with `?saved={code}#{code}` and reopens the gateway with feedback. Failed browser saves show an alert and keep persisted settings unchanged; submitted secrets are not echoed. Sandbox/Live remains visible on mobile; placeholders meet 4.5:1 contrast against white.

Intentional change from the original admin behavior: no inactive gateway may be default. New settings start with no default; older inactive defaults are cleared when loaded. Disabling through either the form or legacy toggle endpoint clears default. In the save form, disabling takes precedence over the default checkbox. The explicit legacy default endpoint still enables a selected default. Legacy toggle/default JSON endpoints remain available, but duplicate quick-action forms have been removed from the UI.

## Exact source contract appendix

These audited source snapshots are part of this document, frozen before migration. They specify complete request fields, fallback precedence, headers, query strings, predicates, errors and config mapping. Unimplemented functionality remains explicitly unimplemented unless a separately documented addition is tested.

### src/Contracts/PaymentGatewayInterface.php

```php
<?php

namespace PayBridge\Payment\Contracts;

interface PaymentGatewayInterface
{
    /**
     * Initiate a payment transaction.
     *
     * @param array $data Standardized payload for payment.
     * @return array Standardized response containing success, message, transaction_id, etc.
     */
    public function pay(array $data): array;

    /**
     * Verify an existing payment transaction.
     *
     * @param array $data Can contain transaction_id, session_key, etc.
     * @return array Standardized response containing verification status.
     */
    public function verify(array $data): array;

    /**
     * Refund a processed payment transaction.
     *
     * @param string $transactionId The unique ID of the transaction to refund.
     * @return array Standardized response with refund status.
     */
    public function refund(string $transactionId): array;

    /**
     * Process incoming webhook / IPN requests from the gateway.
     *
     * @param array $payload Webhook payload data.
     * @return array Processed webhook data and verification status.
     */
    public function webhook(array $payload): array;
}

```

### src/Drivers/AbstractGatewayDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

use GuzzleHttp\Client;
use GuzzleHttp\Exception\GuzzleException;
use PayBridge\Payment\Contracts\PaymentGatewayInterface;
use PayBridge\Payment\Exceptions\PaymentException;
use PayBridge\Payment\Events\PaymentSuccess;
use PayBridge\Payment\Events\PaymentFailed;

abstract class AbstractGatewayDriver implements PaymentGatewayInterface
{
    protected array $config;
    protected Client $client;

    public function __construct(array $config)
    {
        $this->config = $config;
        $this->client = new Client([
            'timeout'  => 30.0,
            // Strictly enable SSL verification by default for financial security against MITM attacks.
            'verify'   => $this->config['ssl_verify'] ?? true,
        ]);
    }

    /**
     * Determine if we are running in sandbox environment.
     *
     * @return bool
     */
    protected function isSandbox(): bool
    {
        return isset($this->config['sandbox']) && $this->config['sandbox'] === true;
    }

    /**
     * Format standard response array.
     *
     * @param bool $success
     * @param string $message
     * @param string|null $transactionId
     * @param string|null $redirectUrl
     * @param array $rawResponse
     * @param float|null $amount
     * @param string|null $currency
     * @return array
     */
    protected function formatResponse(
        bool $success,
        string $message,
        ?string $transactionId = null,
        ?string $redirectUrl = null,
        array $rawResponse = [],
        ?float $amount = null,
        ?string $currency = null
    ): array {
        // Fire events centrally — ensures every driver always dispatches exactly once,
        // even custom drivers written by library users.
        // All direct fireSuccessEvent()/fireFailedEvent() calls in drivers have been removed
        // to prevent double-firing.
        if (function_exists('event')) {
            try {
                if ($success && $transactionId) {
                    event(new PaymentSuccess($transactionId, $rawResponse));
                } elseif (!$success && $transactionId) {
                    event(new PaymentFailed($transactionId, $message, $rawResponse));
                }
            } catch (\Throwable $e) {
                // Gracefully ignore event dispatch failure
            }
        }

        return [
            'success'        => $success,
            'message'        => $message,
            'transaction_id' => $transactionId,
            'redirect_url'   => $redirectUrl,
            'amount'         => $amount,
            'currency'       => $currency,
            'raw_response'   => $rawResponse,
        ];
    }

    /**
     * Sanitize error message to prevent leaking secrets into logs.
     */
    protected function sanitizeLog(string $message): string
    {
        return preg_replace('/(password|secret|key|token|auth)=([^& \s]+)/i', '$1=***REDACTED***', $message) ?? $message;
    }

    /**
     * Safe logger compatible with Laravel, Symfony, WordPress, and Raw PHP.
     */
     protected function log(string $level, string $message): void
     {
         if (class_exists(\Illuminate\Support\Facades\Log::class) && function_exists('app')) {
             try {
                 \Illuminate\Support\Facades\Log::log($level, $message);
                 return;
             } catch (\Throwable $e) {
                 // Fallback to error_log
             }
         }

         @error_log("[PayBridge " . strtoupper($level) . "] " . $message);
     }

     protected function logError(string $message): void
     {
         $this->log('error', $message);
     }

     protected function logWarning(string $message): void
     {
         $this->log('warning', $message);
     }

     protected function logCritical(string $message): void
     {
         $this->log('critical', $message);
     }

     /**
      * Fire PaymentSuccess event if event dispatcher is available.
      */
     protected function fireSuccessEvent(?string $transactionId, array $payload = []): void
     {
         if ($transactionId && function_exists('event')) {
             try {
                 event(new PaymentSuccess($transactionId, $payload));
             } catch (\Throwable $e) {
                 // Gracefully ignore if events are not supported in current environment
             }
         }
     }

     /**
      * Fire PaymentFailed event if event dispatcher is available.
      */
     protected function fireFailedEvent(?string $transactionId, array $payload = []): void
     {
         if ($transactionId && function_exists('event')) {
             try {
                 event(new PaymentFailed($transactionId, 'Payment failed', $payload));
             } catch (\Throwable $e) {
                 // Gracefully ignore if events are not supported in current environment
             }
         }
     }

     /**
      * Safely resolve client IP across Laravel, frameworks, and Raw PHP.
      */
     protected function getClientIp(): string
     {
         if (function_exists('request') && request()) {
             try {
                 $ip = request()->ip();
                 if (!empty($ip)) {
                     return $ip;
                 }
             } catch (\Throwable $e) {
                 // Fallback
             }
         }

         // Cloudflare real IP (trusted proxy header)
         if (!empty($_SERVER['HTTP_CF_CONNECTING_IP'])) {
             return $_SERVER['HTTP_CF_CONNECTING_IP'];
         }

         // X-Forwarded-For may contain multiple IPs (client, proxy1, proxy2...)
         // Only take the first one (leftmost = original client), and validate it.
         if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
             $ip = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'])[0]);
             if (filter_var($ip, FILTER_VALIDATE_IP)) {
                 return $ip;
             }
         }

         return $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
     }

     /**
      * Safely get HTTP header across Laravel and Raw PHP.
      */
     protected function getHeader(string $name): ?string
     {
         if (function_exists('request') && request()) {
             try {
                 $val = request()->header($name);
                 if ($val !== null) {
                     return $val;
                 }
             } catch (\Throwable $e) {
                 // Fallback
             }
         }

         $serverKey = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
         return $_SERVER[$serverKey] ?? null;
     }

     /**
      * Safely get raw request body across Laravel and Raw PHP.
      */
     protected function getRawBody(): string
     {
         if (function_exists('request') && request()) {
             try {
                 $body = request()->getContent();
                 if (!empty($body)) {
                     return $body;
                 }
             } catch (\Throwable $e) {
                 // Fallback
             }
         }

         return file_get_contents('php://input') ?: '';
     }

    /**
     * Send HTTP POST Request
     */
    protected function postRequest(string $url, array $params, array $headers = []): array
    {
        try {
            $response = $this->client->post($url, [
                'headers' => $headers,
                'form_params' => $params
            ]);

            return json_decode($response->getBody()->getContents(), true) ?? [];
        } catch (GuzzleException $e) {
            $this->logError("Gateway Request Error: " . $this->sanitizeLog($e->getMessage()));
            throw new PaymentException("Communication with payment gateway failed: " . $this->sanitizeLog($e->getMessage()));
        }
    }
    
    /**
     * Send HTTP POST JSON Request
     */
    protected function postJsonRequest(string $url, array $json, array $headers = []): array
    {
        try {
            $response = $this->client->post($url, [
                'headers' => array_merge(['Content-Type' => 'application/json'], $headers),
                'json' => $json
            ]);

            return json_decode($response->getBody()->getContents(), true) ?? [];
        } catch (GuzzleException $e) {
            $this->logError("Gateway JSON Request Error: " . $this->sanitizeLog($e->getMessage()));
            throw new PaymentException("Communication with payment gateway failed: " . $this->sanitizeLog($e->getMessage()));
        }
    }

    /**
     * Generate a cryptographically secure UUID v4 (RFC 4122 compliant)
     * without requiring any external dependencies.
     */
    public function generateUuid(): string
    {
        $data = random_bytes(16);
        $data[6] = chr(ord($data[6]) & 0x0f | 0x40); // Version 4
        $data[8] = chr(ord($data[8]) & 0x3f | 0x80); // Variant RFC 4122
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
    }

    /**
     * Safely resolve and format a URL across Laravel, Symfony, WordPress, and Raw PHP.
     *
     * @param string|null $url Relative path or absolute URL
     * @return string
     */
    public function resolveUrl(?string $url): string
    {
        if (empty($url)) {
            return '';
        }

        // If already an absolute URL (http:// or https://)
        if (preg_match('/^https?:\/\//i', $url)) {
            return $url;
        }

        // If running in Laravel with url() helper available
        if (function_exists('url')) {
            try {
                return url($url);
            } catch (\Throwable $e) {
                // Fallback to manual resolution
            }
        }

        // Fallback for Raw PHP and non-Laravel environments
        $isHttps = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https')
            || (isset($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443);
        $scheme = $isHttps ? 'https' : 'http';
        $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
        $leadingSlash = str_starts_with($url, '/') ? '' : '/';
        return "{$scheme}://{$host}{$leadingSlash}{$url}";
    }
}

```

### src/Drivers/AamarpayDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

class AamarpayDriver extends AbstractGatewayDriver
{
    protected function getBaseUrl(): string
    {
        return $this->isSandbox()
            ? 'https://sandbox.aamarpay.com'
            : 'https://secure.aamarpay.com';
    }

    public function pay(array $data): array
    {
        try {
            $orderId = $data['transaction_id'] ?? uniqid('aamar_');

            $payload = [
                'store_id' => $this->config['store_id'] ?? '',
                'signature_key' => $this->config['signature_key'] ?? '',
                'tran_id' => $orderId,
                'amount' => $data['amount'],
                'currency' => $data['currency'] ?? 'BDT',
                'desc' => $data['product_name'] ?? 'Payment for Order ' . $orderId,
                'cus_name' => $data['customer_name'] ?? 'Customer Name',
                'cus_email' => $data['customer_email'] ?? 'customer@example.com',
                'cus_add1' => $data['customer_address'] ?? 'Customer Address',
                'cus_add2' => 'N/A',
                'cus_city' => $data['customer_city'] ?? 'Dhaka',
                'cus_state' => $data['customer_state'] ?? 'Dhaka',
                'cus_postcode' => $data['customer_post_code'] ?? '1212',
                'cus_country' => $data['customer_country'] ?? 'Bangladesh',
                'cus_phone' => $data['customer_phone'] ?? '01711111111',
                'type' => 'json',
                'success_url' => $this->resolveUrl($this->config['success_url'] ?? '/payment/aamarpay/success'),
                'fail_url' => $this->resolveUrl($this->config['fail_url'] ?? '/payment/aamarpay/fail'),
                'cancel_url' => $this->resolveUrl($this->config['cancel_url'] ?? '/payment/aamarpay/cancel'),
            ];

            // Aamarpay uses JSON format for its modern API request
            $response = $this->client->post($this->getBaseUrl() . '/jsonpost.php', [
                'json' => $payload
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (!empty($responseData['payment_url']) && (!isset($responseData['result']) || $responseData['result'] === 'true' || $responseData['result'] === true)) {
                return $this->formatResponse(true, 'Payment initiated', $orderId, $responseData['payment_url'], $responseData);
            }

            return $this->formatResponse(false, 'Failed to get Aamarpay checkout URL', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('AamarPay Pay Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function verify(array $data): array
    {
        try {
            // Aamarpay typically posts 'pay_status' and 'mer_txnid' to the success URL
            $orderId = $data['mer_txnid'] ?? ($data['tran_id'] ?? null);

            if (!$orderId) {
                return $this->formatResponse(false, 'Missing transaction ID for verification');
            }

            $response = $this->client->post($this->getBaseUrl() . '/api/v1/trxcheck/request.php', [
                'form_params' => [
                    'request_id' => $orderId,
                    'store_id' => $this->config['store_id'] ?? '',
                    'signature_key' => $this->config['signature_key'] ?? '',
                    'type' => 'json'
                ]
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['pay_status']) && strtolower($responseData['pay_status']) === 'successful') {
                $amount = isset($responseData['amount']) ? (float)$responseData['amount'] : null;
                $currency = $responseData['currency'] ?? 'BDT';
                return $this->formatResponse(true, 'Payment verified successfully', $orderId, null, $responseData, $amount, $currency);
            }

            return $this->formatResponse(false, 'Payment verification failed', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('AamarPay Verify Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        // Aamarpay refund usually requires talking to your account manager or a separate locked API
        return $this->formatResponse(false, 'Aamarpay refund API requires special merchant confirmation', $transactionId);
    }

    public function webhook(array $payload): array
    {
        // Aamarpay IPN sends POST data similar to success URL
        if (isset($payload['pay_status']) && $payload['pay_status'] === 'Successful') {
            $orderId = $payload['mer_txnid'] ?? ($payload['tran_id'] ?? null);
            return $this->formatResponse(true, 'Webhook processed', $orderId, null, $payload);
        }

        return $this->formatResponse(false, 'Webhook ignored or failed', null, null, $payload);
    }
}

```

### src/Drivers/BanglaQrDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

use PayBridge\Payment\Exceptions\PaymentException;

class BanglaQrDriver extends AbstractGatewayDriver
{
    /**
     * Format a standard EMVCo Tag-Length-Value (TLV) element.
     */
    protected function formatTlv(string $tag, string $value): string
    {
        $length = strlen($value);
        return sprintf('%s%02d%s', $tag, $length, $value);
    }

    /**
     * Calculate EMVCo CRC-16 CCITT checksum (Polynomial: 0x1021, Initial: 0xFFFF).
     */
    public function calculateCrc16(string $data): string
    {
        $crc = 0xFFFF;
        $len = strlen($data);

        for ($i = 0; $i < $len; $i++) {
            $crc ^= (ord($data[$i]) << 8);
            for ($j = 0; $j < 8; $j++) {
                if ($crc & 0x8000) {
                    $crc = (($crc << 1) ^ 0x1021) & 0xFFFF;
                } else {
                    $crc = ($crc << 1) & 0xFFFF;
                }
            }
        }

        return strtoupper(sprintf('%04X', $crc));
    }

    /**
     * Generate Bangladesh Bank Interoperable Bangla QR EMVCo Payload.
     */
    public function generateEmvCoPayload(array $data): string
    {
        $acquirerBin  = $this->config['acquirer_bin'] ?? '000001';
        $merchantId   = $this->config['merchant_id'] ?? 'MERCHANT001';
        $terminalId   = $this->config['terminal_id'] ?? 'TID001';
        $merchantName = substr($this->config['merchant_name'] ?? 'PayBridge Merchant', 0, 25);
        $merchantCity = substr($this->config['merchant_city'] ?? 'Dhaka', 0, 15);
        $mcc          = $this->config['mcc'] ?? '5411'; // Default retail MCC

        $amount       = number_format((float)($data['amount'] ?? 0), 2, '.', '');
        $tranId       = $data['transaction_id'] ?? $this->generateUuid();

        // 00: Payload Format Indicator (01)
        $payload = $this->formatTlv('00', '01');

        // 01: Point of Initiation Method (12 = Dynamic QR with specific amount, 11 = Static)
        $payload .= $this->formatTlv('01', '12');

        // 26: Merchant Account Information (Bangladesh Bank Bangla QR Template)
        $subtag00 = $this->formatTlv('00', 'COM.BANGLADESH.BANGLAQR');
        $subtag01 = $this->formatTlv('01', $acquirerBin);
        $subtag02 = $this->formatTlv('02', $merchantId);
        $subtag03 = $this->formatTlv('03', $terminalId);
        $merchantAccountInfo = $subtag00 . $subtag01 . $subtag02 . $subtag03;
        $payload .= $this->formatTlv('26', $merchantAccountInfo);

        // 52: Merchant Category Code (MCC)
        $payload .= $this->formatTlv('52', $mcc);

        // 53: Transaction Currency (050 = BDT ISO 4217 numeric code)
        $payload .= $this->formatTlv('53', '050');

        // 54: Transaction Amount
        $payload .= $this->formatTlv('54', $amount);

        // 58: Country Code (BD = Bangladesh)
        $payload .= $this->formatTlv('58', 'BD');

        // 59: Merchant Name
        $payload .= $this->formatTlv('59', $merchantName);

        // 60: Merchant City
        $payload .= $this->formatTlv('60', $merchantCity);

        // 62: Additional Data Field Template (Bill number / Transaction ID)
        $add01 = $this->formatTlv('01', substr($tranId, 0, 25));
        $add07 = $this->formatTlv('07', substr($terminalId, 0, 10));
        $additionalData = $add01 . $add07;
        $payload .= $this->formatTlv('62', $additionalData);

        // 63: CRC16 Checksum placeholder
        $payloadWithCrcTag = $payload . '6304';
        $checksum = $this->calculateCrc16($payloadWithCrcTag);

        return $payloadWithCrcTag . $checksum;
    }

    /**
     * Initiate Bangla QR payment.
     */
    public function pay(array $data): array
    {
        try {
            $tranId = $data['transaction_id'] ?? $this->generateUuid();
            $data['transaction_id'] = $tranId;
            $amount = (float)($data['amount'] ?? 0);

            // If external Acquirer API URL is configured (e.g. City Bank / SSLCommerz / PortPay QR API)
            $apiUrl = $this->config['api_url'] ?? null;
            $rawResponse = [];
            $emvcoPayload = null;
            $qrImageUrl = null;
            $checkoutUrl = null;

            if (!empty($apiUrl)) {
                $postData = [
                    'merchant_id'    => $this->config['merchant_id'] ?? '',
                    'terminal_id'    => $this->config['terminal_id'] ?? '',
                    'transaction_id' => $tranId,
                    'amount'         => $amount,
                    'currency'       => 'BDT',
                    'merchant_name'  => $this->config['merchant_name'] ?? 'Merchant',
                    'callback_url'   => $this->resolveUrl($this->config['callback_url'] ?? '/payment/banglaqr/callback'),
                ];

                $response = $this->postJsonRequest($apiUrl, $postData);
                $rawResponse = $response;

                $emvcoPayload = $response['qr_string'] ?? ($response['qr_payload'] ?? null);
                $qrImageUrl   = $response['qr_image_url'] ?? ($response['qr_url'] ?? null);
                $checkoutUrl  = $response['redirect_url'] ?? ($response['checkout_url'] ?? null);
            }

            // If no acquirer API or payload not returned, generate standard Bangladesh Bank EMVCo string
            if (empty($emvcoPayload)) {
                $emvcoPayload = $this->generateEmvCoPayload($data);
            }

            // Generate clean QR code image URL if not returned from external API
            if (empty($qrImageUrl)) {
                $qrImageUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=10&data=' . urlencode($emvcoPayload);
            }

            $formatted = $this->formatResponse(
                true,
                'Bangla QR generated successfully',
                $tranId,
                $checkoutUrl ?? $qrImageUrl,
                array_merge($rawResponse, ['qr_string' => $emvcoPayload, 'qr_image' => $qrImageUrl]),
                $amount,
                'BDT'
            );

            // Append specific QR fields
            $formatted['qr_payload']   = $emvcoPayload;
            $formatted['qr_image_url'] = $qrImageUrl;

            return $formatted;

        } catch (\Throwable $e) {
            $this->logError('Bangla QR pay() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    /**
     * Verify payment status for a Bangla QR transaction.
     */
    public function verify(array $data): array
    {
        try {
            $transactionId = $data['transaction_id'] ?? ($data['tran_id'] ?? null);

            if (!$transactionId) {
                return $this->formatResponse(false, 'Transaction ID is required for Bangla QR verification.');
            }

            // If an acquirer verification API endpoint is provided
            $verifyUrl = $this->config['verify_url'] ?? null;
            if (!empty($verifyUrl)) {
                $response = $this->postJsonRequest($verifyUrl, [
                    'merchant_id'    => $this->config['merchant_id'] ?? '',
                    'transaction_id' => $transactionId,
                ]);

                $status = strtoupper($response['status'] ?? ($response['payment_status'] ?? ''));
                if (in_array($status, ['SUCCESS', 'PAID', 'COMPLETED'])) {
                    $amount = isset($response['amount']) ? (float)$response['amount'] : null;
                    return $this->formatResponse(true, 'Payment verified successfully via Bangla QR', $transactionId, null, $response, $amount, 'BDT');
                }

                return $this->formatResponse(false, 'Bangla QR payment not completed or pending', $transactionId, null, $response);
            }

            // If verifying via incoming callback payload (e.g. from bank IPN)
            if (isset($data['status']) && in_array(strtoupper($data['status']), ['SUCCESS', 'PAID', 'VALID'])) {
                $amount = isset($data['amount']) ? (float)$data['amount'] : null;
                return $this->formatResponse(true, 'Payment verified', $transactionId, null, $data, $amount, 'BDT');
            }

            return $this->formatResponse(false, 'Unable to verify Bangla QR transaction', $transactionId, null, $data);

        } catch (\Throwable $e) {
            $this->logError('Bangla QR verify() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    /**
     * Refund a processed Bangla QR payment.
     */
    public function refund(string $transactionId): array
    {
        return $this->formatResponse(
            false,
            'Bangla QR refunds must be processed through the acquirer bank merchant portal.',
            $transactionId
        );
    }

    /**
     * Handle incoming IPN / Webhook from Bangla QR Acquirer Bank.
     */
    public function webhook(array $payload): array
    {
        try {
            // Optional IPN Secret validation if configured
            $secret = $this->config['secret_key'] ?? null;
            if (!empty($secret)) {
                $receivedSig = $this->getHeader('X-BanglaQR-Signature') ?? $this->getHeader('x-banglaqr-signature');
                if ($receivedSig) {
                    $sorted = $payload;
                    ksort($sorted);
                    $calculatedSig = hash_hmac('sha256', json_encode($sorted, JSON_UNESCAPED_SLASHES), $secret);
                    if (!hash_equals($calculatedSig, $receivedSig)) {
                        return $this->formatResponse(false, 'Invalid Bangla QR webhook signature', null, null, $payload);
                    }
                }
            }

            $transactionId = $payload['transaction_id'] ?? ($payload['tran_id'] ?? ($payload['bill_number'] ?? null));
            $status = strtoupper($payload['status'] ?? ($payload['payment_status'] ?? ''));
            $amount = isset($payload['amount']) ? (float)$payload['amount'] : null;

            if (in_array($status, ['SUCCESS', 'PAID', 'COMPLETED', '0000'])) {
                return $this->formatResponse(true, 'Bangla QR Webhook: Payment confirmed', $transactionId, null, $payload, $amount, 'BDT');
            }

            return $this->formatResponse(false, "Bangla QR Webhook status: {$status}", $transactionId, null, $payload);

        } catch (\Throwable $e) {
            $this->logError('Bangla QR webhook() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }
}

```

### src/Drivers/BinancePayDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

use PayBridge\Payment\Exceptions\PaymentException;

class BinancePayDriver extends AbstractGatewayDriver
{
    private string $baseUrl = 'https://bpay.binanceapi.com';

    protected function getBaseUrl(): string
    {
        return $this->baseUrl;
    }

    /**
     * Generate required authentication headers for Binance Pay API.
     */
    protected function generateHeaders(string $jsonBody): array
    {
        $timestamp = round(microtime(true) * 1000);
        $nonce = bin2hex(random_bytes(16)); // 32-char hex nonce, no Laravel dependency
        $apiKey = $this->config['api_key'] ?? '';
        $secretKey = $this->config['secret_key'] ?? '';

        $payloadToSign = $timestamp . "\n" . $nonce . "\n" . $jsonBody . "\n";
        $signature = strtoupper(hash_hmac('sha512', $payloadToSign, $secretKey));

        return [
            'Content-Type'               => 'application/json',
            'BinancePay-Timestamp'      => (string)$timestamp,
            'BinancePay-Nonce'          => $nonce,
            'BinancePay-Certificate-SN' => $apiKey,
            'BinancePay-Signature'      => $signature,
        ];
    }

    /**
     * Initiate a payment order via Binance Pay.
     */
    public function pay(array $data): array
    {
        try {
            $orderId = $data['transaction_id'] ?? $this->generateUuid();

            $body = [
                'env' => [
                    'terminalType' => $data['terminal_type'] ?? 'WEB',
                ],
                'merchantTradeNo' => $orderId,
                'orderAmount'     => (float)$data['amount'],
                'currency'        => strtoupper($data['currency'] ?? 'USDT'),
                'goods'           => [
                    'goodsType'        => $data['goods_type'] ?? '02',
                    'goodsCategory'    => $data['goods_category'] ?? 'Z000',
                    'referenceGoodsId' => $data['product_id'] ?? $orderId,
                    'goodsName'        => $data['product_name'] ?? ('Payment ' . $orderId),
                    'goodsDetail'      => $data['product_detail'] ?? ($data['product_name'] ?? 'Payment for order ' . $orderId),
                ],
                'returnUrl' => $this->resolveUrl($data['return_url'] ?? ($this->config['return_url'] ?? '/payment/binance/return')),
                'cancelUrl' => $this->resolveUrl($data['cancel_url'] ?? ($this->config['cancel_url'] ?? '/payment/binance/cancel')),
            ];

            $jsonBody = json_encode($body, JSON_UNESCAPED_SLASHES);
            $headers = $this->generateHeaders($jsonBody);

            $response = $this->client->post($this->getBaseUrl() . '/binancepay/openapi/v2/order', [
                'headers' => $headers,
                'body'    => $jsonBody,
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true) ?? [];

            if (isset($responseData['status']) && $responseData['status'] === 'SUCCESS' && isset($responseData['data'])) {
                $checkoutUrl = $responseData['data']['universalUrl'] 
                    ?? $responseData['data']['checkoutUrl'] 
                    ?? $responseData['data']['deeplink'] 
                    ?? null;

                return $this->formatResponse(
                    true,
                    'Binance Pay order created successfully',
                    $orderId,
                    $checkoutUrl,
                    $responseData
                );
            }

            $errorMessage = $responseData['errorMessage'] ?? 'Failed to create Binance Pay order';
            return $this->formatResponse(false, $errorMessage, $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('Binance Pay pay() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    /**
     * Query order status from Binance Pay.
     */
    public function verify(array $data): array
    {
        try {
            $merchantTradeNo = $data['merchantTradeNo'] ?? ($data['transaction_id'] ?? null);

            if (!$merchantTradeNo) {
                return $this->formatResponse(false, 'Missing merchantTradeNo / transaction_id for Binance Pay query');
            }

            $body = [
                'merchantTradeNo' => $merchantTradeNo,
            ];

            $jsonBody = json_encode($body, JSON_UNESCAPED_SLASHES);
            $headers = $this->generateHeaders($jsonBody);

            $response = $this->client->post($this->getBaseUrl() . '/binancepay/openapi/v2/order/query', [
                'headers' => $headers,
                'body'    => $jsonBody,
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true) ?? [];

            if (isset($responseData['status']) && $responseData['status'] === 'SUCCESS') {
                $orderData = $responseData['data'] ?? [];
                $orderStatus = $orderData['status'] ?? null;
                $tradeNo = $orderData['tradeNo'] ?? null;

                if ($orderStatus === 'PAID') {
                    $amount = isset($orderData['orderAmount']) ? (float)$orderData['orderAmount'] : null;
                    $currency = $orderData['currency'] ?? 'USDT';
                    return $this->formatResponse(true, 'Payment verified successfully', $tradeNo, null, $responseData, $amount, $currency);
                }

                return $this->formatResponse(false, "Payment status is {$orderStatus}", $tradeNo, null, $responseData);
            }

            $errorMsg = $responseData['errorMessage'] ?? 'Failed to verify Binance Pay order';
            return $this->formatResponse(false, $errorMsg, $merchantTradeNo, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('Binance Pay verify() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    /**
     * Refund a Binance Pay transaction.
     */
    public function refund(string $transactionId): array
    {
        try {
            $refundRequestId = $this->generateUuid();

            $body = [
                'refundRequestId' => $refundRequestId,
                'prepardId'       => $transactionId,
                'refundReason'    => 'Customer refund request',
            ];

            $jsonBody = json_encode($body, JSON_UNESCAPED_SLASHES);
            $headers = $this->generateHeaders($jsonBody);

            $response = $this->client->post($this->getBaseUrl() . '/binancepay/openapi/v1/refund/order', [
                'headers' => $headers,
                'body'    => $jsonBody,
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true) ?? [];

            if (isset($responseData['status']) && $responseData['status'] === 'SUCCESS') {
                return $this->formatResponse(true, 'Binance Pay refund initiated', $transactionId, null, $responseData);
            }

            $errorMsg = $responseData['errorMessage'] ?? 'Failed to refund Binance Pay transaction';
            return $this->formatResponse(false, $errorMsg, $transactionId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('Binance Pay refund() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    /**
     * Process incoming webhook notification from Binance Pay.
     */
    public function webhook(array $payload): array
    {
        try {
            // Cryptographic Webhook Signature Verification
            $secretKey = $this->config['secret_key'] ?? null;
            if (empty($secretKey)) {
                $this->logCritical('Binance Pay Webhook Error: Secret key is not configured. Webhook rejected for security.');
                return $this->formatResponse(false, 'Binance Pay secret key not configured on server.', null, null, $payload);
            }

            $timestamp = $this->getHeader('binancepay-timestamp') ?? $this->getHeader('BinancePay-Timestamp');
            $nonce     = $this->getHeader('binancepay-nonce') ?? $this->getHeader('BinancePay-Nonce');
            $signature = $this->getHeader('binancepay-signature') ?? $this->getHeader('BinancePay-Signature');

            if ($timestamp && $nonce && $signature) {
                $rawBody = $this->getRawBody();
                $payloadToSign = $timestamp . "\n" . $nonce . "\n" . $rawBody . "\n";
                $expectedSig = strtoupper(hash_hmac('sha512', $payloadToSign, $secretKey));

                if (!hash_equals($expectedSig, $signature)) {
                    $this->logWarning('Binance Pay Webhook Error: Webhook signature mismatch.');
                    return $this->formatResponse(false, 'Binance Pay Webhook: Invalid signature', null, null, $payload);
                }
            }

            // Check status in Binance webhook notification
            $bizStatus = $payload['bizStatus'] ?? null;
            $data = is_string($payload['data'] ?? null) ? (json_decode($payload['data'], true) ?: []) : ($payload['data'] ?? []);
            $merchantTradeNo = $data['merchantTradeNo'] ?? null;
            $amount = isset($data['orderAmount']) ? (float)$data['orderAmount'] : null;
            $currency = $data['currency'] ?? 'USDT';

            if ($bizStatus === 'PAY_SUCCESS') {
                return $this->formatResponse(true, 'Binance Pay Webhook: Payment Successful', $merchantTradeNo, null, $payload, $amount, $currency);
            }

            return $this->formatResponse(false, 'Binance Pay Webhook: Unhandled or failed status', $merchantTradeNo, null, $payload);

        } catch (\Throwable $e) {
            $this->logError('Binance Pay webhook() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }
}

```

### src/Drivers/BkashPwgDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

use PayBridge\Payment\Exceptions\PaymentException;

class BkashPwgDriver extends AbstractGatewayDriver
{
    private string $sandboxUrl = 'https://pay.sandbox.bka.sh/v1.2.0-beta';
    private string $liveUrl = 'https://pay.bka.sh/v1.2.0-beta';

    private function getBaseUrl(): string
    {
        return $this->isSandbox() ? $this->sandboxUrl : $this->liveUrl;
    }

    /**
     * PWG requires generating a token.
     */
    private function getToken(): string
    {
        $url = $this->getBaseUrl() . '/tokenized/checkout/token/grant';
        
        $postData = [
            'app_key' => $this->config['app_key'] ?? '',
            'app_secret' => $this->config['app_secret'] ?? '',
        ];

        $headers = [
            'username' => $this->config['username'] ?? '',
            'password' => $this->config['password'] ?? '',
        ];

        $response = $this->postJsonRequest($url, $postData, $headers);

        if (isset($response['id_token'])) {
            return $response['id_token'];
        }

        throw new PaymentException("bKash PWG: Could not generate token. " . ($response['statusMessage'] ?? 'Unknown error'));
    }

    public function pay(array $data): array
    {
        try {
            $transactionId = $data['transaction_id'] ?? $this->generateUuid();
            $token = $this->getToken();
            $url = $this->getBaseUrl() . '/tokenized/checkout/create';

            $postData = [
                'mode' => '0011',
                'payerReference' => ' ',
                'callbackURL' => $this->resolveUrl($this->config['callback_url'] ?? '/payment/bkash_pwg/callback'),
                'amount' => $data['amount'],
                'currency' => $data['currency'] ?? 'BDT',
                'intent' => 'sale',
                'merchantInvoiceNumber' => $transactionId,
            ];

            $headers = [
                'Authorization' => $token,
                'X-APP-Key' => $this->config['app_key'] ?? '',
            ];

            $response = $this->postJsonRequest($url, $postData, $headers);

            if (isset($response['statusCode']) && $response['statusCode'] === '0000' && isset($response['bkashURL'])) {
                return $this->formatResponse(
                    true,
                    'Payment created successfully',
                    $transactionId,
                    $response['bkashURL'], // Redirect URL for PWG
                    $response,
                    (float)$data['amount'],
                    $data['currency'] ?? 'BDT'
                );
            }

            return $this->formatResponse(
                false,
                $response['statusMessage'] ?? 'Failed to create payment via bKash PWG',
                $transactionId,
                null,
                $response
            );
        } catch (\Throwable $e) {
            $this->logError('bKash PWG pay() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage(), $data['transaction_id'] ?? null);
        }
    }

    public function verify(array $data): array
    {
        try {
            $paymentId = $data['paymentID'] ?? ($data['payment_id'] ?? null);

            if (!$paymentId) {
                return $this->formatResponse(false, 'paymentID is required for verify.');
            }

            $token = $this->getToken();
            $url = $this->getBaseUrl() . '/tokenized/checkout/execute';

            $postData = [
                'paymentID' => $paymentId,
            ];

            $headers = [
                'Authorization' => $token,
                'X-APP-Key' => $this->config['app_key'] ?? '',
            ];

            $response = $this->postJsonRequest($url, $postData, $headers);

            if (isset($response['statusCode']) && $response['statusCode'] === '0000' && isset($response['trxID'])) {
                $amount = isset($response['amount']) ? (float)$response['amount'] : null;
                $currency = $response['currency'] ?? 'BDT';
                return $this->formatResponse(true, 'Payment execution successful', $response['trxID'], null, $response, $amount, $currency);
            }

            return $this->formatResponse(false, 'Verification failed: ' . ($response['statusMessage'] ?? 'Unknown error'), null, null, $response);
        } catch (\Throwable $e) {
            $this->logError('bKash PWG verify() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        return $this->formatResponse(false, 'bKash PWG refund pending logic', $transactionId);
    }

    public function webhook(array $payload): array
    {
        return $this->formatResponse(false, 'bKash webhook pending validation logic');
    }
}

```

### src/Drivers/BkashTokenizeDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

use PayBridge\Payment\Exceptions\PaymentException;

class BkashTokenizeDriver extends AbstractGatewayDriver
{
    private string $sandboxUrl = 'https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized';
    private string $liveUrl = 'https://tokenized.pay.bka.sh/v1.2.0-beta/tokenized';

    private function getBaseUrl(): string
    {
        return $this->isSandbox() ? $this->sandboxUrl : $this->liveUrl;
    }

    /**
     * Get bKash Grant Token
     */
    private function getGrantToken(): string
    {
        $url = $this->getBaseUrl() . '/checkout/token/grant';
        
        $postData = [
            'app_key' => $this->config['app_key'] ?? '',
            'app_secret' => $this->config['app_secret'] ?? '',
        ];

        $headers = [
            'username' => $this->config['username'] ?? '',
            'password' => $this->config['password'] ?? '',
        ];

        $response = $this->postJsonRequest($url, $postData, $headers);

        if (isset($response['id_token'])) {
            return $response['id_token'];
        }

        throw new PaymentException("bKash Tokenize: Could not generate grant token. " . ($response['statusMessage'] ?? 'Unknown error'));
    }

    public function pay(array $data): array
    {
        try {
            $transactionId = $data['transaction_id'] ?? $this->generateUuid();

            // 1. Get Grant Token
            $token = $this->getGrantToken();

            // 2. Create Payment
            $url = $this->getBaseUrl() . '/checkout/create';

            $postData = [
                'mode' => '0011',
                'payerReference' => ' ',
                'callbackURL' => $this->resolveUrl($this->config['callback_url'] ?? '/payment/bkash_tokenize/callback'),
                'amount' => $data['amount'],
                'currency' => $data['currency'] ?? 'BDT',
                'intent' => 'sale',
                'merchantInvoiceNumber' => $transactionId,
            ];

            $headers = [
                'Authorization' => $token,
                'X-APP-Key' => $this->config['app_key'] ?? '',
            ];

            $response = $this->postJsonRequest($url, $postData, $headers);

            if (isset($response['statusCode']) && $response['statusCode'] === '0000' && isset($response['bkashURL'])) {
                return $this->formatResponse(
                    true,
                    'Payment created successfully',
                    $transactionId,
                    $response['bkashURL'],
                    $response,
                    (float)$data['amount'],
                    $data['currency'] ?? 'BDT'
                );
            }

            return $this->formatResponse(
                false,
                $response['statusMessage'] ?? 'Failed to create bKash tokenized payment',
                $transactionId,
                null,
                $response
            );
        } catch (\Throwable $e) {
            $this->logError('bKash Tokenize pay() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage(), $data['transaction_id'] ?? null);
        }
    }

    public function verify(array $data): array
    {
        try {
            $paymentId = $data['paymentID'] ?? ($data['payment_id'] ?? null);
            $status = strtolower((string)($data['status'] ?? ''));

            if (!$paymentId || empty($status)) {
                return $this->formatResponse(false, 'paymentID and status are required for verify.');
            }

            if ($status !== 'success') {
                return $this->formatResponse(false, 'Status returned was not success: ' . ($data['status'] ?? ''), null, null, $data);
            }

            $token = $this->getGrantToken();
            $url = $this->getBaseUrl() . '/checkout/execute';

            $postData = [
                'paymentID' => $paymentId,
            ];

            $headers = [
                'Authorization' => $token,
                'X-APP-Key' => $this->config['app_key'] ?? '',
            ];

            $response = $this->postJsonRequest($url, $postData, $headers);

            if (isset($response['statusCode']) && $response['statusCode'] === '0000' && isset($response['trxID'])) {
                $amount = isset($response['amount']) ? (float)$response['amount'] : null;
                $currency = $response['currency'] ?? 'BDT';
                return $this->formatResponse(true, 'Payment execution successful', $response['trxID'], null, $response, $amount, $currency);
            }

            return $this->formatResponse(false, 'Verification failed: ' . ($response['statusMessage'] ?? 'Unknown error'), null, null, $response);
        } catch (\Throwable $e) {
            $this->logError('bKash Tokenize verify() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        return $this->formatResponse(false, 'bKash Tokenize refund requires further implementation logic', $transactionId);
    }

    public function webhook(array $payload): array
    {
        return $this->formatResponse(false, 'bKash webhook pending validation logic');
    }
}

```

### src/Drivers/EpsDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

use PayBridge\Payment\Exceptions\PaymentException;

class EpsDriver extends AbstractGatewayDriver
{
    private string $sandboxBaseUrl = 'https://sandboxpgapi.eps.com.bd';
    private string $liveBaseUrl = 'https://pgapi.eps.com.bd';

    /**
     * Resolve base URL for EPS API endpoints.
     */
    protected function getBaseUrl(): string
    {
        if (!empty($this->config['base_url'])) {
            return rtrim($this->config['base_url'], '/');
        }

        if (!empty($this->config['EPSBaseURL'])) {
            return rtrim($this->config['EPSBaseURL'], '/');
        }

        return $this->isSandbox() ? $this->sandboxBaseUrl : $this->liveBaseUrl;
    }

    /**
     * Get Merchant ID supporting both standard and official EPS key names.
     */
    protected function getMerchantId(): string
    {
        return (string)(
            $this->config['merchant_id'] 
            ?? $this->config['EPSMerchentID'] 
            ?? $this->config['merchent_id'] 
            ?? ''
        );
    }

    /**
     * Get Store ID supporting both standard and official EPS key names.
     */
    protected function getStoreId(): string
    {
        return (string)(
            $this->config['store_id'] 
            ?? $this->config['EPSStoreID'] 
            ?? ''
        );
    }

    /**
     * Get API Username supporting both standard and official EPS key names.
     */
    protected function getUsername(): string
    {
        return (string)(
            $this->config['username'] 
            ?? $this->config['EPSUserName'] 
            ?? ''
        );
    }

    /**
     * Get API Password supporting both standard and official EPS key names.
     */
    protected function getPassword(): string
    {
        return (string)(
            $this->config['password'] 
            ?? $this->config['EPSPassword'] 
            ?? ''
        );
    }

    /**
     * Get Hash Key supporting both standard and official EPS key names.
     */
    protected function getHashKey(): string
    {
        return (string)(
            $this->config['hash_key'] 
            ?? $this->config['EPSHashkey'] 
            ?? $this->config['hashkey'] 
            ?? ''
        );
    }

    /**
     * Get Device Type ID (default '1').
     */
    protected function getDeviceTypeId(): string
    {
        return (string)(
            $this->config['device_type_id'] 
            ?? $this->config['EPSDeviceTypeID'] 
            ?? '1'
        );
    }

    /**
     * Generate HMAC SHA-512 Base64-encoded signature required by EPS.
     */
    protected function generateHash(string $payload, string $hashKey): string
    {
        $data = hash_hmac('sha512', (string)$payload, (string)$hashKey, true);
        return base64_encode($data);
    }

    /**
     * Retrieve Bearer Auth Token from EPS.
     *
     * @throws PaymentException
     */
    protected function getToken(): string
    {
        $username = $this->getUsername();
        $password = $this->getPassword();
        $hashKey  = $this->getHashKey();

        if (empty($username) || empty($password) || empty($hashKey)) {
            throw new PaymentException("EPS Gateway error: Missing API credentials (username, password, or hash_key).");
        }

        $xHash = $this->generateHash($username, $hashKey);
        $url   = $this->getBaseUrl() . '/v1/Auth/GetToken';

        try {
            $response = $this->client->post($url, [
                'headers' => [
                    'x-hash'       => $xHash,
                    'Content-Type' => 'application/json',
                    'Accept'       => 'application/json',
                ],
                'json' => [
                    'userName' => $username,
                    'password' => $password,
                ],
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['token']) && !empty($responseData['token'])) {
                return $responseData['token'];
            }

            $errorMessage = $responseData['message'] 
                ?? $responseData['ErrorMessage'] 
                ?? $responseData['statusMessage'] 
                ?? 'Unable to retrieve EPS auth token';

            throw new PaymentException("EPS Auth Failed: " . $errorMessage);
        } catch (PaymentException $e) {
            throw $e;
        } catch (\Throwable $e) {
            $this->logError('EPS getToken Error: ' . $e->getMessage());
            throw new PaymentException("EPS Authentication Request Failed: " . $this->sanitizeLog($e->getMessage()));
        }
    }

    /**
     * Initiate payment session with EPS.
     */
    public function pay(array $data): array
    {
        try {
            $transactionId = $data['transaction_id'] ?? $this->generateUuid();
            $orderId = $data['order_id'] ?? $data['CustomerOrderId'] ?? ('ORD_' . time());
            $hashKey = $this->getHashKey();
            $merchantId = $this->getMerchantId();
            $storeId = $this->getStoreId();

            if (empty($merchantId) || empty($storeId)) {
                return $this->formatResponse(false, 'EPS Merchant ID or Store ID is not configured.', $transactionId);
            }

            // 1. Obtain Bearer Auth Token
            $token = $this->getToken();

            // 2. Generate x-hash using transactionId and Hash Key
            $xHash = $this->generateHash($transactionId, $hashKey);

            $successUrl = $this->resolveUrl($this->config['success_url'] ?? $this->config['callback_url'] ?? '/payment/eps/success');
            $failUrl    = $this->resolveUrl($this->config['fail_url'] ?? '/payment/eps/fail');
            $cancelUrl  = $this->resolveUrl($this->config['cancel_url'] ?? '/payment/eps/cancel');

            // Build product items array
            $productList = $data['product_list'] ?? $data['ProductList'] ?? [];
            if (empty($productList)) {
                $productList = [
                    [
                        'ProductName'     => $data['product_name'] ?? 'Order Item',
                        'NoOfItem'        => (string)($data['no_of_items'] ?? '1'),
                        'ProductProfile'  => (string)($data['product_profile'] ?? 'general'),
                        'ProductCategory' => (string)($data['product_category'] ?? 'General'),
                        'ProductPrice'    => (string)$data['amount'],
                    ]
                ];
            }

            $payload = [
                'merchantId'            => $merchantId,
                'storeId'               => $storeId,
                'merchantTransactionId' => $transactionId,
                'CustomerOrderId'       => $orderId,
                'transactionTypeId'     => 1,
                'financialEntityId'     => 0,
                'version'               => '1',
                'transactionDate'       => date('c'),
                'transitionStatusId'    => 0,
                'totalAmount'           => (float)$data['amount'],
                'ipAddress'             => $this->getClientIp(),
                'deviceTypeId'          => $this->getDeviceTypeId(),
                'successUrl'            => $successUrl,
                'failUrl'               => $failUrl,
                'cancelUrl'             => $cancelUrl,
                'customerName'          => $data['customer_name'] ?? 'Customer',
                'customerEmail'         => $data['customer_email'] ?? 'customer@example.com',
                'customerPhone'         => $data['customer_phone'] ?? '01700000000',
                'customerAddress'       => $data['customer_address'] ?? 'Dhaka, Bangladesh',
                'customerAddress2'      => $data['customer_address2'] ?? '',
                'customerCity'          => $data['customer_city'] ?? 'Dhaka',
                'customerState'         => $data['customer_state'] ?? 'Dhaka',
                'customerPostcode'      => $data['customer_postcode'] ?? '1000',
                'customerCountry'       => $data['customer_country'] ?? 'Bangladesh',
                'shipmentName'          => $data['shipment_name'] ?? ($data['customer_name'] ?? 'Customer'),
                'shipmentAddress'       => $data['shipment_address'] ?? ($data['customer_address'] ?? 'Dhaka, Bangladesh'),
                'shipmentAddress2'      => $data['shipment_address2'] ?? '',
                'shipmentCity'          => $data['shipment_city'] ?? 'Dhaka',
                'shipmentState'         => $data['shipment_state'] ?? 'Dhaka',
                'shipmentPostcode'      => $data['shipment_postcode'] ?? '1000',
                'shipmentCountry'       => $data['shipment_country'] ?? 'Bangladesh',
                'valueA'                => (string)($data['value_a'] ?? $data['user_id'] ?? ''),
                'valueB'                => (string)($data['value_b'] ?? ''),
                'valueC'                => (string)($data['value_c'] ?? ''),
                'valueD'                => (string)($data['value_d'] ?? ''),
                'shippingMethod'        => $data['shipping_method'] ?? 'Online Delivery',
                'noOfItem'              => (string)($data['no_of_items'] ?? count($productList)),
                'productName'           => $data['product_name'] ?? 'Payment',
                'productProfile'        => $data['product_profile'] ?? 'general',
                'productCategory'       => $data['product_category'] ?? 'General',
                'ProductList'           => $productList,
            ];

            if (isset($data['extra_payload']) && is_array($data['extra_payload'])) {
                $payload = array_merge($payload, $data['extra_payload']);
            }

            $url = $this->getBaseUrl() . '/v1/EPSEngine/InitializeEPS';

            $response = $this->client->post($url, [
                'headers' => [
                    'x-hash'        => $xHash,
                    'Authorization' => "Bearer {$token}",
                    'Content-Type'  => 'application/json',
                    'Accept'        => 'application/json',
                ],
                'json' => $payload,
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            $redirectUrl = $responseData['RedirectURL'] 
                ?? $responseData['redirectUrl'] 
                ?? $responseData['redirectURL'] 
                ?? $responseData['data']['RedirectURL'] 
                ?? null;

            if ($redirectUrl) {
                return $this->formatResponse(
                    true,
                    'EPS checkout URL generated successfully',
                    $transactionId,
                    $redirectUrl,
                    $responseData,
                    (float)$data['amount'],
                    $data['currency'] ?? 'BDT'
                );
            }

            $errorMessage = $responseData['ErrorMessage'] 
                ?? $responseData['errorMessage'] 
                ?? $responseData['message'] 
                ?? 'Failed to retrieve EPS payment URL';

            return $this->formatResponse(false, $errorMessage, $transactionId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('EPS pay() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage(), $data['transaction_id'] ?? null);
        }
    }

    /**
     * Verify payment status using EPS API and callback payload.
     */
    public function verify(array $data): array
    {
        try {
            $transactionId = $data['MerchantTransactionId'] 
                ?? $data['merchantTransactionId'] 
                ?? $data['merchant_transaction_id'] 
                ?? $data['EPSTransactionId_'] 
                ?? $data['EPSTransactionId'] 
                ?? $data['transaction_id'] 
                ?? $data['tran_id'] 
                ?? null;

            if (!$transactionId) {
                return $this->formatResponse(false, 'Missing transaction identifier (MerchantTransactionId or transaction_id) for EPS verification.');
            }

            // Perform server-to-server inquiry with EPS
            $token = $this->getToken();
            $xHash = $this->generateHash($transactionId, $this->getHashKey());

            $url = $this->getBaseUrl() . '/v1/EPSEngine/CheckMerchantTransactionStatus?merchantTransactionId=' . urlencode($transactionId);

            $response = $this->client->get($url, [
                'headers' => [
                    'x-hash'        => $xHash,
                    'Authorization' => "Bearer {$token}",
                    'Content-Type'  => 'application/json',
                    'Accept'        => 'application/json',
                ],
            ]);

            $apiData = json_decode($response->getBody()->getContents(), true);

            $rawStatus = $apiData['transactionStatus'] 
                ?? $apiData['status'] 
                ?? $apiData['data']['transactionStatus'] 
                ?? $apiData['data']['status'] 
                ?? $data['Status'] 
                ?? $data['status'] 
                ?? '';

            $status = strtoupper((string)$rawStatus);

            $amount = null;
            if (isset($apiData['totalAmount'])) {
                $amount = (float)$apiData['totalAmount'];
            } elseif (isset($apiData['data']['totalAmount'])) {
                $amount = (float)$apiData['data']['totalAmount'];
            } elseif (isset($data['amount'])) {
                $amount = (float)$data['amount'];
            }

            if (in_array($status, ['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'PAID'])) {
                return $this->formatResponse(
                    true,
                    'Payment verified successfully with EPS',
                    $transactionId,
                    null,
                    $apiData ?? $data,
                    $amount,
                    'BDT'
                );
            }

            $failMsg = !empty($status) ? "EPS payment status: {$status}" : 'EPS payment verification failed';

            return $this->formatResponse(false, $failMsg, $transactionId, null, $apiData ?? $data);

        } catch (\Throwable $e) {
            $this->logError('EPS verify() Error: ' . $e->getMessage());

            // Check if callback had a fallback status in query params
            $callbackStatus = strtoupper((string)($data['Status'] ?? $data['status'] ?? ''));
            $transactionId = $data['MerchantTransactionId'] ?? $data['merchantTransactionId'] ?? $data['transaction_id'] ?? null;

            if ($callbackStatus === 'SUCCESS' && $transactionId) {
                $this->logWarning("EPS verify() API call threw exception, but callback status indicated SUCCESS for TXN: {$transactionId}. Exception: " . $e->getMessage());
            }

            return $this->formatResponse(false, 'EPS Verification Error: ' . $e->getMessage(), $transactionId);
        }
    }

    /**
     * EPS does not have an automated refund API.
     */
    public function refund(string $transactionId): array
    {
        return $this->formatResponse(
            false,
            'EPS does not provide an automated online refund API. Please initiate refunds through the EPS merchant portal.',
            $transactionId
        );
    }

    /**
     * Handle EPS IPN / Webhook notification.
     */
    public function webhook(array $payload): array
    {
        $transactionId = $payload['MerchantTransactionId'] 
            ?? $payload['merchantTransactionId'] 
            ?? $payload['merchant_transaction_id'] 
            ?? $payload['EPSTransactionId_'] 
            ?? $payload['transaction_id'] 
            ?? null;

        if (!$transactionId) {
            return $this->formatResponse(false, 'Invalid webhook payload: Missing transaction identifier.');
        }

        return $this->verify($payload);
    }
}

```

### src/Drivers/NagadDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

class NagadDriver extends AbstractGatewayDriver
{
    protected function getBaseUrl(): string
    {
        return $this->isSandbox()
            ? 'https://sandbox.mynagad.com:10080/remote-payment-gateway-1.0/api/dfs'
            : 'https://api.mynagad.com/api/dfs';
    }

    /**
     * Get properly formatted private key string.
     */
    protected function getPrivateKey(): string
    {
        $key = trim($this->config['private_key'] ?? '');
        if (str_contains($key, '-----BEGIN')) {
            return $key;
        }
        return "-----BEGIN RSA PRIVATE KEY-----\n" . wordwrap($key, 64, "\n", true) . "\n-----END RSA PRIVATE KEY-----";
    }

    /**
     * Get properly formatted public key string.
     */
    protected function getPublicKey(): string
    {
        $key = trim($this->config['public_key'] ?? '');
        if (str_contains($key, '-----BEGIN')) {
            return $key;
        }
        return "-----BEGIN PUBLIC KEY-----\n" . wordwrap($key, 64, "\n", true) . "\n-----END PUBLIC KEY-----";
    }

    /**
     * Helper to generate RSA Signature
     */
    protected function generateSignature(string $data): string
    {
        $privateKey = $this->getPrivateKey();
        $signature = '';
        @openssl_sign($data, $signature, $privateKey, OPENSSL_ALGO_SHA256);
        return base64_encode($signature);
    }

    /**
     * Helper to verify RSA Signature
     */
    protected function verifySignature(string $data, string $signature): bool
    {
        $publicKey = $this->getPublicKey();
        $binarySignature = base64_decode($signature);
        return @openssl_verify($data, $binarySignature, $publicKey, OPENSSL_ALGO_SHA256) === 1;
    }

    /**
     * Helper to Encrypt Data with RSA Public Key
     */
    protected function encryptDataWithPublicKey(string $data): string
    {
        $publicKey = $this->getPublicKey();
        $encrypted = '';
        @openssl_public_encrypt($data, $encrypted, $publicKey);
        return base64_encode($encrypted);
    }

    /**
     * Helper to Decrypt Data with RSA Private Key
     */
    protected function decryptDataWithPrivateKey(string $data): string
    {
        $privateKey = $this->getPrivateKey();
        $decrypted = '';
        @openssl_private_decrypt(base64_decode($data), $decrypted, $privateKey);
        return $decrypted ?? '';
    }

    public function pay(array $data): array
    {
        try {
            $orderId = $data['transaction_id'] ?? uniqid('nagad_');
            $dateTime = date('YmdHis');

            // Phase 1: Initialize Payment
            $merchantId = $this->config['merchant_id'] ?? '';
            $initData = [
                'merchantId' => $merchantId,
                'datetime' => $dateTime,
                'orderId' => $orderId,
                'challenge' => bin2hex(random_bytes(20))
            ];

            $initDataStr = json_encode($initData);
            $signature = $this->generateSignature($initDataStr);
            $sensitiveData = $this->encryptDataWithPublicKey($initDataStr);

            $initPayload = [
                'dateTime' => $dateTime,
                'sensitiveData' => $sensitiveData,
                'signature' => $signature
            ];

            $initResponse = $this->client->post($this->getBaseUrl() . '/check-out/initialize/' . $merchantId . '/' . $orderId, [
                'headers' => [
                    'X-KM-IP-V4' => $this->getClientIp(),
                    'X-KM-Api-Version' => 'v-0.2.0',
                    'Content-Type' => 'application/json'
                ],
                'json' => $initPayload
            ]);

            $initResponseData = json_decode($initResponse->getBody()->getContents(), true);

            if (!isset($initResponseData['sensitiveData'])) {
                return $this->formatResponse(false, 'Nagad initialization failed', $orderId, null, $initResponseData);
            }

            // Phase 2: Complete Initialization
            $decryptedSensitiveData = json_decode($this->decryptDataWithPrivateKey($initResponseData['sensitiveData']), true);

            if (!isset($decryptedSensitiveData['paymentReferenceId'])) {
                return $this->formatResponse(false, 'Failed to extract Payment Reference ID', $orderId, null, $initResponseData);
            }

            $paymentRefId = $decryptedSensitiveData['paymentReferenceId'];
            $challenge = $decryptedSensitiveData['challenge'];

            $completeData = [
                'merchantId' => $merchantId,
                'orderId' => $orderId,
                'currencyCode' => '050', // BDT currency code locally mapped
                'amount' => number_format((float)$data['amount'], 2, '.', ''),
                'challenge' => $challenge
            ];

            $completeDataStr = json_encode($completeData);
            $completeSignature = $this->generateSignature($completeDataStr);
            $completeSensitiveData = $this->encryptDataWithPublicKey($completeDataStr);

            $completePayload = [
                'sensitiveData' => $completeSensitiveData,
                'signature' => $completeSignature,
                'merchantCallbackURL' => $this->resolveUrl($this->config['callback_url'] ?? '/payment/nagad/callback'),
                'additionalMerchantInfo' => [
                    'customerName' => $data['customer_name'] ?? 'Customer',
                    'customerPhone' => $data['customer_phone'] ?? '01700000000'
                ]
            ];

            $completeResponse = $this->client->post($this->getBaseUrl() . '/check-out/complete/' . $paymentRefId, [
                'headers' => [
                    'X-KM-IP-V4' => $this->getClientIp(),
                    'X-KM-Api-Version' => 'v-0.2.0',
                    'Content-Type' => 'application/json'
                ],
                'json' => $completePayload
            ]);

            $completeResponseData = json_decode($completeResponse->getBody()->getContents(), true);

            if (isset($completeResponseData['status']) && $completeResponseData['status'] === 'Success' && isset($completeResponseData['callBackUrl'])) {
                return $this->formatResponse(true, 'Payment initiated', $orderId, $completeResponseData['callBackUrl'], $completeResponseData, (float)$data['amount'], 'BDT');
            }

            return $this->formatResponse(false, 'Failed to get Nagad checkout URL', $orderId, null, $completeResponseData);

        } catch (\Throwable $e) {
            $this->logError('Nagad Pay Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function verify(array $data): array
    {
        try {
            // Nagad sends payment_ref_id or paymentReferenceId on success redirect
            $paymentRefId = $data['payment_ref_id'] ?? ($data['paymentReferenceId'] ?? ($data['transaction_id'] ?? null));

            if (!$paymentRefId) {
                return $this->formatResponse(false, 'Missing payment reference ID for verification');
            }

            $response = $this->client->get($this->getBaseUrl() . '/verify/payment/' . $paymentRefId, [
                'headers' => [
                    'X-KM-IP-V4' => $this->getClientIp(),
                    'X-KM-Api-Version' => 'v-0.2.0',
                    'Content-Type' => 'application/json'
                ]
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);
            $orderId = $responseData['orderId'] ?? null;

            if (isset($responseData['status']) && strtolower($responseData['status']) === 'success') {
                $amount = isset($responseData['amount']) ? (float)$responseData['amount'] : null;
                return $this->formatResponse(true, 'Payment verified successfully', $orderId, null, $responseData, $amount, 'BDT');
            }

            return $this->formatResponse(false, 'Payment verification failed', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('Nagad Verify Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        return $this->formatResponse(false, 'Nagad refund requires explicit merchant console action or a dedicated refund API structure normally handled manually.', $transactionId);
    }

    public function webhook(array $payload): array
    {
        // Nagad typically communicates status changes via callbacks/IPN if configured in merchant portal
        $orderId = $payload['orderId'] ?? null;
        if (isset($payload['status']) && $payload['status'] === 'Success') {
            return $this->formatResponse(true, 'Webhook processed successfully', $orderId, null, $payload);
        }

        return $this->formatResponse(false, 'Webhook event ignored or failed', $orderId, null, $payload);
    }
}

```

### src/Drivers/NowPaymentsDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

use PayBridge\Payment\Exceptions\PaymentException;

class NowPaymentsDriver extends AbstractGatewayDriver
{
    private string $sandboxUrl = 'https://api-sandbox.nowpayments.io/v1';
    private string $liveUrl    = 'https://api.nowpayments.io/v1';

    protected function getBaseUrl(): string
    {
        return $this->isSandbox() ? $this->sandboxUrl : $this->liveUrl;
    }

    protected function getHeaders(): array
    {
        return [
            'x-api-key'    => $this->config['api_key'] ?? '',
            'Content-Type' => 'application/json',
            'Accept'       => 'application/json',
        ];
    }

    /**
     * Initiate a cryptocurrency payment by creating a hosted NOWPayments Invoice.
     */
    public function pay(array $data): array
    {
        try {
            $orderId = $data['transaction_id'] ?? $this->generateUuid();

            $payload = [
                'price_amount'      => (float)$data['amount'],
                'price_currency'    => strtolower($data['currency'] ?? 'usd'),
                'order_id'          => $orderId,
                'order_description' => $data['product_name'] ?? ('Payment for order ' . $orderId),
                'ipn_callback_url'  => $this->resolveUrl($data['ipn_url'] ?? ($this->config['ipn_url'] ?? '/payment/nowpayments/ipn')),
                'success_url'       => $this->resolveUrl($data['success_url'] ?? ($this->config['success_url'] ?? '/payment/nowpayments/success')),
                'cancel_url'        => $this->resolveUrl($data['cancel_url'] ?? ($this->config['cancel_url'] ?? '/payment/nowpayments/cancel')),
            ];

            if (!empty($data['pay_currency'])) {
                $payload['pay_currency'] = strtolower($data['pay_currency']);
            }

            $response = $this->client->post($this->getBaseUrl() . '/invoice', [
                'headers' => $this->getHeaders(),
                'json'    => $payload,
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true) ?? [];

            if (isset($responseData['invoice_url'])) {
                return $this->formatResponse(
                    true,
                    'NOWPayments invoice created successfully',
                    $orderId,
                    $responseData['invoice_url'],
                    $responseData
                );
            }

            $message = $responseData['message'] ?? 'Failed to create NOWPayments invoice';
            return $this->formatResponse(false, $message, $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('NOWPayments pay() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    /**
     * Verify payment status using payment_id.
     */
    public function verify(array $data): array
    {
        try {
            $paymentId = $data['payment_id'] ?? null;

            if (!$paymentId) {
                return $this->formatResponse(false, 'Missing payment_id for NOWPayments verification');
            }

            $response = $this->client->get($this->getBaseUrl() . '/payment/' . $paymentId, [
                'headers' => $this->getHeaders(),
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true) ?? [];

            $status = $responseData['payment_status'] ?? null;
            $orderId = $responseData['order_id'] ?? null;

            if (in_array($status, ['finished', 'confirmed'])) {
                $amount = isset($responseData['price_amount']) ? (float)$responseData['price_amount'] : (isset($responseData['pay_amount']) ? (float)$responseData['pay_amount'] : null);
                $currency = $responseData['price_currency'] ?? ($responseData['pay_currency'] ?? 'usd');

                return $this->formatResponse(true, 'Payment verified successfully', $orderId, null, $responseData, $amount, $currency);
            }

            if (in_array($status, ['waiting', 'confirming', 'sending'])) {
                return $this->formatResponse(false, "Payment is in pending status: {$status}", $orderId, null, $responseData);
            }

            return $this->formatResponse(false, "Payment failed with status: {$status}", $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('NOWPayments verify() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    /**
     * Refund a processed payment.
     */
    public function refund(string $transactionId): array
    {
        // NOWPayments doesn't have an automated API refund endpoint for standard merchants.
        // Payouts API must be used for custodial wallets.
        return $this->formatResponse(
            false,
            'NOWPayments automated refunds require Custodial Sub-partner API. Please process refund manually through the NOWPayments merchant dashboard.',
            $transactionId
        );
    }

    /**
     * Handle incoming IPN / Webhook from NOWPayments.
     */
    public function webhook(array $payload): array
    {
        try {
            $ipnSecret = $this->config['ipn_secret'] ?? null;

            if (empty($ipnSecret)) {
                $this->logCritical('NOWPayments Webhook Error: IPN Secret is not configured. Webhook rejected for security.');
                return $this->formatResponse(false, 'NOWPayments IPN secret is not configured on server.', null, null, $payload);
            }

            // Verify signature
            $receivedSig = $this->getHeader('x-nowpayments-sig');
            if (empty($receivedSig)) {
                return $this->formatResponse(false, 'Missing NOWPayments IPN signature header (x-nowpayments-sig)', null, null, $payload);
            }

            $sortedPayload = $payload;
            ksort($sortedPayload);
            $sortedJson = json_encode($sortedPayload, JSON_UNESCAPED_SLASHES);
            $calculatedSig = hash_hmac('sha512', $sortedJson, $ipnSecret);

            if (!hash_equals($calculatedSig, $receivedSig)) {
                $this->logWarning('NOWPayments Webhook Error: Signature mismatch.');
                return $this->formatResponse(false, 'Invalid NOWPayments IPN signature', null, null, $payload);
            }

            $paymentStatus = $payload['payment_status'] ?? null;
            $orderId = $payload['order_id'] ?? ($payload['payment_id'] ?? null);
            $amount = isset($payload['price_amount']) ? (float)$payload['price_amount'] : (isset($payload['pay_amount']) ? (float)$payload['pay_amount'] : null);
            $currency = $payload['price_currency'] ?? ($payload['pay_currency'] ?? 'usd');

            if (in_array($paymentStatus, ['finished', 'confirmed'])) {
                return $this->formatResponse(true, 'NOWPayments Webhook: Payment confirmed', $orderId, null, $payload, $amount, $currency);
            }

            return $this->formatResponse(false, "NOWPayments Webhook status: {$paymentStatus}", $orderId, null, $payload);

        } catch (\Throwable $e) {
            $this->logError('NOWPayments webhook() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }
}

```

### src/Drivers/PayPalDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

class PayPalDriver extends AbstractGatewayDriver
{
    protected function getBaseUrl(): string
    {
        return $this->isSandbox()
            ? 'https://api-m.sandbox.paypal.com'
            : 'https://api-m.paypal.com';
    }

    /**
     * Generate OAuth2 Access Token
     */
    protected function getAccessToken(): string
    {
        $response = $this->client->post($this->getBaseUrl() . '/v1/oauth2/token', [
            'auth' => [$this->config['client_id'] ?? '', $this->config['secret'] ?? ''],
            'form_params' => [
                'grant_type' => 'client_credentials'
            ]
        ]);

        $data = json_decode($response->getBody()->getContents(), true);

        if (isset($data['access_token'])) {
            return $data['access_token'];
        }

        throw new \PayBridge\Payment\Exceptions\PaymentException('Failed to get PayPal access token.');
    }

    public function pay(array $data): array
    {
        try {
            $token = $this->getAccessToken();
            $orderId = $data['transaction_id'] ?? uniqid('pp_');
            $currency = strtoupper($data['currency'] ?? 'USD');
            $amount = (float)$data['amount'];

            $payload = [
                'intent' => 'CAPTURE',
                'purchase_units' => [
                    [
                        'reference_id' => $orderId,
                        'amount' => [
                            'currency_code' => $currency,
                            'value' => number_format($amount, 2, '.', '')
                        ],
                        'description' => $data['product_name'] ?? 'Order ' . $orderId
                    ]
                ],
                'application_context' => [
                    'return_url' => $this->resolveUrl($this->config['success_url'] ?? '/payment/paypal/success'),
                    'cancel_url' => $this->resolveUrl($this->config['cancel_url'] ?? '/payment/paypal/cancel'),
                    'user_action' => 'PAY_NOW'
                ]
            ];

            $response = $this->client->post($this->getBaseUrl() . '/v2/checkout/orders', [
                'headers' => [
                    'Authorization' => "Bearer {$token}",
                    'Content-Type' => 'application/json'
                ],
                'json' => $payload
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            // Find the approval URL
            $checkoutUrl = null;
            if (isset($responseData['links'])) {
                foreach ($responseData['links'] as $link) {
                    if ($link['rel'] === 'approve') {
                        $checkoutUrl = $link['href'];
                        break;
                    }
                }
            }

            if ($checkoutUrl) {
                return $this->formatResponse(true, 'Payment initiated', $responseData['id'], $checkoutUrl, $responseData, $amount, $currency);
            }

            return $this->formatResponse(false, 'Failed to get PayPal checkout URL', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('PayPal Pay Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function verify(array $data): array
    {
        try {
            // PayPal redirects with 'token' which is the order ID in their system
            $paypalOrderId = $data['token'] ?? null;

            if (!$paypalOrderId) {
                return $this->formatResponse(false, 'Missing PayPal token (order id) for verification');
            }

            $token = $this->getAccessToken();

            // Capture the payment
            $response = $this->client->post($this->getBaseUrl() . "/v2/checkout/orders/{$paypalOrderId}/capture", [
                'headers' => [
                    'Authorization' => "Bearer {$token}",
                    'Content-Type' => 'application/json'
                ]
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['status']) && $responseData['status'] === 'COMPLETED') {
                $customTransactionId = $responseData['purchase_units'][0]['reference_id'] ?? $paypalOrderId;
                $amount = null;
                $currency = null;
                if (isset($responseData['purchase_units'][0]['payments']['captures'][0]['amount'])) {
                    $amount = (float)$responseData['purchase_units'][0]['payments']['captures'][0]['amount']['value'];
                    $currency = $responseData['purchase_units'][0]['payments']['captures'][0]['amount']['currency_code'];
                }
                return $this->formatResponse(true, 'Payment verified successfully', $customTransactionId, null, $responseData, $amount, $currency);
            }

            return $this->formatResponse(false, 'Payment verification failed', $paypalOrderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('PayPal Verify Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        try {
            $token = $this->getAccessToken();
            
            // To refund, PayPal needs the Capture ID, not exactly the Order ID.
            // Ensure $transactionId passed here is the capture ID.
            $response = $this->client->post($this->getBaseUrl() . "/v2/payments/captures/{$transactionId}/refund", [
                'headers' => [
                    'Authorization' => "Bearer {$token}",
                    'Content-Type' => 'application/json'
                ]
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['status']) && $responseData['status'] === 'COMPLETED') {
                return $this->formatResponse(true, 'Refund successful', $transactionId, null, $responseData);
            }

            return $this->formatResponse(false, 'Refund failed', $transactionId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('PayPal Refund Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function webhook(array $payload): array
    {
        // Simple Webhook handling. In production, verify the signature using PayPal's webhook verification API
        if (isset($payload['event_type']) && $payload['event_type'] === 'PAYMENT.CAPTURE.COMPLETED') {
            $resource = $payload['resource'] ?? [];
            $orderId = $resource['id'] ?? 'unknown';
            
            return $this->formatResponse(true, 'Webhook processed successfully', $orderId, null, $payload);
        }

        return $this->formatResponse(false, 'Unhandled or non-success webhook event type', null, null, $payload);
    }
}

```

### src/Drivers/PortPayDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

class PortPayDriver extends AbstractGatewayDriver
{
    protected function getBaseUrl(): string
    {
        // Example base URLs based on generic PortPay/Payment Gateway standards
        return $this->isSandbox()
            ? 'https://sandbox.portpay.io/api/v1'
            : 'https://api.portpay.io/api/v1';
    }

    public function pay(array $data): array
    {
        try {
            $orderId = $data['transaction_id'] ?? uniqid('port_');

            // Standard REST Payload for a gateway like PortPay
            $payload = [
                'app_key' => $this->config['app_key'] ?? '',
                'secret_key' => $this->config['secret_key'] ?? '',
                'amount' => $data['amount'],
                'currency' => $data['currency'] ?? 'BDT',
                'order_id' => $orderId,
                'customer_name' => $data['customer_name'] ?? 'Customer',
                'customer_email' => $data['customer_email'] ?? 'customer@example.com',
                'customer_phone' => $data['customer_phone'] ?? '01700000000',
                'redirect_url' => $this->resolveUrl($this->config['callback_url'] ?? '/payment/portpay/callback'),
                'cancel_url' => $this->resolveUrl($this->config['cancel_url'] ?? '/payment/portpay/cancel'),
            ];

            $response = $this->client->post($this->getBaseUrl() . '/checkout/create', [
                'headers' => [
                    'Accept' => 'application/json',
                    'Content-Type' => 'application/json'
                ],
                'json' => $payload
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['success']) && $responseData['success'] === true && isset($responseData['payment_url'])) {
                return $this->formatResponse(true, 'Payment initiated', $orderId, $responseData['payment_url'], $responseData);
            }

            return $this->formatResponse(false, 'Failed to get PortPay checkout URL', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('PortPay Pay Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function verify(array $data): array
    {
        try {
            $orderId = $data['order_id'] ?? ($data['transaction_id'] ?? null);

            if (!$orderId) {
                return $this->formatResponse(false, 'Missing transaction ID for PortPay verification');
            }

            $response = $this->client->post($this->getBaseUrl() . '/checkout/verify', [
                'headers' => [
                    'Accept' => 'application/json',
                    'Content-Type' => 'application/json'
                ],
                'json' => [
                    'app_key' => $this->config['app_key'] ?? '',
                    'secret_key' => $this->config['secret_key'] ?? '',
                    'order_id' => $orderId
                ]
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['status']) && strtolower($responseData['status']) === 'paid') {
                return $this->formatResponse(true, 'Payment verified successfully', $orderId, null, $responseData);
            }

            return $this->formatResponse(false, 'Payment verification failed', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('PortPay Verify Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        return $this->formatResponse(false, 'PortPay refund logic pending specific API endpoint definitions.', $transactionId);
    }

    public function webhook(array $payload): array
    {
        $orderId = $payload['order_id'] ?? null;

        // PortPay usually posts JSON webhook
        if (isset($payload['status']) && strtolower($payload['status']) === 'paid') {
            return $this->formatResponse(true, 'Webhook processed successfully', $orderId, null, $payload);
        }

        return $this->formatResponse(false, 'Webhook ignored or failed', $orderId, null, $payload);
    }
}

```

### src/Drivers/RocketDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

class RocketDriver extends AbstractGatewayDriver
{
    protected function getBaseUrl(): string
    {
        return $this->isSandbox()
            ? 'https://ecomtest.dutchbanglabank.com/ecomws' // Test URL
            : 'https://ecom.dutchbanglabank.com/ecomws';    // Live URL
    }

    public function pay(array $data): array
    {
        try {
            $orderId = $data['transaction_id'] ?? uniqid('rkt_');

            // DBBL nexus gateway usually expects a SOAP or specific REST POST format. 
            // This is a modernized REST representation of the DBBL initiation process.
            $payload = [
                'merchantId' => $this->config['merchant_id'] ?? '',
                'amount' => $data['amount'],
                'currency' => $data['currency'] ?? 'BDT',
                'description' => $data['product_name'] ?? 'Order ' . $orderId,
                'clientIp' => $this->getClientIp(),
                'returnUrl' => $this->resolveUrl($this->config['callback_url'] ?? '/payment/rocket/callback') . '?order_id=' . $orderId,
            ];

            // Some DBBL APIs require form URL encoded
            $response = $this->client->post($this->getBaseUrl() . '/createTransaction', [
                'form_params' => $payload
            ]);

            $responseStr = $response->getBody()->getContents();
            
            // DBBL often returns a plain string containing the Transaction ID (e.g., TRANSACTION_ID: 12345)
            // Or JSON depending on the exact version of the gateway they assigned
            $responseData = json_decode($responseStr, true);

            $checkoutUrl = null;
            $dbblTranId = null;

            if (is_array($responseData) && isset($responseData['transactionId'])) {
                $dbblTranId = $responseData['transactionId'];
                $checkoutUrl = $this->getBaseUrl() . '/paymentpage?trans_id=' . $dbblTranId;
            } elseif (strpos($responseStr, 'TRANSACTION_ID:') !== false) {
                // Handle older plain text response format
                $parts = explode(':', $responseStr);
                $dbblTranId = trim($parts[1] ?? '');
                if ($dbblTranId) {
                    $checkoutUrl = str_replace('ecomws', 'ecomm2', $this->getBaseUrl()) . '/ClientHandler?trans_id=' . urlencode($dbblTranId);
                }
            }

            if ($checkoutUrl) {
                return $this->formatResponse(true, 'Payment initiated', $orderId, $checkoutUrl, ['dbbl_tran_id' => $dbblTranId], (float)$data['amount'], $data['currency'] ?? 'BDT');
            }

            return $this->formatResponse(false, 'Failed to get Rocket checkout URL', $orderId, null, ['raw' => $responseStr]);

        } catch (\Throwable $e) {
            $this->logError('Rocket Pay Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function verify(array $data): array
    {
        try {
            $orderId = $data['order_id'] ?? null;
            // The DBBL gateway redirects back with trans_id
            $dbblTranId = $data['trans_id'] ?? null;

            if (!$dbblTranId) {
                return $this->formatResponse(false, 'Missing DBBL transaction ID for verification');
            }

            $response = $this->client->post($this->getBaseUrl() . '/verifyTransaction', [
                'form_params' => [
                    'merchantId' => $this->config['merchant_id'] ?? '',
                    'transactionId' => $dbblTranId,
                    'clientIp' => $this->getClientIp()
                ]
            ]);

            $responseStr = $response->getBody()->getContents();
            $responseData = json_decode($responseStr, true);

            // Sometimes DBBL returns string result like "RESULT: OK"
            $statusOk = false;
            
            if (is_array($responseData) && isset($responseData['status']) && $responseData['status'] === 'ACCEPTED') {
                $statusOk = true;
            } elseif (strpos($responseStr, 'RESULT: OK') !== false) {
                $statusOk = true;
            }

            if ($statusOk) {
                return $this->formatResponse(true, 'Payment verified successfully', $orderId, null, ['raw' => $responseStr]);
            }

            return $this->formatResponse(false, 'Payment verification failed', $orderId, null, ['raw' => $responseStr]);

        } catch (\Throwable $e) {
            $this->logError('Rocket Verify Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        return $this->formatResponse(false, 'Rocket/DBBL refund API generally restricted or requires manual processing.', $transactionId);
    }

    public function webhook(array $payload): array
    {
        // DBBL generally does not use async webhooks in the modern sense, they rely on the verify step
        // after user redirection. 
        $orderId = $payload['order_id'] ?? null;
        
        if (isset($payload['RESULT']) && $payload['RESULT'] === 'OK') {
            return $this->formatResponse(true, 'Webhook processed successfully', $orderId, null, $payload);
        }

        return $this->formatResponse(false, 'Webhook ignored or failed', $orderId, null, $payload);
    }
}

```

### src/Drivers/SSLCommerzDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

use PayBridge\Payment\Exceptions\PaymentException;

class SSLCommerzDriver extends AbstractGatewayDriver
{
    private string $sandboxUrl = 'https://sandbox.sslcommerz.com';
    private string $liveUrl = 'https://securepay.sslcommerz.com';

    private function getBaseUrl(): string
    {
        return $this->isSandbox() ? $this->sandboxUrl : $this->liveUrl;
    }

    public function pay(array $data): array
    {
        try {
            $tranId = $data['transaction_id'] ?? $this->generateUuid();

            $postData = [
                'store_id' => $this->config['store_id'] ?? '',
                'store_passwd' => $this->config['store_password'] ?? '',
                'total_amount' => $data['amount'],
                'currency' => $data['currency'] ?? 'BDT',
                'tran_id' => $tranId,
                'success_url' => $this->resolveUrl($this->config['success_url'] ?? '/payment/sslcommerz/success'),
                'fail_url' => $this->resolveUrl($this->config['fail_url'] ?? '/payment/sslcommerz/fail'),
                'cancel_url' => $this->resolveUrl($this->config['cancel_url'] ?? '/payment/sslcommerz/cancel'),
                'cus_name' => $data['customer_name'] ?? 'John Doe',
                'cus_email' => $data['customer_email'] ?? 'test@example.com',
                'cus_add1' => $data['customer_address'] ?? 'Dhaka',
                'cus_city' => $data['customer_city'] ?? 'Dhaka',
                'cus_state' => $data['customer_state'] ?? 'Dhaka',
                'cus_postcode' => $data['customer_postcode'] ?? '1000',
                'cus_country' => $data['customer_country'] ?? 'Bangladesh',
                'cus_phone' => $data['customer_phone'] ?? '01711111111',
                'shipping_method' => 'NO',
                'product_name' => $data['product_name'] ?? 'Payment',
                'product_category' => 'General',
                'product_profile' => 'general',
            ];

            // If specified, SSLCommerz will pre-filter/open specific payment channels (e.g., 'bkash', 'visacard', 'mobilebank')
            if (!empty($data['multi_card_name'])) {
                $postData['multi_card_name'] = $data['multi_card_name'];
            }

            $response = $this->postRequest($this->getBaseUrl() . '/gwprocess/v4/api.php', $postData);

            if (isset($response['status']) && $response['status'] === 'SUCCESS') {
                return $this->formatResponse(
                    true,
                    'Payment initiated successfully',
                    $tranId,
                    $response['GatewayPageURL'] ?? null,
                    $response
                );
            }

            return $this->formatResponse(
                false,
                $response['failedreason'] ?? 'Failed to initiate payment',
                $tranId,
                null,
                $response
            );
        } catch (\Throwable $e) {
            $this->logError('SSLCommerz pay() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage(), $data['transaction_id'] ?? null);
        }
    }

    public function verify(array $data): array
    {
        try {
            if (!isset($data['val_id'])) {
                return $this->formatResponse(false, 'val_id is required to verify SSLCommerz payment.', $data['tran_id'] ?? null);
            }

            $url = $this->getBaseUrl() . "/validator/api/validationserverAPI.php?" . http_build_query([
                'val_id' => $data['val_id'],
                'store_id' => $this->config['store_id'] ?? '',
                'store_passwd' => $this->config['store_password'] ?? '',
                'v' => 1,
                'format' => 'json'
            ]);

            $response = $this->postRequest($url, []);

            if (isset($response['status']) && ($response['status'] === 'VALID' || $response['status'] === 'VALIDATED')) {
                $verifiedAmount = isset($response['amount']) ? (float)$response['amount'] : null;
                $verifiedCurrency = $response['currency'] ?? 'BDT';

                return $this->formatResponse(
                    true,
                    'Payment verified successfully',
                    $response['tran_id'] ?? ($data['tran_id'] ?? null),
                    null,
                    $response,
                    $verifiedAmount,
                    $verifiedCurrency
                );
            }

            return $this->formatResponse(false, 'Verification failed', $data['tran_id'] ?? null, null, $response);
        } catch (\Throwable $e) {
            $this->logError('SSLCommerz verify() Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage(), $data['tran_id'] ?? null);
        }
    }

    public function refund(string $transactionId): array
    {
        // SSLCommerz typically handles refund request manually or via a different dedicated refund API.
        // A placeholder for the standard structure:
        return $this->formatResponse(false, 'Refund method not fully implemented in standard API sandbox', $transactionId);
    }

    public function webhook(array $payload): array
    {
        // Hash validation according to SSLCommerz IPN documentation
        if (isset($payload['verify_sign']) && isset($payload['verify_key'])) {
            $pre_define_key = explode(',', $payload['verify_key']);
            $new_data = [];
            foreach ($pre_define_key as $value) {
                if (isset($payload[$value])) {
                    $new_data[$value] = ($payload[$value]);
                }
            }
            $new_data['store_passwd'] = md5($this->config['store_password'] ?? '');
            ksort($new_data);
            $hash_string = "";
            foreach ($new_data as $key => $value) {
                $hash_string .= $key . '=' . $value . '&';
            }
            $hash_string = rtrim($hash_string, '&');

            // Prevent timing attacks & type-juggling by using constant-time comparison
            if (hash_equals(md5($hash_string), (string)$payload['verify_sign'])) {
                $amount = isset($payload['amount']) ? (float)$payload['amount'] : null;
                $currency = $payload['currency'] ?? 'BDT';

                return $this->formatResponse(true, 'Webhook verified', $payload['tran_id'], null, $payload, $amount, $currency);
            }
        }

        return $this->formatResponse(false, 'Webhook signature mismatch', $payload['tran_id'] ?? null, null, $payload);
    }
}

```

### src/Drivers/SonaliPayDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

class SonaliPayDriver extends AbstractGatewayDriver
{
    protected function getBaseUrl(): string
    {
        return $this->isSandbox()
            ? 'https://spg.sonalibank.com.bd:7070'
            : 'https://spg.sonalibank.com.bd:8080';
    }

    public function pay(array $data): array
    {
        try {
            $orderId = $data['transaction_id'] ?? uniqid('spg_');
            
            // Sonali Bank typically uses Form POST redirect with specific fields
            $payload = [
                'merchant_id' => $this->config['merchant_id'] ?? '',
                'transaction_id' => $orderId,
                'amount' => $data['amount'],
                'return_url' => $this->resolveUrl($this->config['callback_url'] ?? '/payment/sonalipay/callback'),
                // Additional fields as required by SPG docs...
            ];

            // In some older bank APIs like SPG, you don't always get a JSON URL back immediately.
            // Often, you have to POST the data directly to their endpoint from the frontend.
            // However, assuming they have a modern endpoint that returns a checkout link:

            $response = $this->client->post($this->getBaseUrl() . '/api/pay', [
                'form_params' => $payload
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            // Assuming a standard format return for SDKs
            if (isset($responseData['checkout_url'])) {
                return $this->formatResponse(true, 'Payment initiated', $orderId, $responseData['checkout_url'], $responseData, (float)$data['amount'], 'BDT');
            }

            // SonaliPay requires a direct form POST from the browser to their endpoint.
            // Return the endpoint + payload so the application can render a self-submitting HTML form.
            return $this->formatResponse(false, 'SonaliPay requires a direct browser form POST to the gateway. Use direct_post_endpoint and direct_post_payload from raw_response to render a self-submitting form.', $orderId, null, [
                'direct_post_required'  => true,
                'direct_post_endpoint'  => $this->getBaseUrl() . '/spg/pay.php',
                'direct_post_payload'   => $payload,
            ]);

        } catch (\Throwable $e) {
            $this->logError('SonaliPay Pay Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function verify(array $data): array
    {
        try {
            $orderId = $data['transaction_id'] ?? null;

            if (!$orderId) {
                return $this->formatResponse(false, 'Missing transaction ID for SPG verification');
            }

            // SPG often requires an XML payload for verification
            $xml = '<?xml version="1.0" encoding="utf-8"?>';
            $xml .= '<PaymentVerificationReq>';
            $xml .= '<MerchantId>' . htmlspecialchars($this->config['merchant_id'] ?? '') . '</MerchantId>';
            $xml .= '<TransactionId>' . htmlspecialchars($orderId) . '</TransactionId>';
            $xml .= '</PaymentVerificationReq>';

            $response = $this->client->post($this->getBaseUrl() . '/api/verify', [
                'headers' => [
                    'Content-Type' => 'text/xml'
                ],
                'body' => $xml
            ]);

            $responseStr = $response->getBody()->getContents();
            
            // Basic XML parsing
            $responseData = [];
            if (strpos($responseStr, '<Status>SUCCESS</Status>') !== false) {
                $responseData['status'] = 'SUCCESS';
                $amount = isset($data['amount']) ? (float)$data['amount'] : null;
                return $this->formatResponse(true, 'Payment verified successfully', $orderId, null, $responseData, $amount, 'BDT');
            }

            $responseData['status'] = 'FAILED';
            return $this->formatResponse(false, 'Payment verification failed', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('SonaliPay Verify Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        return $this->formatResponse(false, 'SonaliPay refund API generally requires manual reconciliation', $transactionId);
    }

    public function webhook(array $payload): array
    {
        // SonaliPay might send XML or POST data
        $orderId = $payload['transaction_id'] ?? null;

        if (isset($payload['status']) && strtoupper($payload['status']) === 'SUCCESS') {
            return $this->formatResponse(true, 'Webhook processed successfully', $orderId, null, $payload);
        }

        return $this->formatResponse(false, 'Webhook ignored or failed', $orderId, null, $payload);
    }
}

```

### src/Drivers/StripeDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

use PayBridge\Payment\Exceptions\PaymentException;

class StripeDriver extends AbstractGatewayDriver
{
    protected function getBaseUrl(): string
    {
        return 'https://api.stripe.com/v1';
    }

    protected function getHeaders(): array
    {
        return [
            'Authorization' => 'Bearer ' . ($this->config['secret_key'] ?? ''),
            'Accept'        => 'application/json',
            'Content-Type'  => 'application/x-www-form-urlencoded'
        ];
    }

    public function pay(array $data): array
    {
        try {
            $orderId = $data['transaction_id'] ?? uniqid('str_');
            
            $payload = [
                'payment_method_types' => ['card'],
                'line_items' => [
                    [
                        'price_data' => [
                            'currency' => strtolower($data['currency'] ?? 'usd'),
                            'product_data' => [
                                'name' => $data['product_name'] ?? 'Payment for Order ' . $orderId,
                            ],
                            // Stripe expects amount in cents
                            'unit_amount' => (int) round(((float)$data['amount']) * 100),
                        ],
                        'quantity' => 1,
                    ],
                ],
                'mode' => 'payment',
                'success_url' => $this->resolveUrl($this->config['success_url'] ?? '/payment/stripe/success') . '?session_id={CHECKOUT_SESSION_ID}&order_id=' . $orderId,
                'cancel_url' => $this->resolveUrl($this->config['cancel_url'] ?? '/payment/stripe/cancel') . '?order_id=' . $orderId,
                'client_reference_id' => $orderId,
            ];

            // Only supply customer_email if provided, as Stripe API rejects null customer_email
            if (!empty($data['customer_email'])) {
                $payload['customer_email'] = $data['customer_email'];
            }

            // Stripe Checkout Sessions API requires JSON body
            $response = $this->client->post($this->getBaseUrl() . '/checkout/sessions', [
                'headers' => array_merge($this->getHeaders(), ['Content-Type' => 'application/json']),
                'json'    => $payload
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['url'])) {
                return $this->formatResponse(true, 'Stripe checkout session created', $orderId, $responseData['url'], $responseData);
            }

            return $this->formatResponse(false, 'Failed to create Stripe checkout session', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('Stripe Pay Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function verify(array $data): array
    {
        try {
            if (!isset($data['session_id'])) {
                return $this->formatResponse(false, 'Missing Stripe session_id for verification');
            }

            $response = $this->client->get($this->getBaseUrl() . '/checkout/sessions/' . $data['session_id'], [
                'headers' => $this->getHeaders()
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            $orderId = $data['order_id'] ?? ($responseData['client_reference_id'] ?? null);

            if (isset($responseData['payment_status']) && $responseData['payment_status'] === 'paid') {
                $amount = isset($responseData['amount_total']) ? ((float)$responseData['amount_total'] / 100) : null;
                $currency = strtoupper($responseData['currency'] ?? 'USD');
                return $this->formatResponse(true, 'Payment verified successfully', $orderId, null, $responseData, $amount, $currency);
            }

            return $this->formatResponse(false, 'Payment pending or failed according to Stripe', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('Stripe Verify Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        try {
            $response = $this->client->post($this->getBaseUrl() . '/refunds', [
                'headers' => $this->getHeaders(),
                'form_params' => [
                    'payment_intent' => $transactionId 
                ]
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['status']) && $responseData['status'] === 'succeeded') {
                return $this->formatResponse(true, 'Refund successful', $transactionId, null, $responseData);
            }

            return $this->formatResponse(false, 'Refund failed', $transactionId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('Stripe Refund Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function webhook(array $payload): array
    {
        // For a true integration, you should verify the stripe-signature header using your webhook_secret
        // This is a simplified webhook handler.
        if (isset($payload['type']) && $payload['type'] === 'checkout.session.completed') {
            $session = $payload['data']['object'] ?? [];
            $orderId = $session['client_reference_id'] ?? null;
            
            if (($session['payment_status'] ?? '') === 'paid') {
                $amount = isset($session['amount_total']) ? ((float)$session['amount_total'] / 100) : null;
                $currency = strtoupper($session['currency'] ?? 'USD');
                return $this->formatResponse(true, 'Webhook processed successfully', $orderId, null, $payload, $amount, $currency);
            }
        }

        return $this->formatResponse(false, 'Unhandled webhook event type', null, null, $payload);
    }
}

```

### src/Drivers/SurjoPayDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

class SurjoPayDriver extends AbstractGatewayDriver
{
    protected function getBaseUrl(): string
    {
        return $this->isSandbox()
            ? 'https://sandbox.shurjopayment.com'
            : 'https://engine.shurjopayment.com';
    }

    /**
     * Authenticate with SurjoPay to get a token
     */
    protected function authenticate(): array
    {
        $response = $this->client->post($this->getBaseUrl() . '/api/get_token', [
            'json' => [
                'username' => $this->config['merchant_name'] ?? '',
                'password' => $this->config['merchant_password'] ?? '',
            ]
        ]);

        $data = json_decode($response->getBody()->getContents(), true);

        if (isset($data['token']) && isset($data['store_id'])) {
            return [
                'success' => true,
                'token' => $data['token'],
                'store_id' => $data['store_id'],
                'raw' => $data
            ];
        }

        throw new \PayBridge\Payment\Exceptions\PaymentException("SurjoPay Authentication Failed: " . json_encode($data));
    }

    public function pay(array $data): array
    {
        try {
            $auth = $this->authenticate();
            $prefix = $this->config['merchant_prefix'] ?? 'SP_';
            
            $payload = [
                'prefix' => $prefix,
                'token' => $auth['token'],
                'return_url' => $this->resolveUrl($this->config['success_url'] ?? '/payment/surjopay/success'),
                'cancel_url' => $this->resolveUrl($this->config['cancel_url'] ?? '/payment/surjopay/cancel'),
                'store_id' => $auth['store_id'],
                'amount' => $data['amount'],
                'order_id' => $data['transaction_id'] ?? uniqid($prefix),
                'currency' => $data['currency'] ?? 'BDT',
                'customer_name' => $data['customer_name'] ?? 'Customer Name',
                'customer_address' => $data['customer_address'] ?? 'Customer Address',
                'customer_phone' => $data['customer_phone'] ?? '01700000000',
                'customer_city' => $data['customer_city'] ?? 'Dhaka',
                'customer_post_code' => $data['customer_post_code'] ?? '1212',
                'client_ip' => $this->getClientIp(),
                // Optional fields Surjopay uses
                'value1' => $data['value1'] ?? null,
                'value2' => $data['value2'] ?? null,
                'value3' => $data['value3'] ?? null,
                'value4' => $data['value4'] ?? null,
            ];

            $response = $this->client->post($this->getBaseUrl() . '/api/secret-pay', [
                'headers' => [
                    'Authorization' => 'Bearer ' . $auth['token']
                ],
                'json' => $payload
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['checkout_url'])) {
                return $this->formatResponse(true, 'Payment initiated', $payload['order_id'], $responseData['checkout_url'], $responseData, (float)$data['amount'], $data['currency'] ?? 'BDT');
            }

            return $this->formatResponse(false, 'Failed to get checkout URL', $payload['order_id'], null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('SurjoPay Pay Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function verify(array $data): array
    {
        try {
            // SurjoPay typically sends an 'order_id' via GET/POST param to the return URL
            if (!isset($data['order_id'])) {
                return $this->formatResponse(false, 'Missing order_id for verification');
            }

            $auth = $this->authenticate();

            $response = $this->client->post($this->getBaseUrl() . '/api/verification', [
                'headers' => [
                    'Authorization' => 'Bearer ' . $auth['token']
                ],
                'json' => [
                    'order_id' => $data['order_id'],
                    'token' => $auth['token']
                ]
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            // Typically Surjopay returns an array, the first element represents the transaction
            $transaction = $responseData[0] ?? null;

            if ($transaction && isset($transaction['sp_code']) && $transaction['sp_code'] == '1000') {
                $amount = isset($transaction['amount']) ? (float)$transaction['amount'] : null;
                $currency = $transaction['currency'] ?? 'BDT';
                return $this->formatResponse(true, 'Payment verified successfully', $data['order_id'], null, $responseData, $amount, $currency);
            }

            return $this->formatResponse(false, 'Payment verification failed', $data['order_id'], null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('SurjoPay Verify Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        // Note: Check Surjopay's actual refund endpoint, as it often varies or requires manual intervention
        return $this->formatResponse(false, 'SurjoPay automatic refunds not explicitly supported via standard API docs at this moment', $transactionId);
    }

    public function webhook(array $payload): array
    {
        // Process SurjoPay IPN / Webhook request
        // Verify signature / data mapping based on actual webhook documentation.
        // For standard Surjopay IPN, you receive the same data as the success URL.
        return $this->verify($payload);
    }
}

```

### src/Drivers/UpayDriver.php

```php
<?php

namespace PayBridge\Payment\Drivers;

class UpayDriver extends AbstractGatewayDriver
{
    protected function getBaseUrl(): string
    {
        return $this->isSandbox()
            ? 'https://uat-pg.upaybd.com'
            : 'https://pg.upaybd.com';
    }

    /**
     * Authenticate to get UPAY token
     */
    protected function authenticate(): string
    {
        $response = $this->client->post($this->getBaseUrl() . '/payment/merchant-auth/', [
            'headers' => [
                'Accept' => 'application/json',
                'Content-Type' => 'application/json'
            ],
            'json' => [
                'merchant_id' => $this->config['merchant_id'] ?? '',
                'merchant_key' => $this->config['merchant_key'] ?? ''
            ]
        ]);

        $data = json_decode($response->getBody()->getContents(), true);

        if (isset($data['data']['token'])) {
            return $data['data']['token'];
        }

        throw new \PayBridge\Payment\Exceptions\PaymentException('UPAY Authentication Failed: ' . json_encode($data));
    }

    public function pay(array $data): array
    {
        try {
            $token = $this->authenticate();
            $orderId = $data['transaction_id'] ?? uniqid('upay_');

            $payload = [
                'date' => date('Y-m-d'),
                'txn_id' => $orderId,
                'invoice_id' => $orderId,
                'amount' => $data['amount'],
                'merchant_id' => $this->config['merchant_id'] ?? '',
                'merchant_name' => $this->config['merchant_name'] ?? 'PayBridge Merchant',
                'merchant_code' => $this->config['merchant_code'] ?? '1234',
                'merchant_country_code' => 'BD',
                'merchant_city' => 'Dhaka',
                'merchant_category_code' => '0000',
                'merchant_mobile' => '01700000000',
                'transaction_currency_code' => $data['currency'] ?? 'BDT',
                'redirect_url' => $this->resolveUrl($this->config['callback_url'] ?? '/payment/upay/callback'),
            ];

            $response = $this->client->post($this->getBaseUrl() . '/payment/merchant-payment-init/', [
                'headers' => [
                    'Authorization' => 'Bearer ' . $token,
                    'Accept' => 'application/json',
                    'Content-Type' => 'application/json'
                ],
                'json' => $payload
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['data']['gateway_url'])) {
                return $this->formatResponse(true, 'Payment initiated', $orderId, $responseData['data']['gateway_url'], $responseData, (float)$data['amount'], $data['currency'] ?? 'BDT');
            }

            return $this->formatResponse(false, 'Failed to get Upay checkout URL', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('Upay Pay Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function verify(array $data): array
    {
        try {
            $orderId = $data['txn_id'] ?? ($data['invoice_id'] ?? null);

            if (!$orderId) {
                return $this->formatResponse(false, 'Missing transaction ID for Upay verification');
            }

            $token = $this->authenticate();

            $response = $this->client->get($this->getBaseUrl() . '/payment/single-payment-status/' . $orderId, [
                'headers' => [
                    'Authorization' => 'Bearer ' . $token,
                    'Accept' => 'application/json',
                ]
            ]);

            $responseData = json_decode($response->getBody()->getContents(), true);

            if (isset($responseData['data']['status']) && strtolower($responseData['data']['status']) === 'successful') {
                $amount = isset($responseData['data']['amount']) ? (float)$responseData['data']['amount'] : null;
                $currency = $responseData['data']['currency'] ?? 'BDT';
                return $this->formatResponse(true, 'Payment verified successfully', $orderId, null, $responseData, $amount, $currency);
            }

            return $this->formatResponse(false, 'Payment verification failed', $orderId, null, $responseData);

        } catch (\Throwable $e) {
            $this->logError('Upay Verify Error: ' . $e->getMessage());
            return $this->formatResponse(false, $e->getMessage());
        }
    }

    public function refund(string $transactionId): array
    {
        // Upay refund requires a separate signed API or manual process
        return $this->formatResponse(false, 'Upay refund API requires explicit configuration and is often handled manually by merchants.', $transactionId);
    }

    public function webhook(array $payload): array
    {
        // Upay typically redirects or posts 'status' back
        $orderId = $payload['txn_id'] ?? ($payload['invoice_id'] ?? null);

        if (isset($payload['status']) && strtolower($payload['status']) === 'successful') {
            return $this->formatResponse(true, 'Webhook processed successfully', $orderId, null, $payload);
        }

        return $this->formatResponse(false, 'Webhook ignored or failed', $orderId, null, $payload);
    }
}

```

### config/payment.php

```php
<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Default Payment Gateway
    |--------------------------------------------------------------------------
    |
    | Supported: "sslcommerz", "stripe", "paypal", "bkash_tokenize", "bkash_pwg", "surjopay", "aamarpay",
    |            "nagad", "sonalipay", "rocket", "upay", "portpay", "eps", "binance_pay", "nowpayments", "bangla_qr"
    |
    */

    'default' => env('PAY_BRIDGE_DRIVER', 'sslcommerz'),

    /*
    |--------------------------------------------------------------------------
    | Payment Drivers Setup
    |--------------------------------------------------------------------------
    |
    | Gateways map to shared generic PAY_BRIDGE variables in .env so you
    | don't need dozens of specific variables for a single active gateway.
    |
    */

    'drivers' => [

        'sslcommerz' => [
            'store_id'     => env('SSLCZ_STORE_ID', ''),
            'store_password' => env('SSLCZ_STORE_PASSWORD', ''),
            'sandbox'      => env('SSLCZ_SANDBOX', true),
            'success_url'  => env('SSLCZ_SUCCESS_URL', '/payment/sslcommerz/success'),
            'fail_url'     => env('SSLCZ_FAIL_URL', '/payment/sslcommerz/fail'),
            'cancel_url'   => env('SSLCZ_CANCEL_URL', '/payment/sslcommerz/cancel'),
            'ipn_url'      => env('SSLCZ_IPN_URL', '/payment/sslcommerz/ipn'),
        ],

        'stripe' => [
            'public_key'   => env('STRIPE_PUBLIC_KEY', ''),
            'secret_key'   => env('STRIPE_SECRET_KEY', ''),
            'webhook_secret' => env('STRIPE_WEBHOOK_SECRET', ''),
            'success_url'  => env('STRIPE_SUCCESS_URL', '/payment/stripe/success'),
            'cancel_url'   => env('STRIPE_CANCEL_URL', '/payment/stripe/cancel'),
        ],

        'paypal' => [
            'client_id'    => env('PAYPAL_CLIENT_ID', ''),
            'secret'       => env('PAYPAL_SECRET', ''),
            'sandbox'      => env('PAYPAL_SANDBOX', true),
            'success_url'  => env('PAYPAL_SUCCESS_URL', '/payment/paypal/success'),
            'cancel_url'   => env('PAYPAL_CANCEL_URL', '/payment/paypal/cancel'),
        ],

        'bkash_tokenize' => [
            'app_key'      => env('BKASH_TOKENIZE_APP_KEY', ''),
            'app_secret'   => env('BKASH_TOKENIZE_APP_SECRET', ''),
            'username'     => env('BKASH_TOKENIZE_USERNAME', ''),
            'password'     => env('BKASH_TOKENIZE_PASSWORD', ''),
            'sandbox'      => env('BKASH_TOKENIZE_SANDBOX', true),
            'callback_url' => env('BKASH_TOKENIZE_CALLBACK_URL', '/payment/bkash_tokenize/callback'),
        ],

        'bkash_pwg' => [
            'app_key'      => env('BKASH_PWG_APP_KEY', ''),
            'app_secret'   => env('BKASH_PWG_APP_SECRET', ''),
            'username'     => env('BKASH_PWG_USERNAME', ''),
            'password'     => env('BKASH_PWG_PASSWORD', ''),
            'sandbox'      => env('BKASH_PWG_SANDBOX', true),
            'callback_url' => env('BKASH_PWG_CALLBACK_URL', '/payment/bkash_pwg/callback'),
        ],

        'surjopay' => [
            'merchant_name' => env('SURJOPAY_MERCHANT_NAME', ''),
            'merchant_password' => env('SURJOPAY_MERCHANT_PASSWORD', ''),
            'merchant_prefix' => env('SURJOPAY_MERCHANT_PREFIX', ''),
            'sandbox'      => env('SURJOPAY_SANDBOX', true),
            'success_url'  => env('SURJOPAY_SUCCESS_URL', '/payment/surjopay/success'),
            'cancel_url'   => env('SURJOPAY_CANCEL_URL', '/payment/surjopay/cancel'),
        ],

        'aamarpay' => [
            'store_id'     => env('AAMARPAY_STORE_ID', ''),
            'signature_key'=> env('AAMARPAY_SIGNATURE_KEY', ''),
            'sandbox'      => env('AAMARPAY_SANDBOX', true),
            'success_url'  => env('AAMARPAY_SUCCESS_URL', '/payment/aamarpay/success'),
            'fail_url'     => env('AAMARPAY_FAIL_URL', '/payment/aamarpay/fail'),
            'cancel_url'   => env('AAMARPAY_CANCEL_URL', '/payment/aamarpay/cancel'),
        ],

        'nagad' => [
            'merchant_id'  => env('NAGAD_MERCHANT_ID', ''),
            'merchant_number' => env('NAGAD_MERCHANT_NUMBER', ''),
            'public_key'   => env('NAGAD_PUBLIC_KEY', ''),
            'private_key'  => env('NAGAD_PRIVATE_KEY', ''),
            'sandbox'      => env('NAGAD_SANDBOX', true),
            'callback_url' => env('NAGAD_CALLBACK_URL', '/payment/nagad/callback'),
        ],

        'sonalipay' => [
            'merchant_id'  => env('SONALIPAY_MERCHANT_ID', ''),
            'sandbox'      => env('SONALIPAY_SANDBOX', true),
            'callback_url' => env('SONALIPAY_CALLBACK_URL', '/payment/sonalipay/callback'),
        ],

        'rocket' => [
            'merchant_id'  => env('ROCKET_MERCHANT_ID', ''),
            'sandbox'      => env('ROCKET_SANDBOX', true),
            'callback_url' => env('ROCKET_CALLBACK_URL', '/payment/rocket/callback'),
        ],

        'upay' => [
            'merchant_id'  => env('UPAY_MERCHANT_ID', ''),
            'merchant_key' => env('UPAY_MERCHANT_KEY', ''),
            'sandbox'      => env('UPAY_SANDBOX', true),
            'callback_url' => env('UPAY_CALLBACK_URL', '/payment/upay/callback'),
        ],

        'portpay' => [
            'app_key'      => env('PORTPAY_APP_KEY', ''),
            'secret_key'   => env('PORTPAY_SECRET_KEY', ''),
            'sandbox'      => env('PORTPAY_SANDBOX', true),
            'callback_url' => env('PORTPAY_CALLBACK_URL', '/payment/portpay/callback'),
        ],

        'eps' => [
            'merchant_id'    => env('EPS_MERCHANT_ID', env('EPSMerchentID', '')),
            'store_id'       => env('EPS_STORE_ID', env('EPSStoreID', '')),
            'username'       => env('EPS_USERNAME', env('EPSUserName', '')),
            'password'       => env('EPS_PASSWORD', env('EPSPassword', '')),
            'hash_key'       => env('EPS_HASH_KEY', env('EPSHashkey', '')),
            'device_type_id' => env('EPS_DEVICE_TYPE_ID', env('EPSDeviceTypeID', '1')),
            'sandbox'        => env('EPS_SANDBOX', true),
            'base_url'       => env('EPS_BASE_URL', env('EPSBaseURL', '')),
            'success_url'    => env('EPS_SUCCESS_URL', '/payment/eps/success'),
            'callback_url'   => env('EPS_CALLBACK_URL', '/payment/eps/callback'),
            'fail_url'       => env('EPS_FAIL_URL', '/payment/eps/fail'),
            'cancel_url'     => env('EPS_CANCEL_URL', '/payment/eps/cancel'),
        ],

        'binance_pay' => [
            'api_key'      => env('BINANCE_PAY_API_KEY', ''),
            'secret_key'   => env('BINANCE_PAY_SECRET_KEY', ''),
            'merchant_id'  => env('BINANCE_PAY_MERCHANT_ID', ''),
            'sandbox'      => env('BINANCE_PAY_SANDBOX', true),
            'return_url'   => env('BINANCE_PAY_RETURN_URL', '/payment/binance/return'),
            'cancel_url'   => env('BINANCE_PAY_CANCEL_URL', '/payment/binance/cancel'),
        ],

        'nowpayments' => [
            'api_key'      => env('NOWPAYMENTS_API_KEY', ''),
            'ipn_secret'   => env('NOWPAYMENTS_IPN_SECRET', ''),
            'sandbox'      => env('NOWPAYMENTS_SANDBOX', true),
            'success_url'  => env('NOWPAYMENTS_SUCCESS_URL', '/payment/nowpayments/success'),
            'cancel_url'   => env('NOWPAYMENTS_CANCEL_URL', '/payment/nowpayments/cancel'),
            'ipn_url'      => env('NOWPAYMENTS_IPN_URL', '/payment/nowpayments/ipn'),
        ],

        'bangla_qr' => [
            'acquirer_bin'  => env('BANGLA_QR_ACQUIRER_BIN', '000001'),
            'merchant_id'   => env('BANGLA_QR_MERCHANT_ID', ''),
            'terminal_id'   => env('BANGLA_QR_TERMINAL_ID', ''),
            'merchant_name' => env('BANGLA_QR_MERCHANT_NAME', 'PayBridge Merchant'),
            'merchant_city' => env('BANGLA_QR_MERCHANT_CITY', 'Dhaka'),
            'mcc'           => env('BANGLA_QR_MCC', '5411'),
            'sandbox'       => env('BANGLA_QR_SANDBOX', true),
            'api_url'       => env('BANGLA_QR_API_URL', ''),
            'verify_url'    => env('BANGLA_QR_VERIFY_URL', ''),
            'callback_url'  => env('BANGLA_QR_CALLBACK_URL', '/payment/banglaqr/callback'),
            'secret_key'    => env('BANGLA_QR_SECRET_KEY', ''),
        ],

    ],

    /*
    |--------------------------------------------------------------------------
    | Admin Control Panel Security & Routing
    |--------------------------------------------------------------------------
    |
    | Strictly protect the control panel from unauthorized public access.
    | By default, 'auth' middleware is enforced. You can customize this
    | to match your app's admin guard (e.g., ['web', 'auth:admin', 'role:superadmin']).
    |
    | Set 'enabled' to false to disable the web-based Admin Control Panel
    | entirely (useful for headless/API-only projects that manage credentials
    | exclusively via .env or config files).
    |
    */

    'admin' => [
        'enabled'    => env('PAY_BRIDGE_ADMIN_ENABLED', true),
        'prefix'     => env('PAY_BRIDGE_ADMIN_PREFIX', 'admin/payment-gateways'),
        'middleware' => ['web', 'auth'],
    ],

];

```

### routes/web.php

```php
<?php

use Illuminate\Support\Facades\Route;
use PayBridge\Payment\Http\Controllers\PaymentGatewaySettingController;

$adminPrefix     = config('payment.admin.prefix', 'admin/payment-gateways');
$adminMiddleware = config('payment.admin.middleware', ['web', 'auth']);

// Protected Admin Control Panel Routes (Requires Authentication)
Route::middleware($adminMiddleware)->prefix($adminPrefix)->name('paybridge.admin.')->group(function () {
    Route::get('/', [PaymentGatewaySettingController::class, 'index'])->name('index');
    Route::post('/{code}', [PaymentGatewaySettingController::class, 'update'])->name('update');
    Route::post('/{code}/toggle', [PaymentGatewaySettingController::class, 'toggle'])->name('toggle');
    Route::post('/{code}/default', [PaymentGatewaySettingController::class, 'setDefault'])->name('default');
});

// Public API endpoint for customer checkout (Returns active gateway names/badges)
Route::middleware(['web'])->get('/api/payment-gateways/active', [PaymentGatewaySettingController::class, 'activeGateways'])->name('paybridge.active');

```

### examples/web.php

```php
<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\PaymentController;

// Group for Payment related routes
Route::prefix('payment')->group(function() {
    
    // Initiate payment
    Route::get('/checkout', [PaymentController::class, 'checkout'])->name('payment.checkout');

    // Callbacks from generic Gateway
    // Exclude these routes from CSRF token verification in App\Http\Middleware\VerifyCsrfToken
    Route::post('/{gateway}/success', [PaymentController::class, 'success'])->name('payment.success');
    Route::post('/{gateway}/fail', [PaymentController::class, 'fail'])->name('payment.fail');
    Route::post('/{gateway}/cancel', [PaymentController::class, 'fail'])->name('payment.cancel');

    // Server-to-server IPN / Webhooks
    Route::post('/{gateway}/webhook', [PaymentController::class, 'webhook'])->name('payment.webhook');

});

```

### examples/PaymentController.php

```php
<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use PayBridge\Payment\Facades\PayBridge;
use PayBridge\Payment\Exceptions\PaymentException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class PaymentController extends Controller
{
    /**
     * Initiate a payment via default or specific gateway.
     */
    public function checkout(Request $request)
    {
        $gateway = $request->query('gateway', 'sslcommerz'); // Or use your application logic
        
        $paymentData = [
            'amount' => 100.50,
            'currency' => 'BDT',
            'transaction_id' => Str::uuid()->toString(),
            'customer_name' => 'John Doe',
            'customer_email' => 'john.doe@example.com',
            'customer_phone' => '01711111111',
            'customer_address' => 'Dhaka, Bangladesh',
            'product_name' => 'Premium Subscription',
        ];

        try {
            // Using the Facade to dynamically pick driver and pay
            $response = PayBridge::driver($gateway)->pay($paymentData);

            if ($response['success'] && !empty($response['redirect_url'])) {
                return redirect()->away($response['redirect_url']);
            }

            return back()->with('error', $response['message']);

        } catch (PaymentException $e) {
            Log::error("Payment Error: " . $e->getMessage());
            return back()->with('error', "Could not process payment at this time.");
        }
    }

    /**
     * Handle Success redirect from Gateway
     */
    public function success(Request $request)
    {
        try {
            $gateway = $request->route('gateway') ?? $request->query('gateway');
            $response = PayBridge::driver($gateway)->verify($request->all());

            if (!$response['success']) {
                return redirect('/home')->with('error', 'Payment verification failed: ' . $response['message']);
            }

            $transactionId = $response['transaction_id'];

            /*
            |----------------------------------------------------------------------
            | CRITICAL FINANCIAL SECURITY CHECKS:
            | 1. Retrieve the order from database using $transactionId
            | 2. Verify payment amount and currency to prevent price manipulation
            | 3. Prevent double-crediting (idempotency)
            |----------------------------------------------------------------------
            $order = Order::where('transaction_id', $transactionId)->lockForUpdate()->first();

            if (!$order) {
                return redirect('/home')->with('error', 'Order not found.');
            }

            // Already paid? Skip processing to avoid double crediting
            if ($order->status === 'completed') {
                return redirect('/dashboard')->with('success', 'Payment already processed.');
            }

            // Validate amount paid against order total
            if (isset($response['amount']) && (float)$response['amount'] < (float)$order->total_amount) {
                Log::alert("Fraud Alert: Paid amount {$response['amount']} is less than expected {$order->total_amount} for Order: {$transactionId}");
                return redirect('/home')->with('error', 'Fraud detected: Paid amount mismatch.');
            }

            // Mark order as paid
            $order->update(['status' => 'completed', 'gateway_response' => $response['raw_response']]);
            */

            return redirect('/dashboard')->with('success', 'Payment verified and order fulfilled successfully!');

        } catch (PaymentException $e) {
            return redirect('/home')->with('error', $e->getMessage());
        }
    }

    /**
     * Handle Failure redirect
     */
    public function fail(Request $request)
    {
        return redirect('/home')->with('error', 'Payment was cancelled or failed.');
    }

    /**
     * Webhook/IPN endpoint
     */
    public function webhook(Request $request, $gateway)
    {
        try {
            // Strictly passes payload and headers to driver for cryptographic signature verification
            $response = PayBridge::driver($gateway)->webhook($request->all());

            if (!$response['success']) {
                Log::warning("Security Warning: Invalid webhook received for {$gateway}");
                return response()->json(['message' => 'Invalid Webhook Signature or Status'], 400);
            }

            $transactionId = $response['transaction_id'];

            /*
            |----------------------------------------------------------------------
            | CRITICAL FINANCIAL IDEMPOTENCY CHECK IN WEBHOOK:
            | Ensure database transaction with lock prevents race conditions
            | between customer redirect and asynchronous webhook callback.
            |----------------------------------------------------------------------
            DB::transaction(function () use ($transactionId, $response) {
                $order = Order::where('transaction_id', $transactionId)->lockForUpdate()->first();
                if ($order && $order->status !== 'completed') {
                    // Check amount match
                    if (!isset($response['amount']) || (float)$response['amount'] >= (float)$order->total_amount) {
                        $order->update(['status' => 'completed']);
                    }
                }
            });
            */

            return response()->json(['message' => 'Processed successfully'], 200);

        } catch (PaymentException $e) {
            Log::error("Webhook error for {$gateway}: " . $e->getMessage());
            return response()->json(['error' => 'Server Error'], 500);
        }
    }
}

```

### src/Http/Controllers/PaymentGatewaySettingController.php

```php
<?php

namespace PayBridge\Payment\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use PayBridge\Payment\Models\PaymentGatewaySetting;
use Illuminate\Support\Facades\Schema;

class PaymentGatewaySettingController extends Controller
{
    /**
     * Display the Admin Payment Gateways Control Panel.
     */
    public function index()
    {
        // Automatically seed default gateway list if table is empty
        if (Schema::hasTable('payment_gateway_settings')) {
            PaymentGatewaySetting::seedDefaults();
            $gateways = PaymentGatewaySetting::orderBy('sort_order', 'asc')->get();
        } else {
            $gateways = collect();
        }

        $definitions = PaymentGatewaySetting::getFieldDefinitions();

        // Group by category
        $groupedGateways = $gateways->groupBy('category');

        return view('paybridge::admin.gateways', [
            'groupedGateways' => $groupedGateways,
            'gateways'        => $gateways,
            'definitions'     => $definitions,
        ]);
    }

    /**
     * Update settings and credentials for a specific gateway.
     */
    public function update(Request $request, string $code)
    {
        $gateway = PaymentGatewaySetting::where('code', $code)->firstOrFail();
        $definitions = PaymentGatewaySetting::getFieldDefinitions()[$code]['fields'] ?? [];

        $existing = $gateway->credentials;
        $credentials = is_array($existing) ? $existing : [];

        foreach ($definitions as $key => $field) {
            if ($request->has("credentials.{$key}")) {
                $val = $request->input("credentials.{$key}");
                // If password field is left empty on update, retain existing credential
                if ($field['type'] === 'password' && (is_null($val) || $val === '')) {
                    continue;
                }
                $credentials[$key] = $val;
            }
        }

        $gateway->is_active = $request->boolean('is_active');
        $gateway->is_sandbox = $request->boolean('is_sandbox');
        $gateway->credentials = $credentials;

        if ($request->has('is_default')) {
            if ($request->boolean('is_default')) {
                PaymentGatewaySetting::where('is_default', true)->update(['is_default' => false]);
                $gateway->is_default = true;
                $gateway->is_active = true;
            } else {
                $gateway->is_default = false;
            }
        }

        $gateway->save();

        return redirect()->back()->with('success', "Settings for {$gateway->name} updated successfully!");
    }

    /**
     * Quick toggle gateway active status via AJAX / POST.
     */
    public function toggle(Request $request, string $code)
    {
        $gateway = PaymentGatewaySetting::where('code', $code)->firstOrFail();
        $gateway->is_active = !$gateway->is_active;
        $gateway->save();

        if ($request->expectsJson()) {
            return response()->json([
                'success'   => true,
                'is_active' => $gateway->is_active,
                'message'   => "{$gateway->name} is now " . ($gateway->is_active ? 'Active' : 'Inactive')
            ]);
        }

        return redirect()->back()->with('success', "{$gateway->name} status toggled.");
    }

    /**
     * Set a gateway as the default system gateway (or unset if already default).
     */
    public function setDefault(Request $request, string $code)
    {
        $gateway = PaymentGatewaySetting::where('code', $code)->firstOrFail();

        if ($gateway->is_default) {
            $gateway->update(['is_default' => false]);
            $msg = "{$gateway->name} is no longer the default gateway.";
        } else {
            $this->makeDefault($code);
            $msg = "{$gateway->name} set as default gateway.";
        }

        if ($request->expectsJson()) {
            return response()->json([
                'success' => true,
                'message' => $msg
            ]);
        }

        return redirect()->back()->with('success', $msg);
    }

    /**
     * Internal helper to make a gateway default.
     */
    protected function makeDefault(string $code): void
    {
        PaymentGatewaySetting::where('is_default', true)->update(['is_default' => false]);
        PaymentGatewaySetting::where('code', $code)->update(['is_default' => true, 'is_active' => true]);
    }

    /**
     * JSON API to retrieve active gateways for customer checkout pages.
     */
    public function activeGateways()
    {
        $active = PaymentGatewaySetting::active()->get(['code', 'name', 'category', 'is_default', 'is_sandbox']);

        return response()->json([
            'success'  => true,
            'gateways' => $active
        ]);
    }
}

```

### src/Models/PaymentGatewaySetting.php

```php
<?php

namespace PayBridge\Payment\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Crypt;
use Exception;

class PaymentGatewaySetting extends Model
{
    protected $table = 'payment_gateway_settings';

    protected $fillable = [
        'code',
        'name',
        'category',
        'is_active',
        'is_sandbox',
        'is_default',
        'credentials',
        'sort_order',
    ];

    protected $casts = [
        'is_active'   => 'boolean',
        'is_sandbox'  => 'boolean',
        'is_default'  => 'boolean',
        'sort_order'  => 'integer',
    ];

    /**
     * Get decrypted credentials as an array.
     */
    public function getCredentialsAttribute($value): array
    {
        if (empty($value)) {
            return [];
        }

        // Try decrypting first
        try {
            $decrypted = Crypt::decryptString($value);
            return json_decode($decrypted, true) ?? [];
        } catch (Exception $e) {
            // Fallback to plain JSON (in case encryption key changed or saved raw)
            return json_decode($value, true) ?? [];
        }
    }

    /**
     * Set credentials securely with encryption.
     */
    public function setCredentialsAttribute($value): void
    {
        $json = is_array($value) ? json_encode($value) : (string)$value;

        try {
            $this->attributes['credentials'] = Crypt::encryptString($json);
        } catch (Exception $e) {
            $this->attributes['credentials'] = $json;
        }
    }

    /**
     * Scope a query to only include active gateways.
     */
    public function scopeActive($query)
    {
        return $query->where('is_active', true)->orderBy('sort_order', 'asc');
    }

    /**
     * Set this gateway as the primary default gateway (unsetting any other default).
     */
    public function setAsDefault(): void
    {
        static::where('is_default', true)->update(['is_default' => false]);
        $this->update(['is_default' => true, 'is_active' => true]);
    }

    /**
     * Remove this gateway from being default.
     */
    public function removeDefault(): void
    {
        $this->update(['is_default' => false]);
    }

    /**
     * Field definitions for all gateways so the Admin UI renders exact inputs.
     */
    public static function getFieldDefinitions(): array
    {
        return [
            'bkash_tokenize' => [
                'name' => 'bKash (Tokenized)',
                'category' => 'MFS',
                'description' => 'Direct bKash wallet payment with tokenization',
                'fields' => [
                    'app_key'      => ['label' => 'App Key', 'type' => 'text', 'placeholder' => 'e.g. 5c98a3b2b00... or your bKash App Key'],
                    'app_secret'   => ['label' => 'App Secret', 'type' => 'password', 'placeholder' => 'Enter bKash App Secret'],
                    'username'     => ['label' => 'Username', 'type' => 'text', 'placeholder' => 'e.g. sandboxTokenizedUser02 or merchant_user'],
                    'password'     => ['label' => 'Password', 'type' => 'password', 'placeholder' => 'Enter bKash Merchant Password'],
                    'callback_url' => ['label' => 'Callback URL', 'type' => 'text', 'default' => '/payment/bkash_tokenize/callback', 'placeholder' => '/payment/bkash_tokenize/callback'],
                ]
            ],
            'bkash_pwg' => [
                'name' => 'bKash (PWG / Checkout URL)',
                'category' => 'MFS',
                'description' => 'bKash Payment Web Gateway URL checkout',
                'fields' => [
                    'app_key'      => ['label' => 'App Key', 'type' => 'text', 'placeholder' => 'e.g. 5c98a3b2b00... or your bKash App Key'],
                    'app_secret'   => ['label' => 'App Secret', 'type' => 'password', 'placeholder' => 'Enter bKash App Secret'],
                    'username'     => ['label' => 'Username', 'type' => 'text', 'placeholder' => 'e.g. sandboxUser01 or merchant_user'],
                    'password'     => ['label' => 'Password', 'type' => 'password', 'placeholder' => 'Enter bKash Merchant Password'],
                    'callback_url' => ['label' => 'Callback URL', 'type' => 'text', 'default' => '/payment/bkash_pwg/callback', 'placeholder' => '/payment/bkash_pwg/callback'],
                ]
            ],
            'nagad' => [
                'name' => 'Nagad',
                'category' => 'MFS',
                'description' => 'Nagad digital payment with RSA signature',
                'fields' => [
                    'merchant_id'     => ['label' => 'Merchant ID', 'type' => 'text', 'placeholder' => 'e.g. 683002007104225'],
                    'merchant_number' => ['label' => 'Merchant Account Number', 'type' => 'text', 'placeholder' => 'e.g. 017xxxxxxxx'],
                    'public_key'      => ['label' => 'Nagad Public Key (Base64)', 'type' => 'textarea', 'placeholder' => "-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...\n-----END PUBLIC KEY-----"],
                    'private_key'     => ['label' => 'Your Private Key (Base64)', 'type' => 'textarea', 'placeholder' => "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA0wZ8h2...\n-----END RSA PRIVATE KEY-----"],
                    'callback_url'    => ['label' => 'Callback URL', 'type' => 'text', 'default' => '/payment/nagad/callback', 'placeholder' => '/payment/nagad/callback'],
                ]
            ],
            'rocket' => [
                'name' => 'Rocket',
                'category' => 'MFS',
                'description' => 'Dutch-Bangla Bank Rocket Payment Gateway',
                'fields' => [
                    'merchant_id'  => ['label' => 'Merchant ID', 'type' => 'text', 'placeholder' => 'e.g. 1000000001'],
                    'callback_url' => ['label' => 'Callback URL', 'type' => 'text', 'default' => '/payment/rocket/callback', 'placeholder' => '/payment/rocket/callback'],
                ]
            ],
            'upay' => [
                'name' => 'Upay',
                'category' => 'MFS',
                'description' => 'UCB Upay digital payment',
                'fields' => [
                    'merchant_id'  => ['label' => 'Merchant ID', 'type' => 'text', 'placeholder' => 'e.g. 88019xxxxxxxx'],
                    'merchant_key' => ['label' => 'Merchant Key / Secret', 'type' => 'password', 'placeholder' => 'Enter Upay Merchant Secret Key'],
                    'callback_url' => ['label' => 'Callback URL', 'type' => 'text', 'default' => '/payment/upay/callback', 'placeholder' => '/payment/upay/callback'],
                ]
            ],
            'sslcommerz' => [
                'name' => 'SSLCommerz',
                'category' => 'Aggregators',
                'description' => 'Leading Bangladesh gateway supporting Cards, MFS & Internet Banking',
                'fields' => [
                    'store_id'       => ['label' => 'Store ID', 'type' => 'text', 'placeholder' => 'e.g. testbox or your Live Store ID'],
                    'store_password' => ['label' => 'Store Password', 'type' => 'password', 'placeholder' => 'Enter SSLCommerz Store Password'],
                    'success_url'    => ['label' => 'Success URL', 'type' => 'text', 'default' => '/payment/sslcommerz/success', 'placeholder' => '/payment/sslcommerz/success'],
                    'fail_url'       => ['label' => 'Fail URL', 'type' => 'text', 'default' => '/payment/sslcommerz/fail', 'placeholder' => '/payment/sslcommerz/fail'],
                    'cancel_url'     => ['label' => 'Cancel URL', 'type' => 'text', 'default' => '/payment/sslcommerz/cancel', 'placeholder' => '/payment/sslcommerz/cancel'],
                ]
            ],
            'aamarpay' => [
                'name' => 'AamarPay',
                'category' => 'Aggregators',
                'description' => 'Seamless card and mobile wallet checkout',
                'fields' => [
                    'store_id'      => ['label' => 'Store ID', 'type' => 'text', 'placeholder' => 'e.g. aamarpaytest or your Store ID'],
                    'signature_key' => ['label' => 'Signature Key', 'type' => 'password', 'placeholder' => 'e.g. 28c78bb1f45112f5e4e7fde07e58b08bec73f781'],
                    'success_url'   => ['label' => 'Success URL', 'type' => 'text', 'default' => '/payment/aamarpay/success', 'placeholder' => '/payment/aamarpay/success'],
                    'fail_url'      => ['label' => 'Fail URL', 'type' => 'text', 'default' => '/payment/aamarpay/fail', 'placeholder' => '/payment/aamarpay/fail'],
                    'cancel_url'    => ['label' => 'Cancel URL', 'type' => 'text', 'default' => '/payment/aamarpay/cancel', 'placeholder' => '/payment/aamarpay/cancel'],
                ]
            ],
            'surjopay' => [
                'name' => 'SurjoPay',
                'category' => 'Aggregators',
                'description' => 'Local card and digital wallet aggregator',
                'fields' => [
                    'merchant_name'     => ['label' => 'Merchant Name', 'type' => 'text', 'placeholder' => 'e.g. sp_merchant_test'],
                    'merchant_password' => ['label' => 'Merchant Password', 'type' => 'password', 'placeholder' => 'Enter SurjoPay Password'],
                    'merchant_prefix'   => ['label' => 'Merchant Prefix', 'type' => 'text', 'placeholder' => 'e.g. TXN or ISP'],
                    'success_url'       => ['label' => 'Success URL', 'type' => 'text', 'default' => '/payment/surjopay/success', 'placeholder' => '/payment/surjopay/success'],
                    'cancel_url'        => ['label' => 'Cancel URL', 'type' => 'text', 'default' => '/payment/surjopay/cancel', 'placeholder' => '/payment/surjopay/cancel'],
                ]
            ],
            'sonalipay' => [
                'name' => 'Sonali Pay',
                'category' => 'Banks',
                'description' => 'Sonali Bank Payment Gateway',
                'fields' => [
                    'merchant_id'  => ['label' => 'Merchant ID', 'type' => 'text', 'placeholder' => 'e.g. 100001'],
                    'callback_url' => ['label' => 'Callback URL', 'type' => 'text', 'default' => '/payment/sonalipay/callback', 'placeholder' => '/payment/sonalipay/callback'],
                ]
            ],
            'portpay' => [
                'name' => 'PortPay',
                'category' => 'Aggregators',
                'description' => 'PortWallet payment solution',
                'fields' => [
                    'app_key'      => ['label' => 'App Key', 'type' => 'text', 'placeholder' => 'e.g. port_app_key_...'],
                    'secret_key'   => ['label' => 'Secret Key', 'type' => 'password', 'placeholder' => 'Enter PortPay Secret Key'],
                    'callback_url' => ['label' => 'Callback URL', 'type' => 'text', 'default' => '/payment/portpay/callback', 'placeholder' => '/payment/portpay/callback'],
                ]
            ],
            'eps' => [
                'name' => 'Easy Payment System (EPS)',
                'category' => 'Banks',
                'description' => 'Official EPS payment gateway for Bangladesh cards, internet banking and MFS',
                'fields' => [
                    'merchant_id'    => ['label' => 'Merchant ID (merchantId)', 'type' => 'text', 'placeholder' => 'e.g. 29e86e70-0ac6-45eb-ba04-9fcb0aaed12a'],
                    'store_id'       => ['label' => 'Store ID (storeId)', 'type' => 'text', 'placeholder' => 'e.g. d44e705f-9e3a-41de-98b1-1674631637da'],
                    'username'       => ['label' => 'API Username (userName)', 'type' => 'text', 'placeholder' => 'e.g. Epsdemo@gmail.com'],
                    'password'       => ['label' => 'API Password', 'type' => 'password', 'placeholder' => 'Enter EPS API Password'],
                    'hash_key'       => ['label' => 'Hash Key (Secret Key)', 'type' => 'password', 'placeholder' => 'Enter EPS Hash Key'],
                    'device_type_id' => ['label' => 'Device Type ID', 'type' => 'text', 'default' => '1', 'placeholder' => '1'],
                    'success_url'    => ['label' => 'Success URL', 'type' => 'text', 'default' => '/payment/eps/success', 'placeholder' => '/payment/eps/success'],
                    'fail_url'       => ['label' => 'Fail URL', 'type' => 'text', 'default' => '/payment/eps/fail', 'placeholder' => '/payment/eps/fail'],
                    'cancel_url'     => ['label' => 'Cancel URL', 'type' => 'text', 'default' => '/payment/eps/cancel', 'placeholder' => '/payment/eps/cancel'],
                ]
            ],
            'stripe' => [
                'name' => 'Stripe',
                'category' => 'International Cards',
                'description' => 'Accept worldwide Visa, MasterCard, Amex cards',
                'fields' => [
                    'public_key'     => ['label' => 'Publishable Key', 'type' => 'text', 'placeholder' => 'e.g. pk_test_51... or pk_live_...'],
                    'secret_key'     => ['label' => 'Secret Key', 'type' => 'password', 'placeholder' => 'e.g. sk_test_51... or sk_live_...'],
                    'webhook_secret' => ['label' => 'Webhook Secret', 'type' => 'password', 'placeholder' => 'e.g. whsec_...'],
                ]
            ],
            'paypal' => [
                'name' => 'PayPal',
                'category' => 'International Cards',
                'description' => 'Global PayPal checkout and digital wallet',
                'fields' => [
                    'client_id' => ['label' => 'Client ID', 'type' => 'text', 'placeholder' => 'e.g. AXX4o_w-G789... (PayPal Client ID)'],
                    'secret'    => ['label' => 'Secret', 'type' => 'password', 'placeholder' => 'Enter PayPal Secret Key'],
                ]
            ],
            'binance_pay' => [
                'name' => 'Binance Pay',
                'category' => 'Crypto',
                'description' => 'Accept USDT, BTC, and cryptocurrency via Binance app',
                'fields' => [
                    'api_key'     => ['label' => 'API Key (BinancePay-Certificate-SN)', 'type' => 'text', 'placeholder' => 'e.g. Certificate SN or API Key'],
                    'secret_key'  => ['label' => 'Secret Key', 'type' => 'password', 'placeholder' => 'Enter Binance Pay Secret Key'],
                    'merchant_id' => ['label' => 'Merchant ID (Optional)', 'type' => 'text', 'placeholder' => 'e.g. 987654321'],
                    'return_url'  => ['label' => 'Return URL', 'type' => 'text', 'default' => '/payment/binance/return', 'placeholder' => '/payment/binance/return'],
                    'cancel_url'  => ['label' => 'Cancel URL', 'type' => 'text', 'default' => '/payment/binance/cancel', 'placeholder' => '/payment/binance/cancel'],
                ]
            ],
            'nowpayments' => [
                'name' => 'NOWPayments',
                'category' => 'Crypto',
                'description' => 'Accept 100+ cryptocurrencies (BTC, ETH, USDT, LTC, etc.)',
                'fields' => [
                    'api_key'     => ['label' => 'API Key', 'type' => 'text', 'placeholder' => 'e.g. ABCDEF1-2345678-90ABCDE-FGHIJKL'],
                    'ipn_secret'  => ['label' => 'IPN Secret Key', 'type' => 'password', 'placeholder' => 'Enter NOWPayments IPN Secret Key'],
                    'success_url' => ['label' => 'Success URL', 'type' => 'text', 'default' => '/payment/nowpayments/success', 'placeholder' => '/payment/nowpayments/success'],
                    'cancel_url'  => ['label' => 'Cancel URL', 'type' => 'text', 'default' => '/payment/nowpayments/cancel', 'placeholder' => '/payment/nowpayments/cancel'],
                    'ipn_url'     => ['label' => 'IPN Callback URL', 'type' => 'text', 'default' => '/payment/nowpayments/ipn', 'placeholder' => '/payment/nowpayments/ipn'],
                ]
            ],
            'bangla_qr' => [
                'name' => 'Bangla QR',
                'category' => 'Banks & QR',
                'description' => 'Bangladesh Bank Interoperable QR (bKash, Nagad, Rocket, Citytouch, Astha, etc.)',
                'fields' => [
                    'acquirer_bin'  => ['label' => 'Acquirer Bank BIN / Network ID', 'type' => 'text', 'default' => '000001', 'placeholder' => 'e.g. 000001'],
                    'merchant_id'   => ['label' => 'Merchant ID (MID)', 'type' => 'text', 'placeholder' => 'e.g. MID12345678'],
                    'terminal_id'   => ['label' => 'Terminal ID (TID)', 'type' => 'text', 'placeholder' => 'e.g. TID00001'],
                    'merchant_name' => ['label' => 'Merchant Trade Name', 'type' => 'text', 'default' => 'PayBridge Merchant', 'placeholder' => 'e.g. My ISP Business'],
                    'merchant_city' => ['label' => 'Merchant City', 'type' => 'text', 'default' => 'Dhaka', 'placeholder' => 'e.g. Dhaka'],
                    'mcc'           => ['label' => 'Merchant Category Code (MCC)', 'type' => 'text', 'default' => '5411', 'placeholder' => 'e.g. 5411'],
                    'api_url'       => ['label' => 'Acquirer Gateway API URL (Optional)', 'type' => 'text', 'placeholder' => 'e.g. https://bank.example.com/qr/create'],
                    'verify_url'    => ['label' => 'Acquirer Verify API URL (Optional)', 'type' => 'text', 'placeholder' => 'e.g. https://bank.example.com/qr/verify'],
                    'secret_key'    => ['label' => 'Webhook Secret / IPN Key (Optional)', 'type' => 'password', 'placeholder' => 'Enter Webhook / IPN Secret Key'],
                ]
            ],
        ];
    }

    /**
     * Ensure all 16 gateways exist in database with default configuration.
     */
    public static function seedDefaults(): void
    {
        $definitions = static::getFieldDefinitions();
        $order = 1;

        foreach ($definitions as $code => $info) {
            static::firstOrCreate(
                ['code' => $code],
                [
                    'name'        => $info['name'],
                    'category'    => $info['category'],
                    'is_active'   => false,
                    'is_sandbox'  => true,
                    'is_default'  => ($code === 'sslcommerz'),
                    'credentials' => [],
                    'sort_order'  => $order++,
                ]
            );
        }
    }
}

```

### src/PaymentManager.php

```php
<?php

namespace PayBridge\Payment;

use Illuminate\Support\Manager;
use InvalidArgumentException;
use PayBridge\Payment\Drivers\SSLCommerzDriver;
use PayBridge\Payment\Drivers\StripeDriver;
use PayBridge\Payment\Drivers\PayPalDriver;
use PayBridge\Payment\Drivers\BkashTokenizeDriver;
use PayBridge\Payment\Drivers\BkashPwgDriver;
use PayBridge\Payment\Drivers\SurjoPayDriver;
use PayBridge\Payment\Drivers\AamarpayDriver;
use PayBridge\Payment\Drivers\NagadDriver;
use PayBridge\Payment\Drivers\SonaliPayDriver;
use PayBridge\Payment\Drivers\RocketDriver;
use PayBridge\Payment\Drivers\UpayDriver;
use PayBridge\Payment\Drivers\PortPayDriver;
use PayBridge\Payment\Drivers\EpsDriver;
use PayBridge\Payment\Drivers\BinancePayDriver;
use PayBridge\Payment\Drivers\NowPaymentsDriver;
use PayBridge\Payment\Drivers\BanglaQrDriver;

class PaymentManager extends Manager
{
    /**
     * Resolve configuration for a driver, prioritizing database settings if available.
     *
     * @param string $driver
     * @return array
     */
    protected function resolveConfig(string $driver): array
    {
        $fileConfig = $this->config->get("payment.drivers.{$driver}", []);
        if (!is_array($fileConfig)) {
            $fileConfig = [];
        }

        try {
            if (class_exists(\PayBridge\Payment\Models\PaymentGatewaySetting::class) && \Illuminate\Support\Facades\Schema::hasTable('payment_gateway_settings')) {
                $setting = \PayBridge\Payment\Models\PaymentGatewaySetting::where('code', $driver)->first();
                if ($setting) {
                    $dbCredentials = $setting->credentials ?? [];
                    return array_merge($fileConfig, $dbCredentials, [
                        'sandbox'   => $setting->is_sandbox,
                        'is_active' => $setting->is_active,
                    ]);
                }
            }
        } catch (\Throwable $e) {
            // Graceful fallback to file configuration
        }

        return $fileConfig;
    }

    /**
     * Get the default driver name.
     *
     * @return string
     */
    public function getDefaultDriver()
    {
        try {
            if (class_exists(\PayBridge\Payment\Models\PaymentGatewaySetting::class) && \Illuminate\Support\Facades\Schema::hasTable('payment_gateway_settings')) {
                $default = \PayBridge\Payment\Models\PaymentGatewaySetting::where('is_default', true)->value('code');
                if ($default) {
                    return $default;
                }
            }
        } catch (\Throwable $e) {
            // Graceful fallback
        }

        return $this->config->get('payment.default', 'sslcommerz');
    }

    /**
     * Get list of active gateways enabled by admin for customer checkout.
     *
     * @return array
     */
    public function getActiveGateways(): array
    {
        try {
            if (class_exists(\PayBridge\Payment\Models\PaymentGatewaySetting::class) && \Illuminate\Support\Facades\Schema::hasTable('payment_gateway_settings')) {
                return \PayBridge\Payment\Models\PaymentGatewaySetting::active()->get()->toArray();
            }
        } catch (\Throwable $e) {
            // Graceful fallback
        }

        return [];
    }

    /**
     * Create SSLCommerz driver instance.
     */
    public function createSslcommerzDriver()
    {
        return new SSLCommerzDriver($this->resolveConfig('sslcommerz'));
    }

    /**
     * Create Stripe driver instance.
     */
    public function createStripeDriver()
    {
        return new StripeDriver($this->resolveConfig('stripe'));
    }

    /**
     * Create PayPal driver instance.
     */
    public function createPaypalDriver()
    {
        return new PayPalDriver($this->resolveConfig('paypal'));
    }

    /**
     * Create Bkash Tokenize driver instance.
     */
    public function createBkashTokenizeDriver()
    {
        return new BkashTokenizeDriver($this->resolveConfig('bkash_tokenize'));
    }

    /**
     * Create Bkash PWG driver instance.
     */
    public function createBkashPwgDriver()
    {
        return new BkashPwgDriver($this->resolveConfig('bkash_pwg'));
    }

    /**
     * Create SurjoPay driver instance.
     */
    public function createSurjopayDriver()
    {
        return new SurjoPayDriver($this->resolveConfig('surjopay'));
    }

    /**
     * Create AamarPay driver instance.
     */
    public function createAamarpayDriver()
    {
        return new AamarpayDriver($this->resolveConfig('aamarpay'));
    }

    /**
     * Create Nagad driver instance.
     */
    public function createNagadDriver()
    {
        return new NagadDriver($this->resolveConfig('nagad'));
    }

    /**
     * Create Sonali Pay driver instance.
     */
    public function createSonalipayDriver()
    {
        return new SonaliPayDriver($this->resolveConfig('sonalipay'));
    }

    /**
     * Create Rocket driver instance.
     */
    public function createRocketDriver()
    {
        return new RocketDriver($this->resolveConfig('rocket'));
    }

    /**
     * Create Upay driver instance.
     */
    public function createUpayDriver()
    {
        return new UpayDriver($this->resolveConfig('upay'));
    }

    /**
     * Create PortPay driver instance.
     */
    public function createPortpayDriver()
    {
        return new PortPayDriver($this->resolveConfig('portpay'));
    }

    /**
     * Create EPS driver instance.
     */
    public function createEpsDriver()
    {
        return new EpsDriver($this->resolveConfig('eps'));
    }

    /**
     * Create Binance Pay driver instance.
     */
    public function createBinancePayDriver()
    {
        return new BinancePayDriver($this->resolveConfig('binance_pay'));
    }

    /**
     * Create NOWPayments driver instance.
     */
    public function createNowpaymentsDriver()
    {
        return new NowPaymentsDriver($this->resolveConfig('nowpayments'));
    }

    /**
     * Create Bangla QR driver instance.
     */
    public function createBanglaQrDriver()
    {
        return new BanglaQrDriver($this->resolveConfig('bangla_qr'));
    }

    /**
     * Build a driver instance with dynamic runtime configuration.
     * Useful for multi-merchant / SaaS / dynamic database credentials.
     *
     * @param string $driver
     * @param array $config
     * @return \PayBridge\Payment\Contracts\PaymentGatewayInterface
     */
    public function build(string $driver, array $config = []): \PayBridge\Payment\Contracts\PaymentGatewayInterface
    {
        $driverClassMap = [
            'sslcommerz'     => SSLCommerzDriver::class,
            'ssl_commerz'    => SSLCommerzDriver::class,
            'stripe'         => StripeDriver::class,
            'paypal'         => PayPalDriver::class,
            'bkash_tokenize' => BkashTokenizeDriver::class,
            'bkashtokenize'  => BkashTokenizeDriver::class,
            'bkash_pwg'      => BkashPwgDriver::class,
            'bkashpwg'       => BkashPwgDriver::class,
            'surjopay'       => SurjoPayDriver::class,
            'surjo_pay'      => SurjoPayDriver::class,
            'aamarpay'       => AamarpayDriver::class,
            'aamar_pay'      => AamarpayDriver::class,
            'nagad'          => NagadDriver::class,
            'sonalipay'      => SonaliPayDriver::class,
            'sonali_pay'     => SonaliPayDriver::class,
            'rocket'         => RocketDriver::class,
            'upay'           => UpayDriver::class,
            'portpay'        => PortPayDriver::class,
            'port_pay'       => PortPayDriver::class,
            'eps'            => EpsDriver::class,
            'binance_pay'    => BinancePayDriver::class,
            'binancepay'     => BinancePayDriver::class,
            'nowpayments'    => NowPaymentsDriver::class,
            'now_payments'   => NowPaymentsDriver::class,
            'bangla_qr'      => BanglaQrDriver::class,
            'banglaqr'       => BanglaQrDriver::class,
        ];

        $canonicalMap = [
            'binancepay'   => 'binance_pay',
            'banglaqr'     => 'bangla_qr',
            'bkashpwg'     => 'bkash_pwg',
            'bkashtokenize'=> 'bkash_tokenize',
            'surjo_pay'    => 'surjopay',
            'aamar_pay'    => 'aamarpay',
            'sonali_pay'   => 'sonalipay',
            'port_pay'     => 'portpay',
            'now_payments' => 'nowpayments',
            'ssl_commerz'  => 'sslcommerz',
        ];

        $normalized = strtolower(str_replace('-', '_', $driver));
        $canonical = $canonicalMap[$normalized] ?? $normalized;
        $class = $driverClassMap[$normalized] ?? $this->config->get("payment.drivers.{$canonical}.class");

        if ($class && class_exists($class)) {
            $baseConfig = $this->config->get("payment.drivers.{$canonical}", []);
            $mergedConfig = array_merge(is_array($baseConfig) ? $baseConfig : [], $config);
            return new $class($mergedConfig);
        }

        throw new InvalidArgumentException("Driver [{$driver}] is not supported.");
    }

    /**
     * Get a list of all supported gateways with human-readable titles and categories.
     * Useful for rendering payment options on checkout pages.
     *
     * @return array
     */
    public function getSupportedGateways(): array
    {
        return [
            'sslcommerz'     => ['name' => 'SSLCommerz', 'category' => 'aggregator', 'description' => 'Cards, Mobile Banking & Net Banking'],
            'bkash_tokenize' => ['name' => 'bKash Tokenized', 'category' => 'mfs', 'description' => 'bKash 1-click & agreement payment'],
            'bkash_pwg'      => ['name' => 'bKash PWG', 'category' => 'mfs', 'description' => 'bKash checkout URL'],
            'nagad'          => ['name' => 'Nagad', 'category' => 'mfs', 'description' => 'Nagad digital payment'],
            'rocket'         => ['name' => 'Rocket', 'category' => 'mfs', 'description' => 'DBBL Rocket payment'],
            'upay'           => ['name' => 'Upay', 'category' => 'mfs', 'description' => 'UCB Upay payment'],
            'aamarpay'       => ['name' => 'AamarPay', 'category' => 'aggregator', 'description' => 'Credit/Debit cards & MFS'],
            'surjopay'       => ['name' => 'SurjoPay', 'category' => 'aggregator', 'description' => 'Local card & MFS gateway'],
            'sonalipay'      => ['name' => 'Sonali Pay', 'category' => 'bank', 'description' => 'Sonali Bank payment gateway'],
            'portpay'        => ['name' => 'PortPay', 'category' => 'aggregator', 'description' => 'PortWallet gateway'],
            'eps'            => ['name' => 'EPS', 'category' => 'bank', 'description' => 'Easy Payment System'],
            'stripe'         => ['name' => 'Stripe', 'category' => 'card', 'description' => 'International Credit/Debit Cards'],
            'paypal'         => ['name' => 'PayPal', 'category' => 'wallet', 'description' => 'PayPal account & cards'],
            'binance_pay'    => ['name' => 'Binance Pay', 'category' => 'crypto', 'description' => 'Crypto payment with Binance app (USDT, BTC)'],
            'nowpayments'    => ['name' => 'NOWPayments', 'category' => 'crypto', 'description' => 'Accept 100+ Cryptocurrencies'],
            'bangla_qr'      => ['name' => 'Bangla QR', 'category' => 'qr', 'description' => 'National Interoperable QR (bKash, Nagad, Rocket & all Bank Apps)'],
        ];
    }

    /**
     * Get list of all supported gateway codes.
     *
     * @return array
     */
    public function getSupportedDrivers(): array
    {
        return array_keys($this->getSupportedGateways());
    }

    /**
     * Dynamically resolve custom driver.
     *
     * @param string $driver
     * @return mixed
     */
    protected function createDriver($driver)
    {
        // Intercept for dynamically registered or non-standard drivers
        try {
            return parent::createDriver($driver);
        } catch (InvalidArgumentException $e) {
            $customDriverClass = $this->config->get("payment.drivers.{$driver}.class");
            if ($customDriverClass && class_exists($customDriverClass)) {
                return new $customDriverClass($this->config->get("payment.drivers.{$driver}"));
            }
            throw $e;
        }
    }
}

```

### src/PayBridge.php

```php
<?php

namespace PayBridge\Payment;

use PayBridge\Payment\Contracts\PaymentGatewayInterface;
use InvalidArgumentException;

/**
 * Universal PayBridge Client for Raw PHP, WordPress, CodeIgniter, Symfony, and Laravel.
 */
class PayBridge
{
    /**
     * Driver mapping for direct standalone instantiation.
     */
    protected static array $drivers = [
        'sslcommerz'     => Drivers\SSLCommerzDriver::class,
        'ssl_commerz'    => Drivers\SSLCommerzDriver::class,
        'stripe'         => Drivers\StripeDriver::class,
        'paypal'         => Drivers\PayPalDriver::class,
        'bkash_tokenize' => Drivers\BkashTokenizeDriver::class,
        'bkashtokenize'  => Drivers\BkashTokenizeDriver::class,
        'bkash_pwg'      => Drivers\BkashPwgDriver::class,
        'bkashpwg'       => Drivers\BkashPwgDriver::class,
        'surjopay'       => Drivers\SurjoPayDriver::class,
        'surjo_pay'      => Drivers\SurjoPayDriver::class,
        'aamarpay'       => Drivers\AamarpayDriver::class,
        'aamar_pay'      => Drivers\AamarpayDriver::class,
        'nagad'          => Drivers\NagadDriver::class,
        'sonalipay'      => Drivers\SonaliPayDriver::class,
        'sonali_pay'     => Drivers\SonaliPayDriver::class,
        'rocket'         => Drivers\RocketDriver::class,
        'upay'           => Drivers\UpayDriver::class,
        'portpay'        => Drivers\PortPayDriver::class,
        'port_pay'       => Drivers\PortPayDriver::class,
        'eps'            => Drivers\EpsDriver::class,
        'binance_pay'    => Drivers\BinancePayDriver::class,
        'binancepay'     => Drivers\BinancePayDriver::class,
        'nowpayments'    => Drivers\NowPaymentsDriver::class,
        'now_payments'   => Drivers\NowPaymentsDriver::class,
        'bangla_qr'      => Drivers\BanglaQrDriver::class,
        'banglaqr'       => Drivers\BanglaQrDriver::class,
    ];

    /**
     * Create a payment gateway driver instance for Raw PHP or any framework.
     *
     * @param string $driver Gateway name (e.g. 'bkash_tokenize', 'sslcommerz', 'stripe', 'binance_pay')
     * @param array $config Gateway credentials and settings (optional if running in Laravel)
     * @return PaymentGatewayInterface
     *
     * @throws InvalidArgumentException
     */
    public static function make(string $driver, array $config = []): PaymentGatewayInterface
    {
        // If in Laravel, resolve through PaymentManager
        if (function_exists('app') && app()->bound(PaymentManager::class)) {
            return empty($config)
                ? app(PaymentManager::class)->driver($driver)
                : app(PaymentManager::class)->build($driver, $config);
        }

        $normalized = strtolower(str_replace('-', '_', $driver));

        if (!isset(static::$drivers[$normalized])) {
            throw new InvalidArgumentException("Unsupported PayBridge gateway driver: [{$driver}].");
        }

        $class = static::$drivers[$normalized];
        return new $class($config);
    }

    /**
     * Alias of make(). Supports resolving default driver when in Laravel.
     */
    public static function driver(?string $driver = null, array $config = []): PaymentGatewayInterface
    {
        if ($driver === null && function_exists('app') && app()->bound(PaymentManager::class)) {
            return app(PaymentManager::class)->driver();
        }

        return static::make($driver ?? 'sslcommerz', $config);
    }

    /**
     * Get list of all supported gateway codes.
     *
     * @return array
     */
    public static function getSupportedDrivers(): array
    {
        if (function_exists('app') && app()->bound(PaymentManager::class)) {
            return app(PaymentManager::class)->getSupportedDrivers();
        }

        return array_keys(static::getSupportedGateways());
    }

    /**
     * Get a list of all supported gateways with human-readable titles and categories.
     *
     * @return array
     */
    public static function getSupportedGateways(): array
    {
        if (function_exists('app') && app()->bound(PaymentManager::class)) {
            return app(PaymentManager::class)->getSupportedGateways();
        }

        return [
            'sslcommerz'     => ['name' => 'SSLCommerz', 'category' => 'aggregator', 'description' => 'Cards, Mobile Banking & Net Banking'],
            'bkash_tokenize' => ['name' => 'bKash Tokenized', 'category' => 'mfs', 'description' => 'bKash 1-click & agreement payment'],
            'bkash_pwg'      => ['name' => 'bKash PWG', 'category' => 'mfs', 'description' => 'bKash checkout URL'],
            'nagad'          => ['name' => 'Nagad', 'category' => 'mfs', 'description' => 'Nagad digital payment'],
            'rocket'         => ['name' => 'Rocket', 'category' => 'mfs', 'description' => 'DBBL Rocket payment'],
            'upay'           => ['name' => 'Upay', 'category' => 'mfs', 'description' => 'UCB Upay payment'],
            'aamarpay'       => ['name' => 'AamarPay', 'category' => 'aggregator', 'description' => 'Credit/Debit cards & MFS'],
            'surjopay'       => ['name' => 'SurjoPay', 'category' => 'aggregator', 'description' => 'Local card & MFS gateway'],
            'sonalipay'      => ['name' => 'Sonali Pay', 'category' => 'bank', 'description' => 'Sonali Bank payment gateway'],
            'portpay'        => ['name' => 'PortPay', 'category' => 'aggregator', 'description' => 'PortWallet gateway'],
            'eps'            => ['name' => 'EPS', 'category' => 'bank', 'description' => 'Easy Payment System'],
            'stripe'         => ['name' => 'Stripe', 'category' => 'card', 'description' => 'International Credit/Debit Cards'],
            'paypal'         => ['name' => 'PayPal', 'category' => 'wallet', 'description' => 'PayPal account & cards'],
            'binance_pay'    => ['name' => 'Binance Pay', 'category' => 'crypto', 'description' => 'Crypto payment with Binance app (USDT, BTC)'],
            'nowpayments'    => ['name' => 'NOWPayments', 'category' => 'crypto', 'description' => 'Accept 100+ Cryptocurrencies'],
            'bangla_qr'      => ['name' => 'Bangla QR', 'category' => 'qr', 'description' => 'National Interoperable QR (bKash, Nagad, Rocket & all Bank Apps)'],
        ];
    }

    /**
     * Get list of active gateways enabled by admin for customer checkout.
     *
     * @return array
     */
    public static function getActiveGateways(): array
    {
        if (function_exists('app') && app()->bound(PaymentManager::class)) {
            return app(PaymentManager::class)->getActiveGateways();
        }

        return static::getSupportedGateways();
    }

    /**
     * Safely resolve absolute URL for Raw PHP and Laravel environments.
     */
    public static function resolveUrl(?string $path = null): string
    {
        if (empty($path)) {
            return '';
        }
        if (preg_match('/^https?:\/\//i', $path)) {
            return $path;
        }
        if (function_exists('url')) {
            try {
                return (string) url($path);
            } catch (\Throwable $e) {
                // Fallback to manual resolution
            }
        }
        $isHttps = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https')
            || (isset($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443);
        $scheme = $isHttps ? 'https' : 'http';
        $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
        $leadingSlash = str_starts_with($path, '/') ? '' : '/';
        return "{$scheme}://{$host}{$leadingSlash}{$path}";
    }

    /**
     * Dynamically delegate static calls to Laravel's PaymentManager if available.
     *
     * @param string $method
     * @param array $parameters
     * @return mixed
     *
     * @throws \BadMethodCallException
     */
    public static function __callStatic($method, $parameters)
    {
        if (function_exists('app') && app()->bound(PaymentManager::class)) {
            return app(PaymentManager::class)->$method(...$parameters);
        }

        throw new \BadMethodCallException("Method [{$method}] does not exist on PayBridge.");
    }
}

```

### src/Providers/PaymentServiceProvider.php

```php
<?php

namespace PayBridge\Payment\Providers;

use Illuminate\Support\ServiceProvider;
use PayBridge\Payment\PaymentManager;

class PaymentServiceProvider extends ServiceProvider
{
    /**
     * Register any package services.
     *
     * @return void
     */
    public function register()
    {
        $this->mergeConfigFrom(
            __DIR__.'/../../config/payment.php', 'payment'
        );

        $this->app->singleton(PaymentManager::class, function ($app) {
            return new PaymentManager($app);
        });

        $this->app->alias(PaymentManager::class, 'paybridge');
    }

    /**
     * Bootstrap any application services.
     *
     * @return void
     */
    public function boot()
    {
        // Load package migrations
        $this->loadMigrationsFrom(__DIR__ . '/../../database/migrations');

        // Only register admin routes and views when the Admin Control Panel is enabled
        if ($this->app['config']->get('payment.admin.enabled', true)) {
            // Load package views under 'paybridge' namespace
            $this->loadViewsFrom(__DIR__ . '/../../resources/views', 'paybridge');

            // Load package routes
            $this->loadRoutesFrom(__DIR__ . '/../../routes/web.php');
        }

        if ($this->app->runningInConsole()) {
            // Publish configuration
            $this->publishes([
                __DIR__ . '/../../config/payment.php' => config_path('payment.php'),
            ], 'payment-config');

            // Publish migrations
            $this->publishes([
                __DIR__ . '/../../database/migrations' => database_path('migrations'),
            ], 'payment-migrations');

            // Publish views
            $this->publishes([
                __DIR__ . '/../../resources/views' => resource_path('views/vendor/paybridge'),
            ], 'payment-views');
        }
    }
}

```

### database/migrations/2026_01_01_000000_create_payment_gateway_settings_table.php

```php
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('payment_gateway_settings', function (Blueprint $table) {
            $table->id();
            $table->string('code')->unique(); // e.g., 'bkash_tokenize', 'binance_pay', 'sslcommerz'
            $table->string('name');            // e.g., 'bKash Tokenized', 'Binance Pay'
            $table->string('category')->default('mfs'); // mfs, crypto, card, aggregator, bank
            $table->boolean('is_active')->default(false);
            $table->boolean('is_sandbox')->default(true);
            $table->boolean('is_default')->default(false);
            $table->text('credentials')->nullable(); // JSON stored (encrypted for security)
            $table->integer('sort_order')->default(0);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('payment_gateway_settings');
    }
};

```
