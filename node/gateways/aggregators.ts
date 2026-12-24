import { Base, number, lower, hash, equal, type Data } from "../core.js";
export class SSLCommerz extends Base {
  base() {
    return this.sandbox
      ? "https://sandbox.sslcommerz.com"
      : "https://securepay.sslcommerz.com";
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id();
      const p: Data = {
        store_id: this.c("store_id"),
        store_passwd: this.c("store_password"),
        total_amount: d.amount,
        currency: d.currency ?? "BDT",
        tran_id: id,
        success_url: this.callback(
          "success_url",
          "/payment/sslcommerz/success",
        ),
        fail_url: this.callback("fail_url", "/payment/sslcommerz/fail"),
        cancel_url: this.callback("cancel_url", "/payment/sslcommerz/cancel"),
        cus_name: d.customer_name ?? "John Doe",
        cus_email: d.customer_email ?? "test@example.com",
        cus_add1: d.customer_address ?? "Dhaka",
        cus_city: d.customer_city ?? "Dhaka",
        cus_state: d.customer_state ?? "Dhaka",
        cus_postcode: d.customer_postcode ?? "1000",
        cus_country: d.customer_country ?? "Bangladesh",
        cus_phone: d.customer_phone ?? "01711111111",
        shipping_method: "NO",
        product_name: d.product_name ?? "Payment",
        product_category: "General",
        product_profile: "general",
      };
      if (d.multi_card_name) p.multi_card_name = d.multi_card_name;
      const r = await this.json(
        "POST",
        this.base() + "/gwprocess/v4/api.php",
        p,
        {},
        "form",
      );
      return this.result(
        r.status === "SUCCESS",
        r.status === "SUCCESS"
          ? "Payment initiated successfully"
          : (r.failedreason ?? "Failed to initiate payment"),
        id,
        r.status === "SUCCESS" ? (r.GatewayPageURL ?? null) : null,
        r,
      );
    }, d.transaction_id ?? null);
  }
  async verify(d: Data) {
    return this.safe(async () => {
      if (d.val_id == null)
        return this.result(
          false,
          "val_id is required to verify SSLCommerz payment.",
          d.tran_id ?? null,
        );
      const q = new URLSearchParams({
        val_id: d.val_id,
        store_id: this.c("store_id"),
        store_passwd: this.c("store_password"),
        v: "1",
        format: "json",
      });
      const r = await this.json(
        "POST",
        this.base() + "/validator/api/validationserverAPI.php?" + q,
        {},
        {},
        "form",
      );
      return ["VALID", "VALIDATED"].includes(r.status)
        ? this.result(
            true,
            "Payment verified successfully",
            r.tran_id ?? d.tran_id ?? null,
            null,
            r,
            number(r.amount),
            r.currency ?? "BDT",
          )
        : this.result(false, "Verification failed", d.tran_id ?? null, null, r);
    }, d.tran_id ?? null);
  }
  async refund(id: string) {
    return this.result(
      false,
      "Refund method not fully implemented in standard API sandbox",
      id,
    );
  }
  async webhook(d: Data) {
    if (d.verify_sign && d.verify_key && this.c("store_password")) {
      const p: Data = {};
      for (const k of String(d.verify_key).split(","))
        if (d[k] != null) p[k] = d[k];
      p.store_passwd = hash("md5", this.c("store_password"));
      const text = Object.keys(p)
        .sort()
        .map((k) => `${k}=${p[k]}`)
        .join("&");
      if (equal(hash("md5", text), String(d.verify_sign)))
        return this.result(
          true,
          "Webhook verified",
          d.tran_id ?? null,
          null,
          d,
          number(d.amount),
          d.currency ?? "BDT",
        );
    }
    return this.result(
      false,
      "Webhook signature mismatch",
      d.tran_id ?? null,
      null,
      d,
    );
  }
}
export class AamarPay extends Base {
  base() {
    return this.sandbox
      ? "https://sandbox.aamarpay.com"
      : "https://secure.aamarpay.com";
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id();
      const p = {
        store_id: this.c("store_id"),
        signature_key: this.c("signature_key"),
        tran_id: id,
        amount: d.amount,
        currency: d.currency ?? "BDT",
        desc: d.product_name ?? "Payment for Order " + id,
        cus_name: d.customer_name ?? "Customer Name",
        cus_email: d.customer_email ?? "customer@example.com",
        cus_add1: d.customer_address ?? "Customer Address",
        cus_add2: "N/A",
        cus_city: d.customer_city ?? "Dhaka",
        cus_state: d.customer_state ?? "Dhaka",
        cus_postcode: d.customer_post_code ?? "1212",
        cus_country: d.customer_country ?? "Bangladesh",
        cus_phone: d.customer_phone ?? "01711111111",
        type: "json",
        success_url: this.callback("success_url", "/payment/aamarpay/success"),
        fail_url: this.callback("fail_url", "/payment/aamarpay/fail"),
        cancel_url: this.callback("cancel_url", "/payment/aamarpay/cancel"),
      };
      const r = await this.json("POST", this.base() + "/jsonpost.php", p);
      const ok =
        !!r.payment_url &&
        (r.result == null || r.result === true || r.result === "true");
      return this.result(
        ok,
        ok ? "Payment initiated" : "Failed to get Aamarpay checkout URL",
        id,
        ok ? r.payment_url : null,
        r,
      );
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      const id = d.mer_txnid ?? d.tran_id;
      if (!id)
        return this.result(false, "Missing transaction ID for verification");
      const r = await this.json(
        "POST",
        this.base() + "/api/v1/trxcheck/request.php",
        {
          request_id: id,
          store_id: this.c("store_id"),
          signature_key: this.c("signature_key"),
          type: "json",
        },
        {},
        "form",
      );
      return lower(r.pay_status) === "successful"
        ? this.result(
            true,
            "Payment verified successfully",
            id,
            null,
            r,
            number(r.amount),
            r.currency ?? "BDT",
          )
        : this.result(false, "Payment verification failed", id, null, r);
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      "Aamarpay refund API requires special merchant confirmation",
      id,
    );
  }
  async webhook(d: Data) {
    return this.verify(d);
  }
}
export class SurjoPay extends Base {
  base() {
    return this.sandbox
      ? "https://sandbox.shurjopayment.com"
      : "https://engine.shurjopayment.com";
  }
  async auth() {
    const r = await this.json("POST", this.base() + "/api/get_token", {
      username: this.c("merchant_name"),
      password: this.c("merchant_password"),
    });
    if (!r.token || r.store_id == null) throw Error("Authentication failed");
    return r;
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const a = await this.auth();
      const p = {
        prefix: this.c("merchant_prefix", "SP_"),
        token: a.token,
        return_url: this.callback("success_url", "/payment/surjopay/success"),
        cancel_url: this.callback("cancel_url", "/payment/surjopay/cancel"),
        store_id: a.store_id,
        amount: d.amount,
        order_id: d.transaction_id ?? this.id(),
        currency: d.currency ?? "BDT",
        customer_name: d.customer_name ?? "Customer Name",
        customer_address: d.customer_address ?? "Customer Address",
        customer_phone: d.customer_phone ?? "01700000000",
        customer_city: d.customer_city ?? "Dhaka",
        customer_post_code: d.customer_post_code ?? "1212",
        client_ip: this.ip(),
        value1: d.value1 ?? null,
        value2: d.value2 ?? null,
        value3: d.value3 ?? null,
        value4: d.value4 ?? null,
      };
      const r = await this.json("POST", this.base() + "/api/secret-pay", p, {
        Authorization: "Bearer " + a.token,
      });
      return r.checkout_url
        ? this.result(
            true,
            "Payment initiated",
            p.order_id,
            r.checkout_url,
            r,
            Number(d.amount),
            d.currency ?? "BDT",
          )
        : this.result(false, "Failed to get checkout URL", p.order_id, null, r);
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      if (d.order_id == null)
        return this.result(false, "Missing order_id for verification");
      const a = await this.auth();
      const r = await this.json(
        "POST",
        this.base() + "/api/verification",
        { order_id: d.order_id, token: a.token },
        { Authorization: "Bearer " + a.token },
      );
      const t = r[0];
      return t && String(t.sp_code) === "1000"
        ? this.result(
            true,
            "Payment verified successfully",
            d.order_id,
            null,
            r,
            number(t.amount),
            t.currency ?? "BDT",
          )
        : this.result(
            false,
            "Payment verification failed",
            d.order_id,
            null,
            r,
          );
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      "SurjoPay automatic refunds not explicitly supported via standard API docs at this moment",
      id,
    );
  }
  async webhook(d: Data) {
    return this.verify(d);
  }
}
export class PortPay extends Base {
  base() {
    return this.sandbox
      ? "https://sandbox.portpay.io/api/v1"
      : "https://api.portpay.io/api/v1";
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id();
      const r = await this.json(
        "POST",
        this.base() + "/checkout/create",
        {
          app_key: this.c("app_key"),
          secret_key: this.c("secret_key"),
          amount: d.amount,
          currency: d.currency ?? "BDT",
          order_id: id,
          customer_name: d.customer_name ?? "Customer",
          customer_email: d.customer_email ?? "customer@example.com",
          customer_phone: d.customer_phone ?? "01700000000",
          redirect_url: this.callback(
            "callback_url",
            "/payment/portpay/callback",
          ),
          cancel_url: this.callback("cancel_url", "/payment/portpay/cancel"),
        },
        { Accept: "application/json" },
      );
      const ok = r.success === true && !!r.payment_url;
      return this.result(
        ok,
        ok ? "Payment initiated" : "Failed to get PortPay checkout URL",
        id,
        ok ? r.payment_url : null,
        r,
      );
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      const id = d.order_id ?? d.transaction_id;
      if (!id)
        return this.result(
          false,
          "Missing transaction ID for PortPay verification",
        );
      const r = await this.json(
        "POST",
        this.base() + "/checkout/verify",
        {
          app_key: this.c("app_key"),
          secret_key: this.c("secret_key"),
          order_id: id,
        },
        { Accept: "application/json" },
      );
      const ok = lower(r.status) === "paid";
      return this.result(
        ok,
        ok ? "Payment verified successfully" : "Payment verification failed",
        id,
        null,
        r,
      );
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      "PortPay refund logic pending specific API endpoint definitions.",
      id,
    );
  }
  async webhook(d: Data) {
    return this.verify(d);
  }
}
