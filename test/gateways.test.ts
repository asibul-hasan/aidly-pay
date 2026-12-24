import { fixed, token, config, payFixtures, verification } from "./fixtures.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  createHmac,
  createHash,
  generateKeyPairSync,
  publicEncrypt,
  privateDecrypt,
  constants,
  verify as verifySignature,
} from "node:crypto";
import { make, codes, normalize } from "../node/registry.js";
import {
  type Data,
  type Request,
  type Transport,
  type Config,
  type Context,
  decimal2,
  phpJson,
} from "../node/core.js";
import { crc16, BanglaQr } from "../node/gateways/qr.js";
import { loadConfig } from "../node/config.js";
function mock(replies: unknown[]) {
  const calls: Request[] = [];
  const transport: Transport = async (r) => {
    calls.push(r);
    assert.ok(replies.length, "unexpected upstream request");
    const reply = replies.shift();
    return {
      status: 200,
      body: typeof reply === "string" ? reply : JSON.stringify(reply),
    };
  };
  return { calls, transport };
}
for (const [code, f] of Object.entries(payFixtures))
  test(`${code}: initiation request and redirect`, async () => {
    const m = mock([...f.replies]);
    const r = await make(code, config, m.transport, fixed).pay({
      amount: "10.25",
      currency: "BDT",
      transaction_id: "order-1",
    });
    assert.equal(r.success, true);
    assert.equal(r.redirect_url, f.redirect);
    assert.equal(r.transaction_id, code === "paypal" ? "paypal-id" : "order-1");
    const last = m.calls.at(-1)!;
    assert.equal(last.method, "POST");
    assert.ok(new URL(last.url).pathname.endsWith(f.path));
    assert.equal(
      last.headers["Content-Type"],
      f.encoding === "form"
        ? "application/x-www-form-urlencoded"
        : "application/json",
    );
    f.assertion?.(last);
  });
test("Bangla QR: local payload and known CRC vector", async () => {
  assert.equal(crc16("123456789"), "29B1");
  const g = new BanglaQr(
    {
      merchant_id: "M1",
      terminal_id: "T1",
      merchant_name: "Demo",
      merchant_city: "Dhaka",
    },
    async () => {
      throw Error("no network expected");
    },
    fixed,
  );
  const r = await g.pay({ amount: "10.25", transaction_id: "order-1" });
  assert.equal(r.success, true);
  assert.equal(r.amount, 10.25);
  assert.equal(r.currency, "BDT");
  assert.ok(r.qr_payload!.includes("540510.25"));
  assert.equal(r.qr_payload!.slice(-4), crc16(r.qr_payload!.slice(0, -4)));
  assert.ok(r.qr_image_url!.startsWith("https://api.qrserver.com/"));
});
test("Bangla QR: acquirer response aliases preserved", async () => {
  const m = mock([
    {
      qr_payload: "external",
      qr_url: "https://qr.test/x",
      checkout_url: "https://checkout.test/qr",
    },
  ]);
  const r = await make(
    "bangla_qr",
    { ...config, api_url: "https://bank.test/create" },
    m.transport,
  ).pay({ amount: 5, transaction_id: "x" });
  assert.equal(r.qr_payload, "external");
  assert.equal(r.redirect_url, "https://checkout.test/qr");
  assert.equal(JSON.parse(m.calls[0].body!).currency, "BDT");
});
for (const [code, f] of Object.entries(verification))
  test(`${code}: server verification contract`, async () => {
    const m = mock([...f.replies]);
    const r = await make(
      code,
      { ...config, verify_url: "https://bank.test/verify" },
      m.transport,
      fixed,
    ).verify(f.input);
    assert.equal(r.success, true);
    assert.equal(r.transaction_id, f.id);
    assert.equal(r.amount, f.amount ?? null);
    assert.ok(new URL(m.calls.at(-1)!.url).pathname.endsWith(f.path));
    if (code === "sslcommerz") {
      const u = new URL(m.calls[0].url);
      assert.equal(u.searchParams.get("val_id"), "v1");
      assert.equal(u.searchParams.get("v"), "1");
      assert.equal(m.calls[0].method, "POST");
    }
    if (code === "sonalipay") {
      assert.equal(m.calls[0].headers["Content-Type"], "text/xml");
      assert.equal(
        m.calls[0].body,
        '<?xml version="1.0" encoding="utf-8"?><PaymentVerificationReq><MerchantId>fixture-merchant</MerchantId><TransactionId>order-1</TransactionId></PaymentVerificationReq>',
      );
    }
  });
