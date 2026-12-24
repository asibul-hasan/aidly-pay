import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../node/server.js";
import { Settings } from "../node/settings.js";
import { readiness } from "../node/readiness.js";
import { adminHtml } from "../node/admin.js";
import { codes } from "../node/registry.js";
import { mapping } from "../node/config.js";

const token = "admin-test-token";
const env = {
  AIDLY_API_TOKEN: token,
  AIDLY_SETTINGS_KEY: "b".repeat(64),
  APP_URL: "http://127.0.0.1:3100",
};
async function app(settings: Settings) {
  const server = createApp({ env, settings });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}
const headers = {
  Authorization: "Basic " + Buffer.from("aidly:" + token).toString("base64"),
  Origin: env.APP_URL,
  "Content-Type": "application/x-www-form-urlencoded",
};

test("all 16 gateways distinguish missing credentials from configuration presence", () => {
  for (const code of codes) {
    assert.equal(readiness(code, {}).configured, false, code);
    const config = Object.fromEntries(
      Object.keys(mapping[code]).map((key) => [key, "fixture"]),
    );
    assert.equal(readiness(code, config).configured, true, code);
  }
  assert.deepEqual(readiness("stripe", { secret_key: "   " }).missing, [
    "secret_key",
  ]);
  const settings = new Settings(env);
  settings.update("stripe", "update", {
    is_active: true,
    is_sandbox: true,
    credentials: { secret_key: "private-fixture" },
  });
  assert.equal(readiness("stripe", settings.config("stripe")).configured, true);
  const html = adminHtml(settings, "/admin/payment-gateways");
  assert.ok(html.includes("Configured"));
  assert.ok(html.includes("Provider access has not been tested."));
  assert.ok(html.includes("Needs credentials"));
  assert.ok(!html.includes("private-fixture"));
  assert.ok(!html.includes("admin-test-token"));
});

test("disabling a default clears it through both form and legacy API", () => {
  const settings = new Settings(env);
  assert.equal(
    settings.publicRows().some((row) => row.is_default && !row.is_active),
    false,
  );
  for (const action of ["toggle", "update"]) {
    settings.update("stripe", "default", {});
    settings.update("stripe", action, {
      is_active: false,
      is_default: true,
      is_sandbox: true,
    });
    const row = settings.publicRows().find((row) => row.code === "stripe")!;
    assert.equal(row.is_active, false);
    assert.equal(row.is_default, false);
  }
  settings.update("stripe", "update", { is_active: true, is_default: true });
  settings.update("paypal", "update", { is_active: true, is_default: true });
  assert.deepEqual(
    settings
      .publicRows()
      .filter((row) => row.is_default)
      .map((row) => row.code),
    ["paypal"],
  );
});

test("loading old inactive defaults repairs inconsistent display", () => {
  const directory = mkdtempSync(join(tmpdir(), "aidly-admin-"));
  try {
    const rows = new Settings(env).publicRows();
    rows[0].is_default = true;
    rows[0].is_active = false;
    const path = join(directory, "settings.json");
    writeFileSync(path, JSON.stringify(rows));
    assert.equal(new Settings(env, path).publicRows()[0].is_default, false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("one save form per gateway, visible mobile environment and readable placeholder", () => {
  const html = adminHtml(new Settings(env), "/admin/payment-gateways");
  assert.equal((html.match(/<form /g) ?? []).length, 16);
  assert.equal((html.match(/Save changes/g) ?? []).length, 16);
  assert.ok(!html.includes('/toggle"'));
  assert.ok(!html.includes('/default"'));
  assert.ok(!/\.environment\s*\{[^}]*display\s*:\s*none/.test(html));
  assert.equal((html.match(/badge environment/g) ?? []).length, 16);
  const color = html.match(
    /\.field textarea::placeholder\{color:#([0-9a-f]{6})/i,
  )![1];
  const rgb = color
    .match(/../g)!
    .map((value) => parseInt(value, 16) / 255)
    .map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  const contrast =
    1.05 / (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 + 0.05);
  assert.ok(contrast >= 4.5, `placeholder contrast ${contrast}`);
});

test("browser save shows confirmation, reopens gateway and preserves edits together", async () => {
  const settings = new Settings(env),
    server = await app(settings);
  try {
    const response = await fetch(
      server.url + "/admin/payment-gateways/stripe",
      {
        method: "POST",
        headers,
        redirect: "manual",
        body: new URLSearchParams({
          is_active: "on",
          is_sandbox: "on",
          is_default: "on",
          "credentials[secret_key]": "private-fixture",
          "credentials[success_url]": "/payment/stripe/success",
        }),
      },
    );
    assert.equal(response.status, 302);
    assert.equal(
      response.headers.get("location"),
      "/admin/payment-gateways?saved=stripe#stripe",
    );
    const page = await fetch(server.url + response.headers.get("location"), {
      headers: { Authorization: headers.Authorization },
    });
    const html = await page.text();
    assert.ok(html.includes('role="status">Changes saved for Stripe.'));
    assert.ok(html.includes('id="stripe" open'));
    assert.equal((html.match(/<details[^>]* open/g) ?? []).length, 1);
    assert.ok(!html.includes("private-fixture"));
    const row = settings.publicRows().find((row) => row.code === "stripe")!;
    assert.equal(row.is_default, true);
    assert.equal(row.is_active, true);
    assert.equal(settings.config("stripe").secret_key, "private-fixture");
    // Unchecking Enable wins even when Default is still checked.
    const disabled = await fetch(
      server.url + "/admin/payment-gateways/stripe",
      {
        method: "POST",
        headers,
        redirect: "manual",
        body: "is_sandbox=on&is_default=on&credentials%5Bsecret_key%5D=",
      },
    );
    assert.equal(disabled.status, 302);
    assert.equal(
      settings.publicRows().find((row) => row.code === "stripe")!.is_default,
      false,
    );
    assert.equal(settings.config("stripe").secret_key, "private-fixture");
  } finally {
    await server.close();
  }
});

test("failed save returns readable feedback, reopens row and retains saved settings", async () => {
  const settings = new Settings({}),
    server = await app(settings);
  const before = settings.publicRows();
  try {
    const response = await fetch(
      server.url + "/admin/payment-gateways/stripe",
      {
        method: "POST",
        headers,
        body: "is_active=on&credentials%5Bsecret_key%5D=private-failure-fixture",
      },
    );
    assert.equal(response.status, 500);
    const html = await response.text();
    assert.ok(html.includes('role="alert"'));
    assert.ok(html.includes("Changes could not be saved."));
    assert.ok(html.includes('id="stripe" open'));
    assert.ok(!html.includes("private-failure-fixture"));
    assert.deepEqual(settings.publicRows(), before);
  } finally {
    await server.close();
  }
});
