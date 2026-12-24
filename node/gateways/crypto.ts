import {
  Base,
  number,
  lower,
  upper,
  phpJson,
  sortedJson,
  hmac,
  equal,
  type Data,
} from "../core.js";
export class BinancePay extends Base {
  base = "https://bpay.binanceapi.com";
  async signed(path: string, p: Data) {
    const body = phpJson(p),
      t = String(this.now().getTime()),
      n = this.nonce();
    return this.json(
      "POST",
      this.base + path,
      body,
      {
        "Content-Type": "application/json",
        "BinancePay-Timestamp": t,
        "BinancePay-Nonce": n,
        "BinancePay-Certificate-SN": this.c("api_key"),
        "BinancePay-Signature": upper(
          hmac("sha512", `${t}\n${n}\n${body}\n`, this.c("secret_key")),
        ),
      },
      "raw",
    );
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id();
      const r = await this.signed("/binancepay/openapi/v2/order", {
        env: { terminalType: d.terminal_type ?? "WEB" },
        merchantTradeNo: id,
        orderAmount: Number(d.amount),
        currency: upper(d.currency ?? "USDT"),
        goods: {
          goodsType: d.goods_type ?? "02",
          goodsCategory: d.goods_category ?? "Z000",
          referenceGoodsId: d.product_id ?? id,
          goodsName: d.product_name ?? "Payment " + id,
          goodsDetail:
            d.product_detail ?? d.product_name ?? "Payment for order " + id,
        },
        returnUrl: this.url(
          d.return_url ?? this.c("return_url", "/payment/binance/return"),
        ),
        cancelUrl: this.url(
          d.cancel_url ?? this.c("cancel_url", "/payment/binance/cancel"),
        ),
      });
      return r.status === "SUCCESS" && r.data
        ? this.result(
            true,
            "Binance Pay order created successfully",
            id,
            r.data.universalUrl ??
              r.data.checkoutUrl ??
              r.data.deeplink ??
              null,
            r,
          )
        : this.result(
            false,
            r.errorMessage ?? "Failed to create Binance Pay order",
            id,
            null,
            r,
          );
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      const id = d.merchantTradeNo ?? d.transaction_id;
      if (!id)
        return this.result(
          false,
          "Missing merchantTradeNo / transaction_id for Binance Pay query",
        );
      const r = await this.signed("/binancepay/openapi/v2/order/query", {
        merchantTradeNo: id,
      });
      if (r.status === "SUCCESS") {
        const p = r.data ?? {};
        return p.status === "PAID"
          ? this.result(
              true,
              "Payment verified successfully",
              p.tradeNo ?? null,
              null,
              r,
              number(p.orderAmount),
              p.currency ?? "USDT",
            )
          : this.result(
              false,
              "Payment status is " + (p.status ?? ""),
              p.tradeNo ?? null,
              null,
              r,
            );
      }
      return this.result(
        false,
        r.errorMessage ?? "Failed to verify Binance Pay order",
        id,
        null,
        r,
      );
    });
  }
  async refund(id: string) {
    return this.safe(async () => {
      const r = await this.signed("/binancepay/openapi/v1/refund/order", {
        refundRequestId: this.id(),
        prepardId: id,
        refundReason: "Customer refund request",
      });
      const ok = r.status === "SUCCESS";
      return this.result(
        ok,
        ok
          ? "Binance Pay refund initiated"
          : (r.errorMessage ?? "Failed to refund Binance Pay transaction"),
        id,
        null,
        r,
      );
    });
  }
  async webhook(d: Data) {
    return this.safe(async () => {
      const secret = this.c("secret_key"),
        t = this.header("binancepay-timestamp"),
        n = this.header("binancepay-nonce"),
        sig = this.header("binancepay-signature");
      if (!secret)
        return this.result(
          false,
          "Binance Pay secret key not configured on server.",
          null,
          null,
          d,
        );
      if (
        !t ||
        !n ||
        !sig ||
        !this.context.rawBody ||
        !equal(
          upper(
            hmac("sha512", `${t}\n${n}\n${this.context.rawBody}\n`, secret),
          ),
          sig,
        )
      )
        return this.result(
          false,
          "Binance Pay Webhook: Invalid signature",
          null,
          null,
          d,
        );
      const p =
        typeof d.data === "string" ? JSON.parse(d.data) : (d.data ?? {});
      return d.bizStatus === "PAY_SUCCESS"
        ? this.result(
            true,
            "Binance Pay Webhook: Payment Successful",
            p.merchantTradeNo ?? null,
            null,
            d,
            number(p.orderAmount),
            p.currency ?? "USDT",
          )
        : this.result(
            false,
            "Binance Pay Webhook: Unhandled or failed status",
            p.merchantTradeNo ?? null,
            null,
            d,
          );
    });
  }
}
export class NowPayments extends Base {
  base() {
    return this.sandbox
      ? "https://api-sandbox.nowpayments.io/v1"
      : "https://api.nowpayments.io/v1";
  }
  headers() {
    return {
      "x-api-key": this.c("api_key"),
      "Content-Type": "application/json",
      Accept: "application/json",
    };
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id();
      const p: Data = {
        price_amount: Number(d.amount),
        price_currency: lower(d.currency ?? "usd"),
        order_id: id,
        order_description: d.product_name ?? "Payment for order " + id,
        ipn_callback_url: this.url(
          d.ipn_url ?? this.c("ipn_url", "/payment/nowpayments/ipn"),
        ),
        success_url: this.url(
          d.success_url ??
            this.c("success_url", "/payment/nowpayments/success"),
        ),
        cancel_url: this.url(
          d.cancel_url ?? this.c("cancel_url", "/payment/nowpayments/cancel"),
        ),
      };
      if (d.pay_currency) p.pay_currency = lower(d.pay_currency);
      const r = await this.json(
        "POST",
        this.base() + "/invoice",
        p,
        this.headers(),
      );
      return r.invoice_url
        ? this.result(
            true,
            "NOWPayments invoice created successfully",
            id,
            r.invoice_url,
            r,
          )
        : this.result(
            false,
            r.message ?? "Failed to create NOWPayments invoice",
            id,
            null,
            r,
          );
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      if (!d.payment_id)
        return this.result(
          false,
          "Missing payment_id for NOWPayments verification",
        );
      const r = await this.json(
        "GET",
        this.base() + "/payment/" + encodeURIComponent(d.payment_id),
        undefined,
        this.headers(),
      );
      const s = r.payment_status,
        id = r.order_id ?? null;
      if (["finished", "confirmed"].includes(s))
        return this.result(
          true,
          "Payment verified successfully",
          id,
          null,
          r,
          number(r.price_amount ?? r.pay_amount),
          r.price_currency ?? r.pay_currency ?? "usd",
        );
      return this.result(
        false,
        (["waiting", "confirming", "sending"].includes(s)
          ? "Payment is in pending status: "
          : "Payment failed with status: ") + (s ?? ""),
        id,
        null,
        r,
      );
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      "NOWPayments automated refunds require Custodial Sub-partner API. Please process refund manually through the NOWPayments merchant dashboard.",
      id,
    );
  }
  async webhook(d: Data) {
    if (!this.c("ipn_secret"))
      return this.result(
        false,
        "NOWPayments IPN secret is not configured on server.",
        null,
        null,
        d,
      );
    const sig = this.header("x-nowpayments-sig");
    if (!sig)
      return this.result(
        false,
        "Missing NOWPayments IPN signature header (x-nowpayments-sig)",
        null,
        null,
        d,
      );
    if (!equal(hmac("sha512", sortedJson(d), this.c("ipn_secret")), sig))
      return this.result(
        false,
        "Invalid NOWPayments IPN signature",
        null,
        null,
        d,
      );
    const id = d.order_id ?? d.payment_id ?? null;
    return ["finished", "confirmed"].includes(d.payment_status)
      ? this.result(
          true,
          "NOWPayments Webhook: Payment confirmed",
          id,
          null,
          d,
          number(d.price_amount ?? d.pay_amount),
          d.price_currency ?? d.pay_currency ?? "usd",
        )
      : this.result(
          false,
          "NOWPayments Webhook status: " + (d.payment_status ?? ""),
          id,
          null,
          d,
        );
  }
}