for (const code of codes)
  test(`${code}: missing verification fields and provider failure`, async () => {
    const m = mock([]);
    const r = await make(code, config, m.transport).verify({});
    assert.equal(r.success, false);
    assert.equal(m.calls.length, 0);
    const f = verification[code];
    let calls = 0;
    const g = make(
      code,
      { ...config, verify_url: "https://bank.test/verify" },
      async () => {
        calls++;
        throw Error("secret=password SHOULD_NOT_LEAK");
      },
    );
    const failed = await g.verify(f.input);
    assert.equal(failed.success, false);
    assert.ok(!JSON.stringify(failed).includes("SHOULD_NOT_LEAK"));
    assert.equal(calls, 1);
  });
for (const code of codes.filter(
  (c) => !["stripe", "paypal", "binance_pay"].includes(c),
))
  test(`${code}: legacy unsupported refund stays explicit`, async () => {
    const m = mock([]);
    const r = await make(code, config, m.transport).refund("refund-id");
    assert.equal(r.success, false);
    assert.equal(r.transaction_id, "refund-id");
    assert.ok(r.message.length > 10);
    assert.equal(m.calls.length, 0);
  });
for (const [code, replies, path, field] of [
  ["stripe", [{ status: "succeeded" }], "/refunds", "payment_intent"],
  [
    "paypal",
    [{ access_token: "t" }, { status: "COMPLETED" }],
    "/captures/refund-id/refund",
    "",
  ],
  ["binance_pay", [{ status: "SUCCESS" }], "/v1/refund/order", "prepardId"],
] as const)
  test(`${code}: supported refund wire contract`, async () => {
    const m = mock([...replies]);
    const r = await make(code, config, m.transport, fixed).refund("refund-id");
    assert.equal(r.success, true);
    assert.equal(r.transaction_id, "refund-id");
    assert.ok(new URL(m.calls.at(-1)!.url).pathname.endsWith(path));
    if (code === "stripe")
      assert.equal(
        new URLSearchParams(m.calls[0].body).get(field),
        "refund-id",
      );
    if (code === "binance_pay")
      assert.equal(JSON.parse(m.calls[0].body!)[field], "refund-id");
  });
