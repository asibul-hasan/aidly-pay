import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, createHash } from "node:crypto";
import { make } from "../node/registry.js";
import type { Data, Transport, Config } from "../node/core.js";
const mac = (alg: string, body: string, key = "fixture-secret") =>
  createHmac(alg, key).update(body).digest("hex");
const md5 = (s: string) => createHash("md5").update(s).digest("hex");
const now = new Date("2026-12-20T12:00:00Z");
const cases: {
  code: string;
  config: Config;
  payload: Data;
  header: string;
  signature: (p: Data) => string;
}[] = [
  {
    code: "nowpayments",
    config: { ipn_secret: "fixture-secret" },
    payload: {
      order_id: "x",
      payment_status: "finished",
      price_amount: 12,
      price_currency: "usd",
    },
    header: "x-nowpayments-sig",
    signature: (p: Data) =>
      mac(
        "sha512",
        JSON.stringify(
          Object.fromEntries(
            Object.entries(p).sort(([a], [b]) => a.localeCompare(b)),
          ),
        ),
      ),
  },
  {
    code: "bangla_qr",
    config: { secret_key: "fixture-secret" },
    payload: { transaction_id: "x", status: "PAID", amount: 12 },
    header: "x-banglaqr-signature",
    signature: (p: Data) =>
      mac(
        "sha256",
        JSON.stringify(
          Object.fromEntries(
            Object.entries(p).sort(([a], [b]) => a.localeCompare(b)),
          ),
        ),
      ),
  },
  {
    code: "binance_pay",
    config: { secret_key: "fixture-secret" },
    payload: {
      bizStatus: "PAY_SUCCESS",
      data: JSON.stringify({
        merchantTradeNo: "x",
        orderAmount: 12,
        currency: "USDT",
      }),
    },
    header: "binancepay-signature",
    signature: (p: Data) =>
      mac("sha512", "123\nnonce\n" + JSON.stringify(p) + "\n").toUpperCase(),
  },
  {
    code: "stripe",
    config: { webhook_secret: "fixture-secret" },
    payload: {
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: "x",
          payment_status: "paid",
          amount_total: 1200,
          currency: "usd",
        },
      },
    },
    header: "stripe-signature",
    signature: (p: Data) =>
      "t=" +
      now.getTime() / 1000 +
      ",v1=" +
      mac("sha256", now.getTime() / 1000 + "." + JSON.stringify(p)),
  },
];
for (const c of cases) {
  test(`${c.code}: signed webhook valid/missing/modified`, async () => {
    const raw = JSON.stringify(c.payload),
      headers: Record<string, string> = {
        [c.header]: c.signature(c.payload),
        "binancepay-timestamp": "123",
        "binancepay-nonce": "nonce",
      };
    const context = { headers, rawBody: raw, now: () => now };
    const valid = await make(c.code, c.config, undefined, context).webhook(
      c.payload,
    );
    assert.equal(valid.success, true);
    assert.equal(valid.transaction_id, "x");
    assert.equal(valid.amount, 12);
    assert.equal(
      (
        await make(c.code, c.config, undefined, {
          ...context,
          headers: {},
        }).webhook(c.payload)
      ).success,
      false,
    );
    assert.equal(
      (
        await make(c.code, c.config, undefined, {
          ...context,
          headers: { ...headers, [c.header]: "invalid" },
        }).webhook(c.payload)
      ).success,
      false,
    );
    assert.equal(
      (await make(c.code, {}, undefined, context).webhook(c.payload)).success,
      false,
    );
    const changed = { ...c.payload, amount: 999 };
    assert.equal(
      (
        await make(c.code, c.config, undefined, {
          ...context,
          rawBody: JSON.stringify(changed),
        }).webhook(changed)
      ).success,
      false,
    );
  });
}
test("Stripe expires stale signatures and permits key-rotation signatures", async () => {
  const c = cases[3],
    raw = JSON.stringify(c.payload);
  const sig = c.signature(c.payload);
  assert.equal(
    (
      await make("stripe", c.config, undefined, {
        headers: { "stripe-signature": sig },
        rawBody: raw,
        now: () => new Date(now.getTime() + 301000),
      }).webhook(c.payload)
    ).success,
    false,
  );
  assert.equal(
    (
      await make("stripe", c.config, undefined, {
        headers: { "stripe-signature": sig + ",v1=other" },
        rawBody: raw,
        now: () => now,
      }).webhook(c.payload)
    ).success,
    true,
  );
});
test("SSLCommerz exact signed form notification", async () => {
  const data: Data = {
    tran_id: "x",
    amount: "12.00",
    currency: "BDT",
    verify_key: "tran_id,amount,currency",
  };
  data.verify_sign = md5(
    "amount=12.00&currency=BDT&store_passwd=" +
      md5("fixture-password") +
      "&tran_id=x",
  );
  const g = make("sslcommerz", { store_password: "fixture-password" });
  assert.equal((await g.webhook(data)).success, true);
  assert.equal((await g.webhook({ ...data, amount: "99" })).success, false);
  assert.equal(
    (await g.webhook({ ...data, verify_sign: undefined })).success,
    false,
  );
});
const queried: Record<
  string,
  { input: Data; responses: Data[] | unknown[]; config?: Data }
