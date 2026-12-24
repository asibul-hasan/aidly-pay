import type { Config } from "./core.js";
export const mapping: Record<
  string,
  Record<string, { env: string; default: string | boolean; alias?: string }>
> = {
  sslcommerz: {
    store_id: {
      env: "SSLCZ_STORE_ID",
      default: "",
    },
    store_password: {
      env: "SSLCZ_STORE_PASSWORD",
      default: "",
    },
    sandbox: {
      env: "SSLCZ_SANDBOX",
      default: true,
    },
    success_url: {
      env: "SSLCZ_SUCCESS_URL",
      default: "/payment/sslcommerz/success",
    },
    fail_url: {
      env: "SSLCZ_FAIL_URL",
      default: "/payment/sslcommerz/fail",
    },
    cancel_url: {
      env: "SSLCZ_CANCEL_URL",
      default: "/payment/sslcommerz/cancel",
    },
    ipn_url: {
      env: "SSLCZ_IPN_URL",
      default: "/payment/sslcommerz/ipn",
    },
  },
  stripe: {
    public_key: {
      env: "STRIPE_PUBLIC_KEY",
      default: "",
    },
    secret_key: {
      env: "STRIPE_SECRET_KEY",
      default: "",
    },
    webhook_secret: {
      env: "STRIPE_WEBHOOK_SECRET",
      default: "",
    },
    success_url: {
      env: "STRIPE_SUCCESS_URL",
      default: "/payment/stripe/success",
    },
    cancel_url: {
      env: "STRIPE_CANCEL_URL",
      default: "/payment/stripe/cancel",
    },
  },
  paypal: {
    client_id: {
      env: "PAYPAL_CLIENT_ID",
      default: "",
    },
    secret: {
      env: "PAYPAL_SECRET",
      default: "",
    },
    sandbox: {
      env: "PAYPAL_SANDBOX",
      default: true,
    },
    success_url: {
      env: "PAYPAL_SUCCESS_URL",
      default: "/payment/paypal/success",
    },
    cancel_url: {
      env: "PAYPAL_CANCEL_URL",
      default: "/payment/paypal/cancel",
    },
  },
  bkash_tokenize: {
    app_key: {
      env: "BKASH_TOKENIZE_APP_KEY",
      default: "",
    },
    app_secret: {
      env: "BKASH_TOKENIZE_APP_SECRET",
      default: "",
    },
    username: {
      env: "BKASH_TOKENIZE_USERNAME",
      default: "",
    },
    password: {
      env: "BKASH_TOKENIZE_PASSWORD",
      default: "",
    },
    sandbox: {
      env: "BKASH_TOKENIZE_SANDBOX",
      default: true,
    },
    callback_url: {
      env: "BKASH_TOKENIZE_CALLBACK_URL",
      default: "/payment/bkash_tokenize/callback",
    },
  },
  bkash_pwg: {
    app_key: {
      env: "BKASH_PWG_APP_KEY",
      default: "",
    },
    app_secret: {
      env: "BKASH_PWG_APP_SECRET",
      default: "",
    },
    username: {
      env: "BKASH_PWG_USERNAME",
      default: "",
    },
    password: {
      env: "BKASH_PWG_PASSWORD",
      default: "",
    },
    sandbox: {
      env: "BKASH_PWG_SANDBOX",
      default: true,
    },
    callback_url: {
      env: "BKASH_PWG_CALLBACK_URL",
      default: "/payment/bkash_pwg/callback",
    },
  },
  surjopay: {
    merchant_name: {
      env: "SURJOPAY_MERCHANT_NAME",
      default: "",
    },
    merchant_password: {
      env: "SURJOPAY_MERCHANT_PASSWORD",
      default: "",
    },
    merchant_prefix: {
      env: "SURJOPAY_MERCHANT_PREFIX",
      default: "",
    },
    sandbox: {
      env: "SURJOPAY_SANDBOX",
      default: true,
    },
    success_url: {
      env: "SURJOPAY_SUCCESS_URL",
      default: "/payment/surjopay/success",
    },
    cancel_url: {
      env: "SURJOPAY_CANCEL_URL",
      default: "/payment/surjopay/cancel",
    },
  },
  aamarpay: {
    store_id: {
      env: "AAMARPAY_STORE_ID",
      default: "",
    },
    signature_key: {
      env: "AAMARPAY_SIGNATURE_KEY",
      default: "",
    },
    sandbox: {
      env: "AAMARPAY_SANDBOX",
      default: true,
    },
    success_url: {
      env: "AAMARPAY_SUCCESS_URL",
      default: "/payment/aamarpay/success",
    },
    fail_url: {
      env: "AAMARPAY_FAIL_URL",
      default: "/payment/aamarpay/fail",
    },
    cancel_url: {
      env: "AAMARPAY_CANCEL_URL",
      default: "/payment/aamarpay/cancel",
    },
  },
  nagad: {
    merchant_id: {
      env: "NAGAD_MERCHANT_ID",
      default: "",
    },
    merchant_number: {
      env: "NAGAD_MERCHANT_NUMBER",
      default: "",
    },
    public_key: {
      env: "NAGAD_PUBLIC_KEY",
      default: "",
    },
    private_key: {
      env: "NAGAD_PRIVATE_KEY",
      default: "",
    },
    sandbox: {
      env: "NAGAD_SANDBOX",
      default: true,
    },
    callback_url: {
      env: "NAGAD_CALLBACK_URL",
      default: "/payment/nagad/callback",
    },
  },
  sonalipay: {
    merchant_id: {
      env: "SONALIPAY_MERCHANT_ID",
      default: "",
    },
    sandbox: {
      env: "SONALIPAY_SANDBOX",
      default: true,
    },
    callback_url: {
      env: "SONALIPAY_CALLBACK_URL",
      default: "/payment/sonalipay/callback",
    },
  },
  rocket: {
    merchant_id: {
      env: "ROCKET_MERCHANT_ID",
      default: "",
    },
    sandbox: {
      env: "ROCKET_SANDBOX",
      default: true,
    },
    callback_url: {
      env: "ROCKET_CALLBACK_URL",
      default: "/payment/rocket/callback",
    },
  },
  upay: {
    merchant_id: {
      env: "UPAY_MERCHANT_ID",
      default: "",
    },
    merchant_key: {
      env: "UPAY_MERCHANT_KEY",
      default: "",
    },
    sandbox: {
      env: "UPAY_SANDBOX",
      default: true,
    },
    callback_url: {
      env: "UPAY_CALLBACK_URL",
      default: "/payment/upay/callback",
    },
  },
  portpay: {
    app_key: {
      env: "PORTPAY_APP_KEY",
      default: "",
    },
    secret_key: {
      env: "PORTPAY_SECRET_KEY",
      default: "",
    },
    sandbox: {
      env: "PORTPAY_SANDBOX",
      default: true,
    },
    callback_url: {
      env: "PORTPAY_CALLBACK_URL",
      default: "/payment/portpay/callback",
    },
  },
  eps: {
    merchant_id: {
      env: "EPS_MERCHANT_ID",
      default: "",
      alias: "EPSMerchentID",
    },
    store_id: {
      env: "EPS_STORE_ID",
      default: "",
      alias: "EPSStoreID",
    },
    username: {
      env: "EPS_USERNAME",
      default: "",
      alias: "EPSUserName",
    },
    password: {
      env: "EPS_PASSWORD",
      default: "",
      alias: "EPSPassword",
    },
    hash_key: {
      env: "EPS_HASH_KEY",
      default: "",
      alias: "EPSHashkey",
    },
    device_type_id: {
      env: "EPS_DEVICE_TYPE_ID",
      default: "1",
      alias: "EPSDeviceTypeID",
    },
    sandbox: {
      env: "EPS_SANDBOX",
      default: true,
    },
    base_url: {
      env: "EPS_BASE_URL",
      default: "",
      alias: "EPSBaseURL",
    },
    success_url: {
      env: "EPS_SUCCESS_URL",
      default: "/payment/eps/success",
    },
    callback_url: {
      env: "EPS_CALLBACK_URL",
      default: "/payment/eps/callback",
    },
    fail_url: {
      env: "EPS_FAIL_URL",
      default: "/payment/eps/fail",
    },
    cancel_url: {
      env: "EPS_CANCEL_URL",
      default: "/payment/eps/cancel",
    },
  },
  binance_pay: {
    api_key: {
      env: "BINANCE_PAY_API_KEY",
      default: "",
    },
    secret_key: {
      env: "BINANCE_PAY_SECRET_KEY",
      default: "",
    },
    merchant_id: {
      env: "BINANCE_PAY_MERCHANT_ID",
      default: "",
    },
    sandbox: {
      env: "BINANCE_PAY_SANDBOX",
      default: true,
    },
    return_url: {
      env: "BINANCE_PAY_RETURN_URL",
      default: "/payment/binance/return",
    },
    cancel_url: {
      env: "BINANCE_PAY_CANCEL_URL",
      default: "/payment/binance/cancel",
    },
  },
  nowpayments: {
    api_key: {
      env: "NOWPAYMENTS_API_KEY",
      default: "",
    },
    ipn_secret: {
      env: "NOWPAYMENTS_IPN_SECRET",
      default: "",
    },
    sandbox: {
      env: "NOWPAYMENTS_SANDBOX",
      default: true,
    },
    success_url: {
      env: "NOWPAYMENTS_SUCCESS_URL",
      default: "/payment/nowpayments/success",
    },
    cancel_url: {
      env: "NOWPAYMENTS_CANCEL_URL",
      default: "/payment/nowpayments/cancel",
    },
    ipn_url: {
      env: "NOWPAYMENTS_IPN_URL",
      default: "/payment/nowpayments/ipn",
    },
  },
  bangla_qr: {
    acquirer_bin: {
      env: "BANGLA_QR_ACQUIRER_BIN",
      default: "000001",
    },
    merchant_id: {
      env: "BANGLA_QR_MERCHANT_ID",
      default: "",
    },
    terminal_id: {
      env: "BANGLA_QR_TERMINAL_ID",
      default: "",
    },
    merchant_name: {
      env: "BANGLA_QR_MERCHANT_NAME",
      default: "PayBridge Merchant",
    },
    merchant_city: {
      env: "BANGLA_QR_MERCHANT_CITY",
      default: "Dhaka",
    },
    mcc: {
      env: "BANGLA_QR_MCC",
      default: "5411",
    },
    sandbox: {
      env: "BANGLA_QR_SANDBOX",
      default: true,
    },
    api_url: {
      env: "BANGLA_QR_API_URL",
      default: "",
    },
    verify_url: {
      env: "BANGLA_QR_VERIFY_URL",
      default: "",
    },
    callback_url: {
      env: "BANGLA_QR_CALLBACK_URL",
      default: "/payment/banglaqr/callback",
    },
    secret_key: {
      env: "BANGLA_QR_SECRET_KEY",
      default: "",
    },
    enabled: {
      env: "PAY_BRIDGE_ADMIN_ENABLED",
      default: true,
    },
    prefix: {
      env: "PAY_BRIDGE_ADMIN_PREFIX",
      default: "admin/payment-gateways",
    },
  },
  middleware: {},
};
export function loadConfig(
  code: string,
  env: NodeJS.ProcessEnv = process.env,
): Config {
  const out: Config = { app_url: env.APP_URL ?? "http://127.0.0.1:3100" };
  for (const [key, m] of Object.entries(mapping[code] ?? {})) {
    const v = env[m.env] ?? (m.alias ? env[m.alias] : undefined) ?? m.default;
    out[key] =
      typeof m.default === "boolean"
        ? v === true || v === "true"
        : String(v).replace(/\\n/g, "\n");
  }
  if (code === "paypal") out.webhook_id = env.PAYPAL_WEBHOOK_ID ?? "";
  return out;
}
