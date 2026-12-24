import { Base, number, lower, type Data } from "../core.js";
export class Bkash extends Base {
  constructor(
    readonly variant: "bkash_tokenize" | "bkash_pwg",
    ...args: ConstructorParameters<typeof Base>
  ) {
    super(...args);
  }
  base() {
    return this.variant === "bkash_tokenize"
      ? `https://tokenized.${this.sandbox ? "sandbox" : "pay"}.bka.sh/v1.2.0-beta/tokenized`
      : `https://pay.${this.sandbox ? "sandbox." : ""}bka.sh/v1.2.0-beta/tokenized`;
  }
  async token() {
    const r = await this.json(
      "POST",
      this.base() + "/checkout/token/grant",
      { app_key: this.c("app_key"), app_secret: this.c("app_secret") },
      { username: this.c("username"), password: this.c("password") },
    );
    if (!r.id_token) throw Error("Token unavailable");
    return { Authorization: r.id_token, "X-APP-Key": this.c("app_key") };
  }
  async pay(d: Data) {
    return this.safe(async () => {
      const id = d.transaction_id ?? this.id();
      const h = await this.token();
      const r = await this.json(
        "POST",
        this.base() + "/checkout/create",
        {
          mode: "0011",
          payerReference: " ",
          callbackURL: this.callback(
            "callback_url",
            `/payment/${this.variant}/callback`,
          ),
          amount: d.amount,
          currency: d.currency ?? "BDT",
          intent: "sale",
          merchantInvoiceNumber: id,
        },
        h,
      );
      return r.statusCode === "0000" && r.bkashURL
        ? this.result(
            true,
            "Payment created successfully",
            id,
            r.bkashURL,
            r,
            Number(d.amount),
            d.currency ?? "BDT",
          )
        : this.result(
            false,
            r.statusMessage ??
              (this.variant === "bkash_tokenize"
                ? "Failed to create bKash tokenized payment"
                : "Failed to create payment via bKash PWG"),
            id,
            null,
            r,
          );
    }, d.transaction_id ?? null);
  }
  async verify(d: Data) {
    return this.safe(async () => {
      const id = d.paymentID ?? d.payment_id;
      if (!id || (this.variant === "bkash_tokenize" && !d.status))
        return this.result(
          false,
          this.variant === "bkash_tokenize"
            ? "paymentID and status are required for verify."
            : "paymentID is required for verify.",
        );
      if (this.variant === "bkash_tokenize" && lower(d.status) !== "success")
        return this.result(
          false,
          "Status returned was not success: " + d.status,
          null,
          null,
          d,
        );
      const h = await this.token();
      const r = await this.json(
        "POST",
        this.base() + "/checkout/execute",
        { paymentID: id },
        h,
      );
      return r.statusCode === "0000" && r.trxID
        ? this.result(
            true,
            "Payment execution successful",
            r.trxID,
            null,
            r,
            number(r.amount),
            r.currency ?? "BDT",
          )
        : this.result(
            false,
            "Verification failed: " + (r.statusMessage ?? "Unknown error"),
            null,
            null,
            r,
          );
    });
  }
  async refund(id: string) {
    return this.result(
      false,
      this.variant === "bkash_tokenize"
        ? "bKash Tokenize refund requires further implementation logic"
        : "bKash PWG refund pending logic",
      id,
    );
  }
  async webhook(_d: Data) {
    return this.result(false, "bKash webhook pending validation logic");
  }
}
