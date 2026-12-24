import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { Data, Request, Config, Context } from "../node/core.js";
export const fixed: Context = {
  uuid: () => "test-order",
  now: () => new Date("2026-12-20T12:00:00Z"),
  nonce: () => "0123456789abcdef0123456789abcdef",
};
export const token = { id_token: "fixture-token" };
export const config: Config = {
  sandbox: true,
  store_id: "fixture-store",
  store_password: "fixture-password",
  app_key: "fixture-app",
  app_secret: "fixture-secret",
  username: "fixture-user",
  password: "fixture-password",
  merchant_id: "fixture-merchant",
  merchant_key: "fixture-key",
  secret_key: "fixture-secret",
  api_key: "fixture-api",
  client_id: "fixture-client",
  secret: "fixture-secret",
  hash_key: "fixture-hash",
  signature_key: "fixture-signature",
};
export const payFixtures: Record<
  string,
  {
    replies: unknown[];
    path: string;
    redirect: string;
    encoding?: "form";
    assertion?: (r: Request) => void;
  }
> = {
  bkash_tokenize: {
    replies: [
      token,
      { statusCode: "0000", bkashURL: "https://checkout.test/bkash" },
    ],
    path: "/checkout/create",
    redirect: "https://checkout.test/bkash",
    assertion: (r) =>
      assert.deepEqual(JSON.parse(r.body!), {
        mode: "0011",
        payerReference: " ",
        callbackURL: "http://127.0.0.1:3100/payment/bkash_tokenize/callback",
        amount: "10.25",
        currency: "BDT",
        intent: "sale",
        merchantInvoiceNumber: "order-1",
      }),
  },
  bkash_pwg: {
    replies: [
      token,
      { statusCode: "0000", bkashURL: "https://checkout.test/pwg" },
    ],
    path: "/tokenized/checkout/create",
    redirect: "https://checkout.test/pwg",
  },
  sslcommerz: {
    replies: [
      { status: "SUCCESS", GatewayPageURL: "https://checkout.test/ssl" },
    ],
    path: "/gwprocess/v4/api.php",
    redirect: "https://checkout.test/ssl",
    encoding: "form",
    assertion: (r) => {
      const p = new URLSearchParams(r.body);
      assert.equal(p.get("total_amount"), "10.25");
      assert.equal(p.get("tran_id"), "order-1");
      assert.equal(p.get("store_passwd"), "fixture-password");
      assert.equal(p.get("shipping_method"), "NO");
      assert.equal([...p].length, 20);
    },
  },
  aamarpay: {
    replies: [{ payment_url: "https://checkout.test/aamar", result: "true" }],
    path: "/jsonpost.php",
    redirect: "https://checkout.test/aamar",
  },
  surjopay: {
    replies: [
      { token: "fixture-token", store_id: 7 },
      { checkout_url: "https://checkout.test/surjo" },
    ],
    path: "/api/secret-pay",
    redirect: "https://checkout.test/surjo",
  },
  portpay: {
    replies: [{ success: true, payment_url: "https://checkout.test/port" }],
    path: "/checkout/create",
    redirect: "https://checkout.test/port",
  },
  rocket: {
    replies: [{ transactionId: "provider-1" }],
    path: "/createTransaction",
    redirect:
      "https://ecomtest.dutchbanglabank.com/ecomws/paymentpage?trans_id=provider-1",
    encoding: "form",
  },
  upay: {
    replies: [
      { data: { token: "fixture-token" } },
      { data: { gateway_url: "https://checkout.test/upay" } },
    ],
    path: "/payment/merchant-payment-init/",
    redirect: "https://checkout.test/upay",
  },
  sonalipay: {
    replies: [{ checkout_url: "https://checkout.test/sonali" }],
    path: "/api/pay",
    redirect: "https://checkout.test/sonali",
    encoding: "form",
  },
  stripe: {
    replies: [{ url: "https://checkout.test/stripe" }],
    path: "/v1/checkout/sessions",
    redirect: "https://checkout.test/stripe",
    assertion: (r) => {
      assert.equal(
        JSON.parse(r.body!).line_items[0].price_data.unit_amount,
        1025,
      );
      assert.equal(r.headers.Authorization, "Bearer fixture-secret");
    },
  },
  paypal: {
    replies: [
      { access_token: "fixture-token" },
      {
        id: "paypal-id",
        links: [{ rel: "approve", href: "https://checkout.test/paypal" }],
      },
    ],
    path: "/v2/checkout/orders",
    redirect: "https://checkout.test/paypal",
    assertion: (r) =>
      assert.deepEqual(JSON.parse(r.body!).purchase_units[0].amount, {
        currency_code: "BDT",
        value: "10.25",
      }),
  },
  binance_pay: {
    replies: [
      {
        status: "SUCCESS",
        data: { universalUrl: "https://checkout.test/binance" },
      },
    ],
    path: "/binancepay/openapi/v2/order",
    redirect: "https://checkout.test/binance",
    assertion: (r) => {
      const expected = createHmac("sha512", "fixture-secret")
        .update(`${fixed.now!().getTime()}\n${fixed.nonce!()}\n${r.body}\n`)
        .digest("hex")
        .toUpperCase();
      assert.equal(r.headers["BinancePay-Signature"], expected);
      assert.equal(JSON.parse(r.body!).orderAmount, 10.25);
    },
  },
  nowpayments: {
    replies: [{ invoice_url: "https://checkout.test/now" }],
    path: "/v1/invoice",
    redirect: "https://checkout.test/now",
  },
  eps: {
    replies: [
      { token: "fixture-token" },
      { RedirectURL: "https://checkout.test/eps" },
    ],
    path: "/v1/EPSEngine/InitializeEPS",
    redirect: "https://checkout.test/eps",
    assertion: (r) => {
      assert.equal(
        r.headers["x-hash"],
        createHmac("sha512", "fixture-hash").update("order-1").digest("base64"),
      );
      const p = JSON.parse(r.body!);
      assert.equal(p.merchantTransactionId, "order-1");
      assert.equal(p.ProductList[0].ProductPrice, "10.25");
      assert.equal(p.deviceTypeId, "1");
    },
  },
};
export const verification: Record<
  string,
  { input: Data; replies: unknown[]; id: string; amount?: number; path: string }
