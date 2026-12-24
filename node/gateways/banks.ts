import { Base, number, lower, upper, type Data } from "../core.js";
export class Rocket extends Base {
  base() {
    return `https://${this.sandbox ? "ecomtest" : "ecom"}.dutchbanglabank.com/ecomws`;
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id();
      const reply = await this.request(
        "POST",
        this.base() + "/createTransaction",
        {
          merchantId: this.c("merchant_id"),
          amount: d.amount,
          currency: d.currency ?? "BDT",
          description: d.product_name ?? "Order " + id,
          clientIp: this.ip(),
          returnUrl:
            this.callback("callback_url", "/payment/rocket/callback") +
            "?order_id=" +
            encodeURIComponent(id),
        },
        {},
        "form",
      );
      let r: Data = {};
      try {
        r = JSON.parse(reply.body);
      } catch {}
      let tid = r?.transactionId,
        url = tid
          ? this.base() + "/paymentpage?trans_id=" + encodeURIComponent(tid)
          : null;
      if (!url && reply.body.includes("TRANSACTION_ID:")) {
        tid = reply.body.split(":")[1]?.trim();
        if (tid)
          url =
            this.base().replace("ecomws", "ecomm2") +
            "/ClientHandler?trans_id=" +
            encodeURIComponent(tid);
      }
      return url
        ? this.result(
            true,
            "Payment initiated",
            id,
            url,
            { dbbl_tran_id: tid },
            Number(d.amount),
            d.currency ?? "BDT",
          )
        : this.result(false, "Failed to get Rocket checkout URL", id, null, {
            raw: reply.body,
          });
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      if (!d.trans_id)
        return this.result(
          false,
          "Missing DBBL transaction ID for verification",
        );
      const r = await this.request(
        "POST",
        this.base() + "/verifyTransaction",
        {
          merchantId: this.c("merchant_id"),
          transactionId: d.trans_id,
          clientIp: this.ip(),
        },
        {},
        "form",
      );
      let obj: Data = {};
      try {
        obj = JSON.parse(r.body);
      } catch {}
      const ok = obj?.status === "ACCEPTED" || r.body.includes("RESULT: OK");
      return this.result(
        ok,
        ok ? "Payment verified successfully" : "Payment verification failed",
        d.order_id ?? null,
        null,
        { raw: r.body },
      );
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      "Rocket/DBBL refund API generally restricted or requires manual processing.",
      id,
    );
  }
  async webhook(d: Data) {
    return this.verify(d);
  }
}
export class Upay extends Base {
  base() {
    return this.sandbox ? "https://uat-pg.upaybd.com" : "https://pg.upaybd.com";
  }
  async auth() {
    const r = await this.json(
      "POST",
      this.base() + "/payment/merchant-auth/",
      {
        merchant_id: this.c("merchant_id"),
        merchant_key: this.c("merchant_key"),
      },
      { Accept: "application/json" },
    );
    if (!r.data?.token) throw Error("Authentication failed");
    return {
      Authorization: "Bearer " + r.data.token,
      Accept: "application/json",
    };
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const h = await this.auth(),
        id = d.transaction_id ?? this.id();
      const r = await this.json(
        "POST",
        this.base() + "/payment/merchant-payment-init/",
        {
          date: this.now().toISOString().slice(0, 10),
          txn_id: id,
          invoice_id: id,
          amount: d.amount,
          merchant_id: this.c("merchant_id"),
          merchant_name: this.c("merchant_name", "PayBridge Merchant"),
          merchant_code: this.c("merchant_code", "1234"),
          merchant_country_code: "BD",
          merchant_city: "Dhaka",
          merchant_category_code: "0000",
          merchant_mobile: "01700000000",
          transaction_currency_code: d.currency ?? "BDT",
          redirect_url: this.callback("callback_url", "/payment/upay/callback"),
        },
        h,
      );
      return r.data?.gateway_url
        ? this.result(
            true,
            "Payment initiated",
            id,
            r.data.gateway_url,
            r,
            Number(d.amount),
            d.currency ?? "BDT",
          )
        : this.result(false, "Failed to get Upay checkout URL", id, null, r);
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      const id = d.txn_id ?? d.invoice_id;
      if (!id)
        return this.result(
          false,
          "Missing transaction ID for Upay verification",
        );
      const r = await this.json(
        "GET",
        this.base() +
          "/payment/single-payment-status/" +
          encodeURIComponent(id),
        undefined,
        await this.auth(),
      );
      return lower(r.data?.status) === "successful"
        ? this.result(
            true,
            "Payment verified successfully",
            id,
            null,
            r,
            number(r.data.amount),
            r.data.currency ?? "BDT",
          )
        : this.result(false, "Payment verification failed", id, null, r);
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      "Upay refund API requires explicit configuration and is often handled manually by merchants.",
      id,
    );
  }
  async webhook(d: Data) {
    return this.verify(d);
  }
}
const xml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
export class SonaliPay extends Base {
  base() {
    return `https://spg.sonalibank.com.bd:${this.sandbox ? "7070" : "8080"}`;
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id();
      const p = {
        merchant_id: this.c("merchant_id"),
        transaction_id: id,
        amount: d.amount,
        return_url: this.callback(
          "callback_url",
          "/payment/sonalipay/callback",
        ),
      };
      const r = await this.json(
        "POST",
        this.base() + "/api/pay",
        p,
        {},
        "form",
      );
      return r.checkout_url
        ? this.result(
            true,
            "Payment initiated",
            id,
            r.checkout_url,
            r,
            Number(d.amount),
            "BDT",
          )
        : this.result(
            false,
            "SonaliPay requires a direct browser form POST to the gateway. Use direct_post_endpoint and direct_post_payload from raw_response to render a self-submitting form.",
            id,
            null,
            {
              direct_post_required: true,
              direct_post_endpoint: this.base() + "/spg/pay.php",
              direct_post_payload: p,
            },
          );
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      if (!d.transaction_id)
        return this.result(
          false,
          "Missing transaction ID for SPG verification",
        );
      const body =
        '<?xml version="1.0" encoding="utf-8"?><PaymentVerificationReq><MerchantId>' +
        xml(this.c("merchant_id")) +
        "</MerchantId><TransactionId>" +
        xml(String(d.transaction_id)) +
        "</TransactionId></PaymentVerificationReq>";
      const r = await this.request(
        "POST",
        this.base() + "/api/verify",
        body,
        { "Content-Type": "text/xml" },
        "raw",
      );
      const ok = r.body.includes("<Status>SUCCESS</Status>");
      return this.result(
        ok,
        ok ? "Payment verified successfully" : "Payment verification failed",
        d.transaction_id,
        null,
        { status: ok ? "SUCCESS" : "FAILED" },
        ok ? number(d.amount) : null,
        ok ? "BDT" : null,
      );
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      "SonaliPay refund API generally requires manual reconciliation",
      id,
    );
  }
  async webhook(d: Data) {
    const r = await this.verify(d);
    return { ...r, amount: null };
  }
}
