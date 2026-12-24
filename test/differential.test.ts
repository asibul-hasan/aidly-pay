import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { make, codes } from "../node/registry.js";
import type { Data, Request } from "../node/core.js";
import { config, payFixtures, verification, fixed } from "./fixtures.js";
const php = process.env.PHP_BINARY ?? resolve(".runtime/php/usr/bin/php8.5");
const available = existsSync(php);
function reference(
  code: string,
  method: string,
  data: Data | string,
  replies: unknown[],
  extra: Data = {},
) {
  const r = spawnSync(php, ["-n", resolve("test/php-reference.php")], {
    input: JSON.stringify({
      code,
      method,
      data,
      replies,
      config: { ...config, ...extra },
    }),
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
function normalized(request: Request) {
  const headers = Object.fromEntries(
    Object.entries(request.headers).map(([k, v]) => [k.toLowerCase(), v]),
  );
  for (const k of [
    "binancepay-timestamp",
    "binancepay-nonce",
    "binancepay-signature",
  ])
    delete headers[k];
  let body: any = request.body;
  if (body && headers["content-type"] === "application/json")
    body = JSON.parse(body);
  if (
    body !== undefined &&
    headers["content-type"] === "application/x-www-form-urlencoded"
  )
    body = Object.fromEntries(new URLSearchParams(body));
  if (body && typeof body === "object") {
    if ("transactionDate" in body) body.transactionDate = "<time>";
    if ("date" in body) body.date = "<date>";
    if ("CustomerOrderId" in body) body.CustomerOrderId = "<generated-order>";
  }
  // Guzzle's default JSON content type is materialized by the fixture transport.
  return { method: request.method, url: request.url, headers, body };
}
for (const [code, f] of Object.entries(payFixtures))
  test(
    `PHP differential ${code}: initiation result and complete request`,
    { skip: !available },
    async () => {
      const data = {
          amount: "10.25",
          currency: "BDT",
          transaction_id: "order-1",
        },
        replies = [...f.replies],
        calls: Request[] = [];
      const actual = await make(
        code,
        config,
        async (r) => {
          calls.push(r);
          const next = replies.shift();
          return {
            status: 200,
            body: typeof next === "string" ? next : JSON.stringify(next),
          };
        },
        fixed,
      ).pay(data);
      const expected = reference(code, "pay", data, f.replies);
      assert.deepEqual(actual, expected.result);
      assert.deepEqual(calls.map(normalized), expected.calls.map(normalized));
    },
  );
for (const [code, f] of Object.entries(verification))
  test(
    `PHP differential ${code}: verification result and complete request`,
    { skip: !available },
    async () => {
      const replies = [...f.replies],
        calls: Request[] = [];
      const extra = { verify_url: "https://bank.test/verify" };
      const actual = await make(
        code,
        { ...config, ...extra },
        async (r) => {
          calls.push(r);
          const next = replies.shift();
          return {
            status: 200,
            body: typeof next === "string" ? next : JSON.stringify(next),
          };
        },
        fixed,
      ).verify(f.input);
      const expected = reference(code, "verify", f.input, f.replies, extra);
      assert.deepEqual(actual, expected.result);
      assert.deepEqual(calls.map(normalized), expected.calls.map(normalized));
    },
  );
for (const code of codes.filter(
  (c) => !["stripe", "paypal", "binance_pay"].includes(c),
))
  test(
    `PHP differential ${code}: unsupported refund response`,
    { skip: !available },
    async () => {
      assert.deepEqual(
        await make(code).refund("x"),
        reference(code, "refund", "x", []).result,
      );
    },
  );
test(
  "PHP differential Bangla QR: full EMV payload, image and response",
  { skip: !available },
  async () => {
    const data = { amount: "10.25", transaction_id: "order-1" };
    assert.deepEqual(
      await make("bangla_qr", config).pay(data),
      reference("bangla_qr", "pay", data, []).result,
    );
  },
);
for (const [code, f] of Object.entries(payFixtures))
  test(
    `PHP differential ${code}: unsuccessful initiation mapping`,
    { skip: !available },
    async () => {
      const data = { amount: "10.25", transaction_id: "order-1" },
        replies = [...f.replies.slice(0, -1), { status: "DECLINED" }],
        queue = [...replies];
      const actual = await make(
        code,
        config,
        async () => ({ status: 200, body: JSON.stringify(queue.shift()) }),
        fixed,
      ).pay(data);
      assert.deepEqual(actual, reference(code, "pay", data, replies).result);
    },
  );
for (const [code, f] of Object.entries(verification))
  test(
    `PHP differential ${code}: unsuccessful verification mapping`,
    { skip: !available },
    async () => {
      const replies = [...f.replies.slice(0, -1), { status: "DECLINED" }],
        queue = [...replies],
        extra = { verify_url: "https://bank.test/verify" };
      const actual = await make(
        code,
        { ...config, ...extra },
        async () => ({ status: 200, body: JSON.stringify(queue.shift()) }),
        fixed,
      ).verify(f.input);
      assert.deepEqual(
        actual,
        reference(code, "verify", f.input, replies, extra).result,
      );
    },
  );
for (const code of codes)
  test(
    `PHP differential ${code}: missing verification fields`,
    { skip: !available },
    async () =>
      assert.deepEqual(
        await make(code, config).verify({}),
        reference(code, "verify", {}, []).result,
      ),
  );
for (const [code, replies] of Object.entries({
  stripe: [{ status: "succeeded" }],
  paypal: [{ access_token: "t" }, { status: "COMPLETED" }],
  binance_pay: [{ status: "SUCCESS" }],
}))
  test(
    `PHP differential ${code}: supported refund result`,
    { skip: !available },
    async () => {
      const queue = [...replies];
      const actual = await make(
        code,
        config,
        async () => ({ status: 200, body: JSON.stringify(queue.shift()) }),
        fixed,
      ).refund("x");
      assert.deepEqual(actual, reference(code, "refund", "x", replies).result);
    },
  );

test(
  "PHP differential Nagad: two-step encrypted initiation and complete response",
  { skip: !available },
  async () => {
    const { generateKeyPairSync, publicEncrypt, privateDecrypt, constants } =
      await import("node:crypto");
    const merchant = generateKeyPairSync("rsa", { modulusLength: 2048 }),
      provider = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const extra = {
      private_key: merchant.privateKey
        .export({ type: "pkcs1", format: "pem" })
        .toString(),
      public_key: provider.publicKey
        .export({ type: "spki", format: "pem" })
        .toString(),
    };
    const sensitiveData = publicEncrypt(
      { key: merchant.publicKey, padding: constants.RSA_PKCS1_PADDING },
      Buffer.from(
        JSON.stringify({
          paymentReferenceId: "reference-1",
          challenge: "provider-challenge",
        }),
      ),
    ).toString("base64");
    const replies = [
        { sensitiveData },
        { status: "Success", callBackUrl: "https://checkout.test/nagad" },
      ],
      queue = [...replies],
      calls: Request[] = [];
    const data = { amount: "10.25", transaction_id: "order-1" };
    const actual = await make(
      "nagad",
      { ...config, ...extra },
      async (r) => {
        calls.push(r);
        return { status: 200, body: JSON.stringify(queue.shift()) };
      },
      fixed,
    ).pay(data);
    const expected = reference("nagad", "pay", data, replies, extra);
    assert.equal(actual.success, true);
    assert.deepEqual(actual, expected.result);
    assert.equal(calls.length, 2);
    assert.equal(expected.calls.length, 2);
    const decrypt = (r: Request) =>
      JSON.parse(
        privateDecrypt(
          { key: provider.privateKey, padding: constants.RSA_PKCS1_PADDING },
          Buffer.from(JSON.parse(r.body!).sensitiveData, "base64"),
        ).toString(),
      );
    assert.deepEqual(decrypt(calls[1]), decrypt(expected.calls[1]));
    for (let i = 0; i < 2; i++) {
      assert.equal(calls[i].url, expected.calls[i].url);
      assert.equal(calls[i].method, expected.calls[i].method);
      assert.deepEqual(calls[i].headers, expected.calls[i].headers);
    }
  },
);