> = {
  bkash_tokenize: {
    input: { paymentID: "p1", status: "success" },
    replies: [token, { statusCode: "0000", trxID: "trx-1", amount: "10.25" }],
    id: "trx-1",
    amount: 10.25,
    path: "/checkout/execute",
  },
  bkash_pwg: {
    input: { payment_id: "p1" },
    replies: [token, { statusCode: "0000", trxID: "trx-1", amount: "10.25" }],
    id: "trx-1",
    amount: 10.25,
    path: "/checkout/execute",
  },
  nagad: {
    input: { payment_ref_id: "p1" },
    replies: [{ status: "Success", orderId: "order-1", amount: "10.25" }],
    id: "order-1",
    amount: 10.25,
    path: "/verify/payment/p1",
  },
  rocket: {
    input: { trans_id: "p1", order_id: "order-1" },
    replies: ["RESULT: OK"],
    id: "order-1",
    path: "/verifyTransaction",
  },
  upay: {
    input: { txn_id: "order-1" },
    replies: [
      { data: { token: "t" } },
      { data: { status: "Successful", amount: "10.25", currency: "BDT" } },
    ],
    id: "order-1",
    amount: 10.25,
    path: "/single-payment-status/order-1",
  },
  sslcommerz: {
    input: { val_id: "v1", tran_id: "untrusted" },
    replies: [{ status: "VALIDATED", tran_id: "order-1", amount: "10.25" }],
    id: "order-1",
    amount: 10.25,
    path: "/validationserverAPI.php",
  },
  aamarpay: {
    input: { mer_txnid: "order-1" },
    replies: [{ pay_status: "Successful", amount: "10.25" }],
    id: "order-1",
    amount: 10.25,
    path: "/trxcheck/request.php",
  },
  surjopay: {
    input: { order_id: "order-1" },
    replies: [
      { token: "t", store_id: 1 },
      [{ sp_code: 1000, amount: "10.25" }],
    ],
    id: "order-1",
    amount: 10.25,
    path: "/api/verification",
  },
  portpay: {
    input: { transaction_id: "order-1" },
    replies: [{ status: "paid" }],
    id: "order-1",
    path: "/checkout/verify",
  },
  sonalipay: {
    input: { transaction_id: "order-1" },
    replies: ["<Response><Status>SUCCESS</Status></Response>"],
    id: "order-1",
    path: "/api/verify",
  },
  stripe: {
    input: { session_id: "cs1" },
    replies: [
      {
        payment_status: "paid",
        client_reference_id: "order-1",
        amount_total: 1025,
        currency: "bdt",
      },
    ],
    id: "order-1",
    amount: 10.25,
    path: "/checkout/sessions/cs1",
  },
  paypal: {
    input: { token: "pp1" },
    replies: [
      { access_token: "t" },
      {
        status: "COMPLETED",
        purchase_units: [
          {
            reference_id: "order-1",
            payments: {
              captures: [{ amount: { value: "10.25", currency_code: "BDT" } }],
            },
          },
        ],
      },
    ],
    id: "order-1",
    amount: 10.25,
    path: "/orders/pp1/capture",
  },
  binance_pay: {
    input: { transaction_id: "order-1" },
    replies: [
      {
        status: "SUCCESS",
        data: { status: "PAID", tradeNo: "trade-1", orderAmount: "10.25" },
      },
    ],
    id: "trade-1",
    amount: 10.25,
    path: "/v2/order/query",
  },
  nowpayments: {
    input: { payment_id: "np1" },
    replies: [
      {
        payment_status: "confirmed",
        order_id: "order-1",
        price_amount: "10.25",
        price_currency: "usd",
      },
    ],
    id: "order-1",
    amount: 10.25,
    path: "/payment/np1",
  },
  eps: {
    input: { MerchantTransactionId: "order-1" },
    replies: [
      { token: "t" },
      { data: { transactionStatus: "PAID", totalAmount: "10.25" } },
    ],
    id: "order-1",
    amount: 10.25,
    path: "/CheckMerchantTransactionStatus",
  },
  bangla_qr: {
    input: { tran_id: "order-1" },
    replies: [{ payment_status: "COMPLETED", amount: "10.25" }],
    id: "order-1",
    amount: 10.25,
    path: "/verify",
  },
};
