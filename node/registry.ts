import {
  Base,
  type Config,
  type Context,
  type Transport,
  type Gateway,
} from "./core.js";
import { Bkash } from "./gateways/bkash.js";
import {
  SSLCommerz,
  AamarPay,
  SurjoPay,
  PortPay,
} from "./gateways/aggregators.js";
import { Rocket, Upay, SonaliPay } from "./gateways/banks.js";
import { Stripe, PayPal } from "./gateways/international.js";
import { BinancePay, NowPayments } from "./gateways/crypto.js";
import { Nagad } from "./gateways/nagad.js";
import { BanglaQr } from "./gateways/qr.js";
import { Eps } from "./gateways/eps.js";
export const metadata: Record<string, { name: string; category: string }> = {
  bkash_tokenize: { name: "bKash (Tokenized)", category: "MFS" },
  bkash_pwg: { name: "bKash (PWG / Checkout URL)", category: "MFS" },
  nagad: { name: "Nagad", category: "MFS" },
  rocket: { name: "Rocket", category: "MFS" },
  upay: { name: "Upay", category: "MFS" },
  sslcommerz: { name: "SSLCommerz", category: "Aggregators" },
  aamarpay: { name: "AamarPay", category: "Aggregators" },
  surjopay: { name: "SurjoPay", category: "Aggregators" },
  sonalipay: { name: "Sonali Pay", category: "Banks" },
  portpay: { name: "PortPay", category: "Aggregators" },
  eps: { name: "Easy Payment System (EPS)", category: "Banks" },
  stripe: { name: "Stripe", category: "International Cards" },
  paypal: { name: "PayPal", category: "International Cards" },
  binance_pay: { name: "Binance Pay", category: "Crypto" },
  nowpayments: { name: "NOWPayments", category: "Crypto" },
  bangla_qr: { name: "Bangla QR", category: "Banks & QR" },
};
export const codes = Object.keys(metadata);
const aliases: Record<string, string> = {
  ssl_commerz: "sslcommerz",
  bkashtokenize: "bkash_tokenize",
  bkashpwg: "bkash_pwg",
  surjo_pay: "surjopay",
  aamar_pay: "aamarpay",
  sonali_pay: "sonalipay",
  port_pay: "portpay",
  binancepay: "binance_pay",
  binance: "binance_pay",
  now_payments: "nowpayments",
  banglaqr: "bangla_qr",
};
export function normalize(code: string) {
  const k = code.toLowerCase().replace(/-/g, "_");
  return aliases[k] ?? k;
}
const constructors: Record<
  string,
  new (c?: Config, t?: Transport, x?: Context) => Gateway
> = {
  sslcommerz: SSLCommerz,
  aamarpay: AamarPay,
  surjopay: SurjoPay,
  portpay: PortPay,
  rocket: Rocket,
  upay: Upay,
  sonalipay: SonaliPay,
  stripe: Stripe,
  paypal: PayPal,
  binance_pay: BinancePay,
  nowpayments: NowPayments,
  nagad: Nagad,
  bangla_qr: BanglaQr,
  eps: Eps,
};
export function make(
  code: string,
  config: Config = {},
  transport?: Transport,
  context: Context = {},
): Gateway {
  const k = normalize(code);
  if (k === "bkash_tokenize" || k === "bkash_pwg")
    return new Bkash(k, config, transport, context);
  const C = constructors[k];
  if (!C) throw new Error("Unsupported gateway");
  return new C(config, transport, context);
}
