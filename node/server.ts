import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import {
  equal,
  liveTransport,
  type Data,
  type Result,
  type Transport,
} from "./core.js";
import { make, normalize, codes, metadata } from "./registry.js";
import { adminHtml } from "./admin.js";
import { Settings } from "./settings.js";
export interface Options {
  env?: NodeJS.ProcessEnv;
  transport?: Transport;
  settings?: Settings;
}
class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
async function body(
  req: IncomingMessage,
): Promise<{ raw: string; data: Data }> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 262144) throw new HttpError(413, "Request body too large");
    chunks.push(Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return { raw, data: {} };
  const type = req.headers["content-type"]?.split(";")[0];
  let data: Data;
  if (type === "application/json") {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new HttpError(400, "Invalid JSON");
    }
  } else if (type === "application/x-www-form-urlencoded") {
    data = Object.fromEntries(new URLSearchParams(raw));
    for (const [key, value] of Object.entries(data)) {
      const m = key.match(/^credentials\[([a-z_]+)\]$/);
      if (m) {
        data.credentials ??= {};
        data.credentials[m[1]] = value;
        delete data[key];
      }
    }
  } else
    throw new HttpError(
      415,
      "Use application/json or application/x-www-form-urlencoded",
    );
  if (!data || Array.isArray(data) || typeof data !== "object")
    throw new HttpError(400, "Body must be an object");
  return { raw, data };
}
export function createApp(options: Options = {}) {
  const env = options.env ?? process.env,
    settings = options.settings ?? new Settings(env);
  const mode = env.AIDLY_MODE ?? "local";
  if (!["local", "provider"].includes(mode)) throw Error("Invalid AIDLY_MODE");
  const transport = options.transport ?? liveTransport(mode === "provider");
  const prefix =
    "/" +
    (env.PAY_BRIDGE_ADMIN_PREFIX ?? "admin/payment-gateways").replace(
      /^\/+|\/+$/g,
      "",
    );
  const adminEnabled = env.PAY_BRIDGE_ADMIN_ENABLED !== "false";
  const pending = new Map<string, { input: string; result: Promise<Result> }>();
  function auth(req: IncomingMessage, admin = false) {
    const token = env.AIDLY_API_TOKEN;
    if (!token) throw new HttpError(503, "AIDLY_API_TOKEN is not configured");
    let supplied = req.headers.authorization ?? "";
    if (admin && supplied.startsWith("Basic ")) {
      const decoded = Buffer.from(supplied.slice(6), "base64").toString();
      supplied = "Bearer " + decoded.slice(decoded.indexOf(":") + 1);
    }
    if (!equal(supplied, "Bearer " + token))
      throw new HttpError(401, "Authentication required");
  }
  return createServer(async (req, res) => {
    const send = (status: number, data: unknown) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(data));
    };
    try {
      const url = new URL(
          req.url ?? "/",
          env.APP_URL ?? "http://127.0.0.1:3100",
        ),
        path = url.pathname,
        method = req.method ?? "GET";
      if (method === "GET" && path === "/health")
        return send(200, {
          status: "ok",
          service: "aidly-pay",
          gateways: codes.length,
          mode,
        });
      if (method === "GET" && path === "/") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          '<!doctype html><title>aidly-pay</title><h1>aidly-pay</h1><p>Local TypeScript payment gateway service is running.</p><p><a href="/health">Health</a> · <a href="/api/gateways">16 gateways</a> · <a href="' +
            prefix +
            '">Admin settings</a></p><p>Provider calls are disabled in local mode. No payment has been made.</p>',
        );
        return;
      }
      if (method === "GET" && path === "/api/gateways")
        return send(200, {
          success: true,
          gateways: codes.map((code) => ({ code, ...metadata[code] })),
        });
      if (
        adminEnabled &&
        method === "GET" &&
        path === "/api/payment-gateways/active"
      )
        return send(200, {
          success: true,
          gateways: settings
            .publicRows()
            .filter((r) => r.is_active)
            .map(({ code, name, category, is_default, is_sandbox }) => ({
              code,
              name,
              category,
              is_default,
              is_sandbox,
            })),
        });
      if (
        adminEnabled &&
        (path === prefix ||
          path === prefix + "/" ||
          path.startsWith(prefix + "/"))
      ) {
        try {
          auth(req, true);
        } catch (e) {
          if (e instanceof HttpError && e.status === 401)
            res.setHeader(
              "WWW-Authenticate",
              'Basic realm="aidly-pay", charset="UTF-8"',
            );
          throw e;
        }
        if (method === "GET" && (path === prefix || path === prefix + "/")) {
          if (req.headers.accept?.includes("application/json"))
            return send(200, {
              success: true,
              gateways: settings.publicRows(),
            });
          res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "Content-Security-Policy":
              "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
          });
          const saved = url.searchParams.get("saved");
          res.end(
            adminHtml(
              settings,
              prefix,
              saved && codes.includes(saved)
                ? {
                    feedback: {
                      code: saved,
                      message: `Changes saved for ${metadata[saved].name}.`,
                    },
                  }
                : {},
            ),
          );
          return;
        }
        if (method === "POST") {
          if (!req.headers.authorization?.startsWith("Bearer ")) {
            if (
              req.headers.origin !==
              new URL(env.APP_URL ?? "http://127.0.0.1:3100").origin
            )
              throw new HttpError(403, "Invalid request origin");
          }
          const [code, action = "update", ...extra] = path
            .slice(prefix.length + 1)
            .split("/");
          if (
            !codes.includes(code) ||
            extra.length ||
            !["update", "toggle", "default"].includes(action)
          )
            throw new HttpError(404, "Unknown settings route");
          const { data } = await body(req);
          let result: Data;
          try {
            result = settings.update(code, action, data);
          } catch {
            if (req.headers.accept?.includes("application/json"))
              throw new HttpError(500, "Settings could not be saved");
            res.writeHead(500, {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
              "Content-Security-Policy":
                "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
            });
            res.end(
              adminHtml(settings, prefix, {
                feedback: {
                  code,
                  error: true,
                  message:
                    "Changes could not be saved. Your saved settings are unchanged. Re-enter your edits and try again.",
                },
              }),
            );
            return;
          }
          if (req.headers.accept?.includes("application/json"))
            return send(200, result);
          res.writeHead(302, {
            Location: `${prefix}?saved=${encodeURIComponent(code)}#${encodeURIComponent(code)}`,
          });
          res.end();
          return;
        }
        throw new HttpError(404, "Unknown settings route");
      }
      const api = path.match(/^\/api\/payments\/([^/]+)\/(pay|verify|refund)$/),
        callback = path.match(
          /^\/payment\/([^/]+)\/(success|callback|return|webhook|ipn|fail|cancel)$/,
        );
      if (!api && !callback) throw new HttpError(404, "Route not found");
      if (api && method !== "POST") throw new HttpError(405, "Use POST");
      if (callback && !["GET", "POST"].includes(method))
        throw new HttpError(405, "Use GET or POST");
      const code = normalize((api ?? callback)![1]);
      if (!codes.includes(code)) throw new HttpError(404, "Unknown gateway");
      const action = (api ?? callback)![2];
      if (api) auth(req);
      if (["webhook", "ipn"].includes(action) && method !== "POST")
        throw new HttpError(405, "Use POST");
      const parsed = await body(req),
        data = { ...Object.fromEntries(url.searchParams), ...parsed.data };
      if (["fail", "cancel"].includes(action)) {
        res.writeHead(302, { Location: "/" });
        res.end();
        return;
      }
      if (api && action === "pay") {
        if (
          !["number", "string"].includes(typeof data.amount) ||
          !/^\d+(\.\d+)?$/.test(String(data.amount)) ||
          !Number.isFinite(Number(data.amount)) ||
          Number(data.amount) <= 0 ||
          Number(data.amount) > 1e12
        )
          throw new HttpError(
            400,
            "amount must be a positive decimal no greater than 1e12",
          );
        if (
          data.currency !== undefined &&
          (typeof data.currency !== "string" ||
            !/^[A-Za-z0-9]{3,10}$/.test(data.currency))
        )
          throw new HttpError(400, "Invalid currency");
        if (
          data.transaction_id !== undefined &&
          (typeof data.transaction_id !== "string" ||
            !data.transaction_id.trim() ||
            data.transaction_id.length > 128)
        )
          throw new HttpError(400, "Invalid transaction_id");
        if (data.extra_payload !== undefined)
          throw new HttpError(
            400,
            "extra_payload is available only through the trusted library API",
          );
      }
      if (
        action === "refund" &&
        (typeof data.transaction_id !== "string" || !data.transaction_id.trim())
      )
        throw new HttpError(400, "transaction_id is required");
      if (
        mode === "local" &&
        !options.transport &&
        !(
          action === "pay" &&
          code === "bangla_qr" &&
          !settings.config(code).api_url
        )
      )
        throw new HttpError(
          503,
          "Provider flows require configured credentials and AIDLY_MODE=provider",
        );
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers))
        if (typeof v === "string") headers[k] = v;
      const gateway = make(code, settings.config(code), transport, {
        headers,
        rawBody: parsed.raw,
        ip: req.socket.remoteAddress ?? "127.0.0.1",
      });
      const run = () =>
        action === "pay"
          ? gateway.pay(data)
          : action === "refund"
            ? gateway.refund(data.transaction_id)
            : ["webhook", "ipn"].includes(action)
              ? gateway.webhook(data)
              : gateway.verify(data);
      let result: Result;
      if (api && ["pay", "refund"].includes(action)) {
        const key = req.headers["idempotency-key"];
        if (typeof key !== "string" || !key || key.length > 128)
          throw new HttpError(
            400,
            "Idempotency-Key header is required (1–128 characters)",
          );
        const scoped = code + ":" + action + ":" + key,
          input = JSON.stringify(data);
        const old = pending.get(scoped);
        if (old && old.input !== input)
          throw new HttpError(
            409,
            "Idempotency key was used with different input",
          );
        if (!old) {
          if (pending.size >= 10000)
            throw new HttpError(503, "Local idempotency capacity reached");
          const promise = run();
          pending.set(scoped, { input, result: promise });
          result = await promise;
        } else result = await old.result;
      } else result = await run();
      if (["webhook", "ipn"].includes(action))
        return send(
          result.success ? 200 : 400,
          result.success
            ? { message: "Processed successfully" }
            : { message: "Invalid Webhook Signature or Status" },
        );
      return send(200, result);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      send(status, {
        error: e instanceof HttpError ? e.message : "Internal server error",
      });
    }
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const host = process.env.HOST ?? "127.0.0.1",
    port = Number(process.env.PORT ?? 3100);
  const app = createApp({
    settings: new Settings(process.env, resolve(".runtime/settings.json")),
  });
  app.listen(port, host, () =>
    console.log(`aidly-pay listening at http://${host}:${port}`),
  );
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => app.close(() => process.exit(0)));
}
