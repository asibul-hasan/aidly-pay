import {
  Base,
  number,
  lower,
  upper,
  decimal2,
  hmac,
  equal,
  type Data,
} from "../core.js";
export class Stripe extends Base {
  base = "https://api.stripe.com/v1";
  headers() {
    return {
      Authorization: "Bearer " + this.c("secret_key"),
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    };
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id();
      const p: Data = {
        payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: lower(d.currency ?? "usd"),
              product_data: {
                name: d.product_name ?? "Payment for Order " + id,
              },
              unit_amount: Number(decimal2(d.amount).replace(".", "")),
            },
            quantity: 1,
          },
        ],
        mode: "payment",
        success_url:
          this.callback("success_url", "/payment/stripe/success") +
          "?session_id={CHECKOUT_SESSION_ID}&order_id=" +
          encodeURIComponent(id),
        cancel_url:
          this.callback("cancel_url", "/payment/stripe/cancel") +
          "?order_id=" +
          encodeURIComponent(id),
        client_reference_id: id,
      };
      if (d.customer_email) p.customer_email = d.customer_email;
      const r = await this.json("POST", this.base + "/checkout/sessions", p, {
        ...this.headers(),
        "Content-Type": "application/json",
      });
      return r.url
        ? this.result(true, "Stripe checkout session created", id, r.url, r)
        : this.result(
            false,
            "Failed to create Stripe checkout session",
            id,
            null,
            r,
          );
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      if (d.session_id == null)
        return this.result(false, "Missing Stripe session_id for verification");
      const r = await this.json(
        "GET",
        this.base + "/checkout/sessions/" + encodeURIComponent(d.session_id),
        undefined,
        this.headers(),
      );
      const id = d.order_id ?? r.client_reference_id ?? null;
      return r.payment_status === "paid"
        ? this.result(
            true,
            "Payment verified successfully",
            id,
            null,
            r,
            r.amount_total == null ? null : Number(r.amount_total) / 100,
            upper(r.currency ?? "USD"),
          )
        : this.result(
            false,
            "Payment pending or failed according to Stripe",
            id,
            null,
            r,
          );
    });
  }
  async refund(id: string) {
    return this.safe(async () => {
      const r = await this.json(
        "POST",
        this.base + "/refunds",
        { payment_intent: id },
        this.headers(),
        "form",
      );
      const ok = r.status === "succeeded";
      return this.result(
        ok,
        ok ? "Refund successful" : "Refund failed",
        id,
        null,
        r,
      );
    });
  }
  async webhook(d: Data) {
    const sig = this.header("stripe-signature"),
      secret = this.c("webhook_secret");
    const fields = sig.split(",").map((s) => s.split("="));
    const t = fields.find(([k]) => k === "t")?.[1];
    const signatures = fields.filter(([k]) => k === "v1").map(([, v]) => v);
    if (
      !secret ||
      !t ||
      !this.context.rawBody ||
      !Number.isFinite(Number(t)) ||
      Math.abs(this.now().getTime() / 1000 - Number(t)) > 300 ||
      !signatures.some((s) =>
        equal(hmac("sha256", t + "." + this.context.rawBody, secret), s ?? ""),
      )
    )
      return this.result(false, "Invalid Stripe webhook signature");
    if (
      d.type === "checkout.session.completed" &&
      d.data?.object?.payment_status === "paid"
    ) {
      const s = d.data.object;
      return this.result(
        true,
        "Webhook processed successfully",
        s.client_reference_id ?? null,
        null,
        d,
        s.amount_total == null ? null : Number(s.amount_total) / 100,
        upper(s.currency ?? "USD"),
      );
    }
    return this.result(false, "Unhandled webhook event type", null, null, d);
  }
}
export class PayPal extends Base {
  base() {
    return this.sandbox
      ? "https://api-m.sandbox.paypal.com"
      : "https://api-m.paypal.com";
  }
  async auth() {
    const r = await this.json(
      "POST",
      this.base() + "/v1/oauth2/token",
      { grant_type: "client_credentials" },
      {
        Authorization:
          "Basic " +
          Buffer.from(this.c("client_id") + ":" + this.c("secret")).toString(
            "base64",
          ),
      },
      "form",
    );
    if (!r.access_token) throw Error("Token unavailable");
    return {
      Authorization: "Bearer " + r.access_token,
      "Content-Type": "application/json",
    };
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const h = await this.auth(),
        id = d.transaction_id ?? this.id(),
        currency = upper(d.currency ?? "USD");
      const r = await this.json(
        "POST",
        this.base() + "/v2/checkout/orders",
        {
          intent: "CAPTURE",
          purchase_units: [
            {
              reference_id: id,
              amount: { currency_code: currency, value: decimal2(d.amount) },
              description: d.product_name ?? "Order " + id,
            },
          ],
          application_context: {
            return_url: this.callback("success_url", "/payment/paypal/success"),
            cancel_url: this.callback("cancel_url", "/payment/paypal/cancel"),
            user_action: "PAY_NOW",
          },
        },
        h,
      );
      const url = r.links?.find((l: Data) => l.rel === "approve")?.href;
      return url
        ? this.result(
            true,
            "Payment initiated",
            r.id,
            url,
            r,
            Number(d.amount),
            currency,
          )
        : this.result(false, "Failed to get PayPal checkout URL", id, null, r);
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      if (!d.token)
        return this.result(
          false,
          "Missing PayPal token (order id) for verification",
        );
      const r = await this.json(
        "POST",
        this.base() +
          "/v2/checkout/orders/" +
          encodeURIComponent(d.token) +
          "/capture",
        undefined,
        await this.auth(),
      );
      const p = r.purchase_units?.[0],
        a = p?.payments?.captures?.[0]?.amount;
      return r.status === "COMPLETED"
        ? this.result(
            true,
            "Payment verified successfully",
            p?.reference_id ?? d.token,
            null,
            r,
            number(a?.value),
            a?.currency_code ?? null,
          )
        : this.result(false, "Payment verification failed", d.token, null, r);
    });
  }
  async refund(id: string) {
    return this.safe(async () => {
      const r = await this.json(
        "POST",
        this.base() +
          "/v2/payments/captures/" +
          encodeURIComponent(id) +
          "/refund",
        undefined,
        await this.auth(),
      );
      const ok = r.status === "COMPLETED";
      return this.result(
        ok,
        ok ? "Refund successful" : "Refund failed",
        id,
        null,
        r,
      );
    });
  }
  async webhook(d: Data) {
    return this.safe(async () => {
      const names = [
        "paypal-auth-algo",
        "paypal-cert-url",
        "paypal-transmission-id",
        "paypal-transmission-sig",
        "paypal-transmission-time",
      ];
      if (!this.c("webhook_id") || names.some((n) => !this.header(n)))
        return this.result(
          false,
          "Missing PayPal webhook verification configuration or headers",
        );
      const r = await this.json(
        "POST",
        this.base() + "/v1/notifications/verify-webhook-signature",
        {
          auth_algo: this.header(names[0]),
          cert_url: this.header(names[1]),
          transmission_id: this.header(names[2]),
          transmission_sig: this.header(names[3]),
          transmission_time: this.header(names[4]),
          webhook_id: this.c("webhook_id"),
          webhook_event: d,
        },
        await this.auth(),
      );
      if (r.verification_status !== "SUCCESS")
        return this.result(false, "Invalid PayPal webhook signature");
      return d.event_type === "PAYMENT.CAPTURE.COMPLETED"
        ? this.result(
            true,
            "Webhook processed successfully",
            d.resource?.id ?? "unknown",
            null,
            d,
          )
        : this.result(
            false,
            "Unhandled or non-success webhook event type",
            null,
            null,
            d,
          );
    });
  }
}
