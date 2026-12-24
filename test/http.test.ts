import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHmac } from "node:crypto";
import { createApp } from "../node/server.js";
import { Settings } from "../node/settings.js";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Transport } from "../node/core.js";
async function server(transport?: Transport, extra: NodeJS.ProcessEnv = {}) {
  const env = {
    AIDLY_API_TOKEN: "fixture-api-token",
    AIDLY_MODE: "local",
    ...extra,
  };
  const app = createApp({ env, transport });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const address = app.address();
  assert.ok(address && typeof address !== "string");
  return {
    url: "http://127.0.0.1:" + address.port,
    close: () =>
      new Promise<void>((resolve, reject) =>
        app.close((e) => (e ? reject(e) : resolve())),
      ),
  };
}
const headers = {
  Authorization: "Bearer fixture-api-token",
  "Content-Type": "application/json",
  "Idempotency-Key": "fixture-key",
};
test("HTTP health, registry, auth, unknown routes and input validation", async () => {
  const s = await server();
  try {
    assert.equal((await (await fetch(s.url + "/health")).json()).gateways, 16);
    assert.equal(
      (await (await fetch(s.url + "/api/gateways")).json()).gateways.length,
      16,
    );
    assert.equal((await fetch(s.url + "/nope")).status, 404);
    assert.equal(
      (
        await fetch(s.url + "/api/payments/bangla_qr/pay", {
          method: "POST",
          body: "{}",
        })
      ).status,
      401,
    );
    for (const amount of [-1, 0, "NaN", {}, "1e3", "", 1e13])
      assert.equal(
        (
          await fetch(s.url + "/api/payments/bangla_qr/pay", {
            method: "POST",
            headers,
            body: JSON.stringify({ amount }),
          })
        ).status,
        400,
      );
    assert.equal(
      (
        await fetch(s.url + "/api/payments/bangla_qr/pay", {
          method: "POST",
          headers,
          body: "broken",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await fetch(s.url + "/api/payments/bangla_qr/pay", {
          method: "POST",
          headers,
          body: "[" + " ".repeat(270000) + "]",
        })
      ).status,
      413,
    );
    assert.equal(
      (
        await fetch(s.url + "/api/payments/stripe/verify", {
          method: "POST",
          headers,
          body: '{"session_id":"x"}',
        })
      ).status,
      503,
    );
    assert.equal(
      (
        await fetch(s.url + "/api/payments/bangla_qr/pay", {
          method: "POST",
          headers: { ...headers, "Idempotency-Key": "" },
          body: '{"amount":1}',
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await fetch(s.url + "/api/payments/bangla_qr/pay", {
          method: "POST",
          headers,
          body: '{"amount":1}',
        })
      ).status,
      200,
    );
  } finally {
    await s.close();
  }
});
test("HTTP mocked creation coalesces concurrent requests, replays and rejects changed input", async () => {
  let calls = 0;
  const s = await server(async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 20));
    return { status: 200, body: '{"url":"https://checkout.test/session"}' };
  });
  try {
    const request = () =>
      fetch(s.url + "/api/payments/stripe/pay", {
        method: "POST",
        headers,
        body: '{"amount":"12.50","transaction_id":"order-1"}',
      });
    const responses = await Promise.all([request(), request(), request()]);
    const values = await Promise.all(responses.map((r) => r.json()));
    assert.equal(calls, 1);
    assert.equal(values[0].redirect_url, "https://checkout.test/session");
    assert.deepEqual(values[0], values[1]);
    assert.equal((await request()).status, 200);
    assert.equal(calls, 1);
    assert.equal(
      (
        await fetch(s.url + "/api/payments/stripe/pay", {
          method: "POST",
          headers,
          body: '{"amount":99}',
        })
      ).status,
      409,
    );
  } finally {
    await s.close();
  }
});
test("HTTP raw webhook bytes and unsigned callback rejection", async () => {
  const secret = "fixture-webhook";
  const s = await server(
    async () => {
      throw Error("unexpected provider request");
    },
    { STRIPE_WEBHOOK_SECRET: secret },
  );
  try {
    const raw =
      '{ "type": "checkout.session.completed", "data": {"object":{"client_reference_id":"order-1","payment_status":"paid","amount_total":100}} }';
    const t = Math.floor(Date.now() / 1000),
      sig = createHmac("sha256", secret)
        .update(t + "." + raw)
        .digest("hex");
    let response = await fetch(s.url + "/payment/stripe/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "stripe-signature": `t=${t},v1=${sig}`,
      },
      body: raw,
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      message: "Processed successfully",
    });
    response = await fetch(s.url + "/payment/stripe/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: raw,
    });
    assert.equal(response.status, 400);
  } finally {
    await s.close();
  }
});
test("HTTP callback query and form mapping, aliases and refund route", async () => {
  let calls = 0;
  const s = await server(async (req) => {
    calls++;
    return {
      status: 200,
      body: req.url.endsWith("/refunds")
        ? '\{"status":"succeeded"}'
        : '{"payment_status":"paid","client_reference_id":"order-1","amount_total":1000,"currency":"usd"}',
    };
  });
  try {
    const get = await fetch(
      s.url + "/payment/stripe/success?session_id=session-1",
    );
    assert.equal(get.status, 200);
    assert.equal((await get.json()).amount, 10);
    const post = await fetch(s.url + "/payment/stripe/callback", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "session_id=session-1",
    });
    assert.equal((await post.json()).success, true);
    const refund = await fetch(s.url + "/api/payments/stripe/refund", {
      method: "POST",
      headers,
      body: '{"transaction_id":"pi1"}',
    });
    assert.equal((await refund.json()).success, true);
    assert.equal(calls, 3);
    assert.equal(
      (await fetch(s.url + "/payment/binance/cancel", { redirect: "manual" }))
        .status,
      302,
    );
    assert.equal(
      (await fetch(s.url + "/payment/banglaqr/cancel", { redirect: "manual" }))
        .status,
      302,
    );
  } finally {
    await s.close();
  }
});
test("admin routes preserve active/default behavior and never expose credentials", async () => {
  const s = await server();
  try {
    assert.equal((await fetch(s.url + "/admin/payment-gateways")).status, 401);
    const adminHeaders = { ...headers, Accept: "application/json" };
    let r = await fetch(s.url + "/admin/payment-gateways/stripe/default", {
      method: "POST",
      headers: adminHeaders,
      body: "{}",
    });
    assert.equal(r.status, 200);
    const active = await (
      await fetch(s.url + "/api/payment-gateways/active")
    ).json();
    assert.equal(active.gateways.length, 1);
    assert.equal(active.gateways[0].code, "stripe");
    assert.equal(active.gateways[0].is_default, true);
    r = await fetch(s.url + "/admin/payment-gateways/stripe/toggle", {
      method: "POST",
      headers: adminHeaders,
      body: "{}",
    });
    assert.equal((await r.json()).is_active, false);
    const all = await (
      await fetch(s.url + "/admin/payment-gateways", { headers: adminHeaders })
    ).json();
    assert.equal(all.gateways.length, 16);
    assert.ok(!JSON.stringify(all).includes("credentials"));
  } finally {
    await s.close();
  }
});
test("settings encrypted persistence and blank password retention", () => {
  const directory = mkdtempSync(join(tmpdir(), "aidly-settings-"));
  try {
    const path = join(directory, "settings.json"),
      env = { AIDLY_SETTINGS_KEY: "a".repeat(64) },
      settings = new Settings(env, path);
    settings.update("stripe", "update", {
      is_active: true,
      is_sandbox: true,
      credentials: { secret_key: "fixture-secret" },
    });
    assert.ok(!readFileSync(path, "utf8").includes("fixture-secret"));
    const restored = new Settings(env, path);
    assert.equal(restored.config("stripe").secret_key, "fixture-secret");
    restored.update("stripe", "update", {
      is_active: true,
      is_sandbox: true,
      credentials: { secret_key: "" },
    });
    assert.equal(restored.config("stripe").secret_key, "fixture-secret");
    const noKey = new Settings();
    assert.throws(() =>
      noKey.update("stripe", "update", {
        credentials: { secret_key: "fixture-secret" },
      }),
    );
    assert.equal(
      noKey.rows.find((r) => r.code === "stripe")!.credentials,
      undefined,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("admin form retains callback defaults and has explicit default-unset input", async () => {
  const s = await server();
  try {
    const response = await fetch(s.url + "/admin/payment-gateways", {
      headers: { Authorization: headers.Authorization },
    });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes('value="/payment/stripe/success"'));
    assert.ok(html.includes('type="hidden" name="is_default" value="0"'));
    assert.ok(!html.includes("fixture-api-token"));
  } finally {
    await s.close();
  }
});
