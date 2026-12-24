import {
  sign,
  publicEncrypt,
  privateDecrypt,
  constants,
  randomBytes,
} from "node:crypto";
import { Base, number, lower, phpJson, decimal2, type Data } from "../core.js";
const pem = (key: string, label: string) =>
  key.trim().includes("-----BEGIN")
    ? key.trim()
    : `-----BEGIN ${label}-----\n${
        key
          .trim()
          .match(/.{1,64}/g)
          ?.join("\n") ?? ""
      }\n-----END ${label}-----`;
export class Nagad extends Base {
  base() {
    return this.sandbox
      ? "https://sandbox.mynagad.com:10080/remote-payment-gateway-1.0/api/dfs"
      : "https://api.mynagad.com/api/dfs";
  }
  headers() {
    return {
      "X-KM-IP-V4": this.ip(),
      "X-KM-Api-Version": "v-0.2.0",
      "Content-Type": "application/json",
    };
  }
  encrypt(text: string) {
    return publicEncrypt(
      {
        key: pem(this.c("public_key"), "PUBLIC KEY"),
        padding: constants.RSA_PKCS1_PADDING,
      },
      Buffer.from(text),
    ).toString("base64");
  }
  decrypt(text: string) {
    return privateDecrypt(
      {
        key: pem(this.c("private_key"), "RSA PRIVATE KEY"),
        padding: constants.RSA_PKCS1_PADDING,
      },
      Buffer.from(text, "base64"),
    ).toString();
  }
  signed(d: Data) {
    const text = phpJson(d, true);
    return {
      sensitiveData: this.encrypt(text),
      signature: sign(
        "RSA-SHA256",
        Buffer.from(text),
        pem(this.c("private_key"), "RSA PRIVATE KEY"),
      ).toString("base64"),
    };
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id(),
        merchant = this.c("merchant_id"),
        date = this.now().toISOString().slice(0, 19).replace(/[-T:]/g, "");
      const p = {
        merchantId: merchant,
        datetime: date,
        orderId: id,
        challenge: randomBytes(20).toString("hex"),
      };
      const r = await this.json(
        "POST",
        this.base() +
          "/check-out/initialize/" +
          encodeURIComponent(merchant) +
          "/" +
          encodeURIComponent(id),
        { dateTime: date, ...this.signed(p) },
        this.headers(),
      );
      if (!r.sensitiveData)
        return this.result(false, "Nagad initialization failed", id, null, r);
      const decrypted = JSON.parse(this.decrypt(r.sensitiveData));
      if (!decrypted.paymentReferenceId)
        return this.result(
          false,
          "Failed to extract Payment Reference ID",
          id,
          null,
          r,
        );
      const completed = await this.json(
        "POST",
        this.base() +
          "/check-out/complete/" +
          encodeURIComponent(decrypted.paymentReferenceId),
        {
          ...this.signed({
            merchantId: merchant,
            orderId: id,
            currencyCode: "050",
            amount: decimal2(d.amount),
            challenge: decrypted.challenge,
          }),
          merchantCallbackURL: this.callback(
            "callback_url",
            "/payment/nagad/callback",
          ),
          additionalMerchantInfo: {
            customerName: d.customer_name ?? "Customer",
            customerPhone: d.customer_phone ?? "01700000000",
          },
        },
        this.headers(),
      );
      return completed.status === "Success" && completed.callBackUrl
        ? this.result(
            true,
            "Payment initiated",
            id,
            completed.callBackUrl,
            completed,
            Number(d.amount),
            "BDT",
          )
        : this.result(
            false,
            "Failed to get Nagad checkout URL",
            id,
            null,
            completed,
          );
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      const ref = d.payment_ref_id ?? d.paymentReferenceId ?? d.transaction_id;
      if (!ref)
        return this.result(
          false,
          "Missing payment reference ID for verification",
        );
      const r = await this.json(
        "GET",
        this.base() + "/verify/payment/" + encodeURIComponent(ref),
        undefined,
        this.headers(),
      );
      return lower(r.status) === "success"
        ? this.result(
            true,
            "Payment verified successfully",
            r.orderId ?? null,
            null,
            r,
            number(r.amount),
            "BDT",
          )
        : this.result(
            false,
            "Payment verification failed",
            r.orderId ?? null,
            null,
            r,
          );
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      "Nagad refund requires explicit merchant console action or a dedicated refund API structure normally handled manually.",
      id,
    );
  }
  async webhook(d: Data) {
    return this.verify(d);
  }
}
