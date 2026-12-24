import { readFileSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { codes, metadata } from "./registry.js";
import { loadConfig, mapping } from "./config.js";
import type { Config, Data } from "./core.js";
export interface Setting {
  code: string;
  name: string;
  category: string;
  is_active: boolean;
  is_sandbox: boolean;
  is_default: boolean;
  sort_order: number;
  credentials?: string;
}
export class Settings {
  rows: Setting[];
  constructor(
    readonly env: NodeJS.ProcessEnv = process.env,
    readonly path?: string,
  ) {
    this.rows = codes.map((code, i) => ({
      code,
      ...metadata[code],
      is_active: false,
      is_sandbox: true,
      is_default: false,
      sort_order: i + 1,
    }));
    if (path) {
      try {
        const rows = JSON.parse(readFileSync(path, "utf8"));
        if (
          !Array.isArray(rows) ||
          rows.length !== 16 ||
          rows.some((r: any) => !codes.includes(r.code))
        )
          throw Error("Invalid settings");
        this.rows = rows;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
    }
    // Repair older settings that marked an inactive gateway as the default.
    for (const row of this.rows) if (!row.is_active) row.is_default = false;
  }
  key() {
    const key = this.env.AIDLY_SETTINGS_KEY ?? "";
    if (!/^[0-9a-f]{64}$/i.test(key))
      throw Error("AIDLY_SETTINGS_KEY must contain 64 hex characters");
    return Buffer.from(key, "hex");
  }
  decrypt(value?: string): Config {
    if (!value) return {};
    const [iv, tag, body] = value.split(".");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.key(),
      Buffer.from(iv, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tag, "hex"));
    return JSON.parse(
      Buffer.concat([
        decipher.update(Buffer.from(body, "hex")),
        decipher.final(),
      ]).toString(),
    );
  }
  encrypt(value: Config) {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", this.key(), iv);
    const body = Buffer.concat([
      cipher.update(JSON.stringify(value)),
      cipher.final(),
    ]);
    return [iv, cipher.getAuthTag(), body]
      .map((v) => v.toString("hex"))
      .join(".");
  }
  config(code: string): Config {
    const row = this.rows.find((r) => r.code === code);
    return {
      ...loadConfig(code, this.env),
      ...this.decrypt(row?.credentials),
      ...(row ? { sandbox: row.is_sandbox } : {}),
    };
  }
  publicRows() {
    return this.rows.map(({ credentials, ...row }) => row);
  }
  save() {
    if (!this.path) return;
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    const temporary = this.path + ".tmp";
    writeFileSync(temporary, JSON.stringify(this.rows), { mode: 0o600 });
    renameSync(temporary, this.path);
  }
  update(code: string, action: string, data: Data): Data {
    const rows = structuredClone(this.rows),
      row = rows.find((r) => r.code === code);
    if (!row) throw Error("Unknown gateway");
    let message = "";
    const bool = (v: unknown) =>
      v === true || v === 1 || v === "1" || v === "true" || v === "on";
    const select = () => {
      rows.forEach((r) => (r.is_default = false));
      row.is_default = true;
      row.is_active = true;
    };
    if (action === "toggle") {
      row.is_active = !row.is_active;
      message = `${row.name} is now ${row.is_active ? "Active" : "Inactive"}`;
    } else if (action === "default") {
      if (row.is_default) {
        row.is_default = false;
        message = `${row.name} is no longer the default gateway.`;
      } else {
        select();
        message = `${row.name} set as default gateway.`;
      }
    } else {
      const credentials = this.decrypt(row.credentials);
      for (const [key, value] of Object.entries(data.credentials ?? {})) {
        if (
          !Object.hasOwn(mapping[code] ?? {}, key) ||
          typeof value !== "string"
        )
          continue;
        if (/password|secret|key/.test(key) && value === "") continue;
        credentials[key] = value;
      }
      if (Object.keys(credentials).length)
        row.credentials = this.encrypt(credentials);
      row.is_active = bool(data.is_active);
      row.is_sandbox = bool(data.is_sandbox);
      if (data.is_default !== undefined) {
        if (bool(data.is_default) && row.is_active) select();
        else row.is_default = false;
      }
      message = `Settings for ${row.name} updated successfully!`;
    }
    if (!row.is_active) row.is_default = false;
    const previous = this.rows;
    this.rows = rows;
    try {
      this.save();
    } catch (e) {
      this.rows = previous;
      throw e;
    }
    return {
      success: true,
      ...(action === "toggle" ? { is_active: row.is_active } : {}),
      message,
    };
  }
}
