import { Base, number, upper, hmac, type Data } from "../core.js";
export class Eps extends Base {
  value(key: string, ...aliases: string[]) {
    for (const k of [key, ...aliases])
      if (this.config[k] != null) return this.c(k);
    return "";
  }
  base() {
    return (
      this.c("base_url") ||
      this.c("EPSBaseURL") ||
      (this.sandbox
        ? "https://sandboxpgapi.eps.com.bd"
        : "https://pgapi.eps.com.bd")
    ).replace(/\/$/, "");
  }
  hash(text: string) {
    return hmac(
      "sha512",
      text,
      this.value("hash_key", "EPSHashkey", "hashkey"),
      "base64",
    );
  }
  async token() {
    const username = this.value("username", "EPSUserName"),
      password = this.value("password", "EPSPassword");
    if (
      !username ||
      !password ||
      !this.value("hash_key", "EPSHashkey", "hashkey")
    )
      throw Error("Missing EPS credentials");
    const r = await this.json(
      "POST",
      this.base() + "/v1/Auth/GetToken",
      { userName: username, password },
      { "x-hash": this.hash(username), Accept: "application/json" },
    );
    if (!r.token) throw Error("EPS authentication failed");
    return r.token;
  }
  async headers(id: string) {
    return {
      "x-hash": this.hash(id),
      Authorization: "Bearer " + (await this.token()),
      Accept: "application/json",
      "Content-Type": "application/json",
    };
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id(),
        merchant = this.value("merchant_id", "EPSMerchentID", "merchent_id"),
        store = this.value("store_id", "EPSStoreID");
      if (!merchant || !store)
        return this.result(
          false,
          "EPS Merchant ID or Store ID is not configured.",
          id,
        );
      const h = await this.headers(id);
      let list = d.product_list ?? d.ProductList ?? [];
      if (!list.length)
        list = [
          {
            ProductName: d.product_name ?? "Order Item",
            NoOfItem: String(d.no_of_items ?? "1"),
            ProductProfile: String(d.product_profile ?? "general"),
            ProductCategory: String(d.product_category ?? "General"),
            ProductPrice: String(d.amount),
          },
        ];
      const p: Data = {
        merchantId: merchant,
        storeId: store,
        merchantTransactionId: id,
        CustomerOrderId:
          d.order_id ??
          d.CustomerOrderId ??
          "ORD_" + Math.floor(this.now().getTime() / 1000),
        transactionTypeId: 1,
        financialEntityId: 0,
        version: "1",
        transactionDate: this.now().toISOString().replace(".000Z", "+00:00"),
        transitionStatusId: 0,
        totalAmount: Number(d.amount),
        ipAddress: this.ip(),
        deviceTypeId: this.value("device_type_id", "EPSDeviceTypeID") || "1",
        successUrl: this.url(
          String(
            this.config.success_url ??
              this.config.callback_url ??
              "/payment/eps/success",
          ),
        ),
        failUrl: this.callback("fail_url", "/payment/eps/fail"),
        cancelUrl: this.callback("cancel_url", "/payment/eps/cancel"),
        customerName: d.customer_name ?? "Customer",
        customerEmail: d.customer_email ?? "customer@example.com",
        customerPhone: d.customer_phone ?? "01700000000",
        customerAddress: d.customer_address ?? "Dhaka, Bangladesh",
        customerAddress2: d.customer_address2 ?? "",
        customerCity: d.customer_city ?? "Dhaka",
        customerState: d.customer_state ?? "Dhaka",
        customerPostcode: d.customer_postcode ?? "1000",
        customerCountry: d.customer_country ?? "Bangladesh",
        shipmentName: d.shipment_name ?? d.customer_name ?? "Customer",
        shipmentAddress:
          d.shipment_address ?? d.customer_address ?? "Dhaka, Bangladesh",
        shipmentAddress2: d.shipment_address2 ?? "",
        shipmentCity: d.shipment_city ?? "Dhaka",
        shipmentState: d.shipment_state ?? "Dhaka",
        shipmentPostcode: d.shipment_postcode ?? "1000",
        shipmentCountry: d.shipment_country ?? "Bangladesh",
        valueA: String(d.value_a ?? d.user_id ?? ""),
        valueB: String(d.value_b ?? ""),
        valueC: String(d.value_c ?? ""),
        valueD: String(d.value_d ?? ""),
        shippingMethod: d.shipping_method ?? "Online Delivery",
        noOfItem: String(d.no_of_items ?? list.length),
        productName: d.product_name ?? "Payment",
        productProfile: d.product_profile ?? "general",
        productCategory: d.product_category ?? "General",
        ProductList: list,
        ...(d.extra_payload ?? {}),
      };
      const r = await this.json(
        "POST",
        this.base() + "/v1/EPSEngine/InitializeEPS",
        p,
        h,
      );
      const url =
        r.RedirectURL ?? r.redirectUrl ?? r.redirectURL ?? r.data?.RedirectURL;
      return url
        ? this.result(
            true,
            "EPS checkout URL generated successfully",
            id,
            url,
            r,
            Number(d.amount),
            d.currency ?? "BDT",
          )
        : this.result(
            false,
            r.ErrorMessage ??
              r.errorMessage ??
              r.message ??
              "Failed to retrieve EPS payment URL",
            id,
            null,
            r,
          );
    }, d.transaction_id ?? null);
  }
  async verify(d: Data) {
    return this.safe(
      async () => {
        const id =
          d.MerchantTransactionId ??
          d.merchantTransactionId ??
          d.merchant_transaction_id ??
          d.EPSTransactionId_ ??
          d.EPSTransactionId ??
          d.transaction_id ??
          d.tran_id;
        if (!id)
          return this.result(
            false,
            "Missing transaction identifier (MerchantTransactionId or transaction_id) for EPS verification.",
          );
        const r = await this.json(
          "GET",
          this.base() +
            "/v1/EPSEngine/CheckMerchantTransactionStatus?" +
            new URLSearchParams({ merchantTransactionId: id }),
          undefined,
          await this.headers(id),
        );
        const s = upper(
          r.transactionStatus ??
            r.status ??
            r.data?.transactionStatus ??
            r.data?.status,
        );
        return ["SUCCESS", "SUCCESSFUL", "COMPLETED", "PAID"].includes(s)
          ? this.result(
              true,
              "Payment verified successfully with EPS",
              id,
              null,
              r,
              number(r.totalAmount ?? r.data?.totalAmount),
              "BDT",
            )
          : this.result(
              false,
              s
                ? "EPS payment status: " + s
                : "EPS payment verification failed",
              id,
              null,
              r,
            );
      },
      d.MerchantTransactionId ??
        d.merchantTransactionId ??
        d.transaction_id ??
        null,
    );
  }
  async refund(id: string) {
    return this.result(
      false,
      "EPS does not provide an automated online refund API. Please initiate refunds through the EPS merchant portal.",
      id,
    );
  }
  async webhook(d: Data) {
    if (!(
      d.MerchantTransactionId ??
      d.merchantTransactionId ??
      d.merchant_transaction_id ??
      d.EPSTransactionId_ ??
      d.transaction_id
    ))
      return this.result(
        false,
        "Invalid webhook payload: Missing transaction identifier.",
      );
    return this.verify(d);
  }
}