test("NOWPayments pending and failed states remain false", async () => {
  for (const status of [
    "waiting",
    "confirming",
    "sending",
    "failed",
    "expired",
  ]) {
    const m = mock([{ payment_status: status, order_id: "x" }]);
    const r = await make("nowpayments", config, m.transport).verify({
      payment_id: "p",
    });
    assert.equal(r.success, false);
    assert.ok(r.message.includes(status));
  }
});
test("strict bKash/PortPay initiation statuses", async () => {
  for (const [code, replies] of [
    ["bkash_pwg", [token, { statusCode: 0, bkashURL: "https://bad.test" }]],
    ["portpay", [{ success: "true", payment_url: "https://bad.test" }]],
  ] as const) {
    const m = mock([...replies]);
    assert.equal(
      (await make(code, config, m.transport).pay({ amount: 1 })).success,
      false,
    );
  }
});
test("Rocket legacy initiation text branch", async () => {
  const m = mock(["TRANSACTION_ID: abc 123"]);
  const r = await make("rocket", config, m.transport, fixed).pay({ amount: 1 });
  assert.equal(
    r.redirect_url,
    "https://ecomtest.dutchbanglabank.com/ecomm2/ClientHandler?trans_id=abc%20123",
  );
});
test("Sonali direct browser post fallback", async () => {
  const m = mock([{}]);
  const r = await make("sonalipay", config, m.transport).pay({
    amount: 1,
    transaction_id: "x",
  });
  assert.equal(r.success, false);
  assert.equal((r.raw_response as Data).direct_post_required, true);
  assert.equal(
    (r.raw_response as Data).direct_post_payload.transaction_id,
    "x",
  );
});
test("EPS cannot turn absent provider status into callback success", async () => {
  const m = mock([{ token: "t" }, {}]);
  const r = await make("eps", config, m.transport).verify({
    transaction_id: "x",
    Status: "SUCCESS",
    amount: 999,
  });
  assert.equal(r.success, false);
  assert.equal(r.amount, null);
});
test("QR cannot verify caller status without acquirer", async () => {
  assert.equal(
    (
      await make("bangla_qr", config).verify({
        transaction_id: "x",
        status: "PAID",
      })
    ).success,
    false,
  );
});
test("decimal rounding and config aliases", () => {
  assert.equal(decimal2("1.005"), "1.01");
  assert.equal(decimal2("0.004"), "0.00");
  assert.equal(decimal2("99.999"), "100.00");
  assert.equal(decimal2("1"), "1.00");
  assert.equal(
    loadConfig("eps", {
      EPSUserName: "alias",
      EPS_USERNAME: "primary",
      EPS_SANDBOX: "false",
    }).username,
    "primary",
  );
  assert.equal(loadConfig("eps", { EPSUserName: "alias" }).username, "alias");
  assert.equal(loadConfig("eps", { EPS_SANDBOX: "false" }).sandbox, false);
  assert.equal(normalize("SSL-COMMERZ"), "sslcommerz");
  assert.equal(codes.length, 16);
  assert.throws(() => make("unknown"));
});
test("event dispatch is once per formatted result and listener failure is contained", async () => {
  let events = 0;
  const g = make("bangla_qr", {}, undefined, {
    event: (name, r) => {
      events++;
      assert.equal(name, "PaymentSuccess");
      assert.equal(r.transaction_id, "x");
      throw Error("listener");
    },
  });
  assert.equal((await g.pay({ amount: 1, transaction_id: "x" })).success, true);
  assert.equal(events, 1);
});
const merchant = generateKeyPairSync("rsa", { modulusLength: 2048 }),
  provider = generateKeyPairSync("rsa", { modulusLength: 2048 });
test("Nagad two-step encrypted initiation with runtime compatibility check", async (t) => {
  const privateKey = merchant.privateKey
      .export({ type: "pkcs1", format: "pem" })
      .toString(),
    publicKey = provider.publicKey
      .export({ type: "spki", format: "pem" })
      .toString();
  const sensitive = publicEncrypt(
    { key: merchant.publicKey, padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(
      JSON.stringify({ paymentReferenceId: "ref-1", challenge: "challenge" }),
    ),
  ).toString("base64");
  let supported = true;
  try {
    privateDecrypt(
      { key: merchant.privateKey, padding: constants.RSA_PKCS1_PADDING },
      Buffer.from(sensitive, "base64"),
    );
  } catch {
    supported = false;
  }
  const calls: Request[] = [];
  const g = make(
    "nagad",
    { ...config, private_key: privateKey, public_key: publicKey },
    async (r) => {
      calls.push(r);
      const p = JSON.parse(r.body!);
      if (supported) {
        const decrypted = privateDecrypt(
          { key: provider.privateKey, padding: constants.RSA_PKCS1_PADDING },
          Buffer.from(p.sensitiveData, "base64"),
        );
        assert.equal(
          verifySignature(
            "RSA-SHA256",
            decrypted,
            merchant.publicKey,
            Buffer.from(p.signature, "base64"),
          ),
          true,
        );
        const d = JSON.parse(decrypted.toString());
        assert.equal(d.orderId, "order-1");
        if (calls.length === 2) {
          assert.equal(d.amount, "10.25");
          assert.equal(d.currencyCode, "050");
          assert.equal(d.challenge, "challenge");
        }
      }
      return {
        status: 200,
        body: JSON.stringify(
          calls.length === 1
            ? { sensitiveData: sensitive }
            : { status: "Success", callBackUrl: "https://checkout.test/nagad" },
        ),
      };
    },
    fixed,
  );
  const r = await g.pay({ amount: "10.25", transaction_id: "order-1" });
  if (supported) {
    assert.equal(r.success, true);
    assert.equal(calls.length, 2);
    assert.equal(r.redirect_url, "https://checkout.test/nagad");
  } else {
    assert.equal(r.success, false);
    assert.equal(calls.length, 1);
    t.diagnostic(
      "Nagad full initiation blocked by runtime PKCS1 decryption support; no runtime protection was disabled.",
    );
  }
});
