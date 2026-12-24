import {
  randomUUID,
  randomBytes,
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
// Provider wire objects are heterogeneous. Validate at the HTTP boundary and test
// every adapter mapping; do not expose this dynamic wire type as an order model.
export type Data = Record<string, any>;
export type Config = Record<string, string | boolean>;
export interface Result {
  success: boolean;
  message: string;
  transaction_id: string | null;
  redirect_url: string | null;
  amount: number | null;
  currency: string | null;
  raw_response: Data | Data[];
  qr_payload?: string;
  qr_image_url?: string;
}
export interface Request {
  method: "GET" | "POST";
  url: string;
  headers: Record<string, string>;
  body?: string;
}
export interface Reply {
  status: number;
  body: string;
}
export type Transport = (request: Request) => Promise<Reply>;
export interface Context {
  headers?: Record<string, string>;
  rawBody?: string;
  ip?: string;
  now?: () => Date;
  uuid?: () => string;
  nonce?: () => string;
  event?: (name: "PaymentSuccess" | "PaymentFailed", result: Result) => void;
}
export interface Gateway {
  pay(data: Data): Promise<Result>;
  verify(data: Data): Promise<Result>;
  refund(id: string): Promise<Result>;
  webhook(data: Data): Promise<Result>;
}
export const number = (value: unknown): number | null =>
  value == null ? null : Number(value);
export const lower = (v: unknown): string => String(v ?? "").toLowerCase();
export const upper = (v: unknown): string => String(v ?? "").toUpperCase();
export const hash = (algorithm: string, text: string) =>
  createHash(algorithm).update(text).digest("hex");
export const hmac = (
  algorithm: string,
  text: string,
  key: string,
  encoding: "hex" | "base64" = "hex",
) => createHmac(algorithm, key).update(text).digest(encoding);
export const equal = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
export function phpJson(value: unknown, escapeSlashes = false): string {
  let text = JSON.stringify(value).replace(
    /[\u0080-\uffff]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
  return escapeSlashes ? text.replace(/\//g, "\\/") : text;
}
export const sortedJson = (data: Data) =>
  phpJson(
    Object.fromEntries(
      Object.keys(data)
        .sort()
        .map((k) => [k, data[k]]),
    ),
  );
export function form(data: Data): string {
  const out = new URLSearchParams();
  const walk = (v: any, k: string): void => {
    if (v == null) return;
    if (typeof v === "object") {
      for (const key of Object.keys(v)) walk(v[key], `${k}[${key}]`);
    } else out.append(k, String(v));
  };
  for (const k of Object.keys(data)) walk(data[k], k);
  return out.toString();
}
export function decimal2(value: unknown): string {
  const s = String(value);
  if (!/^\d+(\.\d+)?$/.test(s))
    throw new Error("Amount must be a positive decimal");
  const [whole, fraction = ""] = s.split(".");
  let cents = BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (Number(fraction[2] ?? 0) >= 5) cents++;
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}
export function liveTransport(enabled = false): Transport {
  return async (req) => {
    if (!enabled)
      throw new Error("Provider network calls are disabled in local mode");
    const url = new URL(req.url);
    if (url.protocol !== "https:")
      throw new Error("Provider URL must use HTTPS");
    const res = await fetch(url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    return { status: res.status, body: await res.text() };
  };
}
export abstract class Base implements Gateway {
  constructor(
    readonly config: Config = {},
    readonly transport: Transport = liveTransport(),
    readonly context: Context = {},
  ) {}
  c(key: string, fallback = ""): string {
    return String(this.config[key] ?? fallback);
  }
  get sandbox(): boolean {
    return this.config.sandbox === true;
  }
  id(): string {
    return this.context.uuid?.() ?? randomUUID();
  }
  now(): Date {
    return this.context.now?.() ?? new Date();
  }
  nonce(): string {
    return this.context.nonce?.() ?? randomBytes(16).toString("hex");
  }
  ip(): string {
    return this.context.ip ?? "127.0.0.1";
  }
  url(path: string): string {
    return path
      ? new URL(path, this.c("app_url", "http://127.0.0.1:3100")).toString()
      : "";
  }
  callback(key: string, path: string): string {
    return this.url(this.c(key, path));
  }
  header(key: string): string {
    return this.context.headers?.[key.toLowerCase()] ?? "";
  }
  result(
    success: boolean,
    message: string,
    id: string | null = null,
    redirect: string | null = null,
    raw: Data | Data[] = [],
    amount: number | null = null,
    currency: string | null = null,
  ): Result {
    const r = {
      success,
      message,
      transaction_id: id,
      redirect_url: redirect,
      amount,
      currency,
      raw_response: raw,
    };
    if (id) {
      try {
        this.context.event?.(success ? "PaymentSuccess" : "PaymentFailed", r);
      } catch {}
    }
    return r;
  }
  async safe(
    fn: () => Promise<Result>,
    id: string | null = null,
  ): Promise<Result> {
    try {
      return await fn();
    } catch {
      return this.result(false, "Payment gateway request failed", id);
    }
  }
  async request(
    method: "GET" | "POST",
    url: string,
    data?: Data | string,
    headers: Record<string, string> = {},
    encoding: "json" | "form" | "raw" = "json",
  ): Promise<Reply> {
    let body: string | undefined;
    const h = { ...headers };
    if (data !== undefined) {
      if (encoding === "json") {
        body = phpJson(data);
        h["Content-Type"] ??= "application/json";
      } else if (encoding === "form") {
        body = form(data as Data);
        h["Content-Type"] ??= "application/x-www-form-urlencoded";
      } else body = data as string;
    }
    const reply = await this.transport({
      method,
      url,
      headers: h,
      ...(body === undefined ? {} : { body }),
    });
    if (reply.status >= 400) throw new Error("Upstream request failed");
    return reply;
  }
  async json(
    method: "GET" | "POST",
    url: string,
    data?: Data | string,
    headers: Record<string, string> = {},
    encoding: "json" | "form" | "raw" = "json",
  ): Promise<any> {
    const r = await this.request(method, url, data, headers, encoding);
    const parsed = JSON.parse(r.body);
    if (parsed === null || typeof parsed !== "object")
      throw new Error("Invalid provider response");
    return parsed;
  }
  abstract pay(data: Data): Promise<Result>;
  abstract verify(data: Data): Promise<Result>;
  abstract refund(id: string): Promise<Result>;
  abstract webhook(data: Data): Promise<Result>;
}