> = {
  aamarpay: {
    input: { mer_txnid: "x", pay_status: "Successful" },
    responses: [{ pay_status: "Successful", amount: 12 }],
  },
  surjopay: {
    input: { order_id: "x" },
    responses: [{ token: "t", store_id: 1 }, [{ sp_code: "1000", amount: 12 }]],
  },
  portpay: {
    input: { order_id: "x", status: "paid" },
    responses: [{ status: "paid" }],
  },
  rocket: {
    input: { trans_id: "p", order_id: "x", RESULT: "OK" },
    responses: ["RESULT: OK"],
  },
  upay: {
    input: { txn_id: "x", status: "successful" },
    responses: [
      { data: { token: "t" } },
      { data: { status: "successful", amount: 12 } },
    ],
  },
  sonalipay: {
    input: { transaction_id: "x", status: "SUCCESS", amount: 999 },
    responses: ["<Status>SUCCESS</Status>"],
  },
  nagad: {
    input: { payment_ref_id: "p", orderId: "x", status: "Success" },
    responses: [{ orderId: "x", status: "Success", amount: 12 }],
  },
  eps: {
    input: { MerchantTransactionId: "x", Status: "SUCCESS" },
    responses: [
      { token: "t" },
      { transactionStatus: "SUCCESS", totalAmount: 12 },
    ],
    config: {
      username: "fixture-user",
      password: "fixture-password",
      hash_key: "fixture-hash",
    },
  },
};
for (const [code, c] of Object.entries(queried))
  test(`${code}: webhook uses server verification`, async () => {
    let calls = 0;
    const transport: Transport = async () => ({
      status: 200,
      body:
        typeof c.responses[calls] === "string"
          ? String(c.responses[calls++])
          : JSON.stringify(c.responses[calls++]),
    });
    const r = await make(code, c.config ?? {}, transport).webhook(c.input);
    assert.equal(r.success, true);
    assert.equal(r.transaction_id, "x");
    assert.equal(calls, c.responses.length);
    if (code === "sonalipay") assert.equal(r.amount, null);
    const failed = await make(code, c.config ?? {}, async () => {
      throw Error("offline");
    }).webhook(c.input);
    assert.equal(failed.success, false);
  });
for (const code of ["bkash_tokenize", "bkash_pwg"])
  test(`${code}: unsupported webhook remains rejected`, async () =>
    assert.equal(
      (await make(code).webhook({ status: "success" })).success,
      false,
    ));
test("PayPal webhook calls official verification endpoint before accepting event", async () => {
  const calls: string[] = [];
  const data = {
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: { id: "capture-1" },
  };
  const headers = {
    "paypal-auth-algo": "SHA256withRSA",
    "paypal-cert-url": "https://api.paypal.com/cert",
    "paypal-transmission-id": "fixture-transmission",
    "paypal-transmission-sig": "fixture-signature",
    "paypal-transmission-time": now.toISOString(),
  };
  const r = await make(
    "paypal",
    { webhook_id: "fixture-webhook" },
    async (req) => {
      calls.push(req.url);
      if (calls.length === 1)
        return { status: 200, body: '{"access_token":"fixture-token"}' };
      const p = JSON.parse(req.body!);
      assert.equal(p.webhook_id, "fixture-webhook");
      assert.deepEqual(p.webhook_event, data);
      return { status: 200, body: '{"verification_status":"SUCCESS"}' };
    },
    { headers },
  ).webhook(data);
  assert.equal(r.success, true);
  assert.equal(r.transaction_id, "capture-1");
  assert.ok(calls[1].endsWith("/v1/notifications/verify-webhook-signature"));
  assert.equal((await make("paypal").webhook(data)).success, false);
});
