import type { Config } from "./core.js";

// Presence checks only: credentials are never sent to providers by this check.
// Webhook secrets are not required to initiate checkout; this is not certification.
const required: Record<string, string[]> = {
  bkash_tokenize: ["app_key", "app_secret", "username", "password"],
  bkash_pwg: ["app_key", "app_secret", "username", "password"],
  nagad: ["merchant_id", "private_key", "public_key"],
  rocket: ["merchant_id"],
  upay: ["merchant_id", "merchant_key"],
  sslcommerz: ["store_id", "store_password"],
  aamarpay: ["store_id", "signature_key"],
  surjopay: ["merchant_name", "merchant_password"],
  sonalipay: ["merchant_id"],
  portpay: ["app_key", "secret_key"],
  eps: ["merchant_id", "store_id", "username", "password", "hash_key"],
  stripe: ["secret_key"],
  paypal: ["client_id", "secret"],
  binance_pay: ["api_key", "secret_key"],
  nowpayments: ["api_key"],
  bangla_qr: ["merchant_id", "terminal_id"],
};
export function readiness(code: string, config: Config) {
  const fields = required[code];
  if (!fields) throw new Error("Unknown gateway");
  const missing = fields.filter((key) => !String(config[key] ?? "").trim());
  return { configured: missing.length === 0, missing };
}
