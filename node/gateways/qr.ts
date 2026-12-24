import {
  Base,
  number,
  upper,
  decimal2,
  sortedJson,
  hmac,
  equal,
  type Data,
} from "../core.js";
export function crc16(text: string): string {
  let crc = 0xffff;
  for (const b of Buffer.from(text)) {
    crc ^= b << 8;
    for (let j = 0; j < 8; j++)
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
const tlv = (tag: string, value: string) =>
  tag + String(Buffer.byteLength(value)).padStart(2, "0") + value;
const cut = (s: string, n: number) => Buffer.from(s).subarray(0, n).toString();
export class BanglaQr extends Base {
  generate(d: Data) {
    const tid = this.c("terminal_id", "TID001");
    const account =
      tlv("00", "COM.BANGLADESH.BANGLAQR") +
      tlv("01", this.c("acquirer_bin", "000001")) +
      tlv("02", this.c("merchant_id", "MERCHANT001")) +
      tlv("03", tid);
    const text =
      tlv("00", "01") +
      tlv("01", "12") +
      tlv("26", account) +
      tlv("52", this.c("mcc", "5411")) +
      tlv("53", "050") +
      tlv("54", decimal2(d.amount ?? 0)) +
      tlv("58", "BD") +
      tlv("59", cut(this.c("merchant_name", "PayBridge Merchant"), 25)) +
      tlv("60", cut(this.c("merchant_city", "Dhaka"), 15)) +
      tlv(
        "62",
        tlv("01", cut(d.transaction_id ?? this.id(), 25)) +
          tlv("07", cut(tid, 10)),
      ) +
      "6304";
    return text + crc16(text);
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id(),
        amount = Number(d.amount ?? 0);
      let r: Data = {};
      if (this.c("api_url"))
        r = await this.json("POST", this.c("api_url"), {
          merchant_id: this.c("merchant_id"),
          terminal_id: this.c("terminal_id"),
          transaction_id: id,
          amount,
          currency: "BDT",
          merchant_name: this.c("merchant_name", "Merchant"),
          callback_url: this.callback(
            "callback_url",
            "/payment/banglaqr/callback",
          ),
        });
      const qr =
        r.qr_string ??
        r.qr_payload ??
        this.generate({ ...d, transaction_id: id });
      const image =
        r.qr_image_url ??
        r.qr_url ??
        "https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=10&data=" +
          new URLSearchParams({ data: qr }).toString().slice(5);
      return {
        ...this.result(
          true,
          "Bangla QR generated successfully",
          id,
          r.redirect_url ?? r.checkout_url ?? image,
          { ...r, qr_string: qr, qr_image: image },
          amount,
          "BDT",
        ),
        qr_payload: qr,
        qr_image_url: image,
      };
    });
  }
  async verify(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? d.tran_id;
      if (!id)
        return this.result(
          false,
          "Transaction ID is required for Bangla QR verification.",
        );
      if (!this.c("verify_url"))
        return this.result(
          false,
          "Bangla QR acquirer verification URL is required",
          id,
        );
      const r = await this.json("POST", this.c("verify_url"), {
        merchant_id: this.c("merchant_id"),
        transaction_id: id,
      });
      return ["SUCCESS", "PAID", "COMPLETED"].includes(
        upper(r.status ?? r.payment_status),
      )
        ? this.result(
            true,
            "Payment verified successfully via Bangla QR",
            id,
            null,
            r,
            number(r.amount),
            "BDT",
          )
        : this.result(
            false,
            "Bangla QR payment not completed or pending",
            id,
            null,
            r,
          );
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      "Bangla QR refunds must be processed through the acquirer bank merchant portal.",
      id,
    );
  }
  async webhook(d: Data) {
    const sig = this.header("x-banglaqr-signature"),
      secret = this.c("secret_key");
    if (!secret || !sig || !equal(hmac("sha256", sortedJson(d), secret), sig))
      return this.result(
        false,
        "Invalid Bangla QR webhook signature",
        null,
        null,
        d,
      );
    const id = d.transaction_id ?? d.tran_id ?? d.bill_number ?? null,
      s = upper(d.status ?? d.payment_status);
    return ["SUCCESS", "PAID", "COMPLETED", "0000"].includes(s)
      ? this.result(
          true,
          "Bangla QR Webhook: Payment confirmed",
          id,
          null,
          d,
          number(d.amount),
          "BDT",
        )
      : this.result(false, "Bangla QR Webhook status: " + s, id, null, d);
  }
}
