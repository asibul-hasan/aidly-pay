import { readiness } from "./readiness.js";
import { mapping } from "./config.js";
import type { Settings } from "./settings.js";
const esc = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const label = (key: string) =>
  key
    .split("_")
    .map(
      (part) =>
        ({ url: "URL", id: "ID", api: "API", ipn: "IPN", mcc: "MCC" })[part] ??
        part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join(" ");
export interface AdminView {
  openCode?: string;
  feedback?: { code: string; message: string; error?: boolean };
}
export function adminHtml(
  settings: Settings,
  prefix: string,
  view: AdminView = {},
): string {
  const rows = settings.publicRows();
  const active = rows.filter((row) => row.is_active).length;
  const opened = view.feedback?.code ?? view.openCode;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Payment gateways · aidly-pay</title><style>
:root{color-scheme:light;--ink:#192522;--muted:#64716c;--line:#e2e7e4;--green:#17664e;--paper:#fff}*{box-sizing:border-box}body{margin:0;background:#f8faf9;color:var(--ink);font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}a{color:inherit}button,input,textarea{font:inherit}header{border-bottom:1px solid var(--line);background:var(--paper)}.bar{max-width:1040px;margin:auto;padding:22px 28px;display:flex;justify-content:space-between;align-items:center}.brand{font-size:19px;font-weight:700;text-decoration:none;letter-spacing:-.6px;display:flex;align-items:center;gap:10px}.brand-mark{display:grid;place-items:center;width:29px;height:29px;border-radius:8px;background:var(--green);color:white;font-size:17px}.subtle{color:var(--muted);font-size:12px}main{max-width:1040px;margin:0 auto;padding:48px 28px 64px}.intro{margin-bottom:30px}h1{font-size:30px;line-height:1.2;letter-spacing:-1px;font-weight:600;margin:0 0 10px}p{color:var(--muted);margin:0}.overview{display:flex;gap:18px;margin-top:22px;color:var(--muted);font-size:13px}.overview strong{color:var(--ink);font-weight:600}.list{border:1px solid var(--line);border-radius:12px;background:var(--paper);overflow:hidden}.list-heading{padding:15px 22px;border-bottom:1px solid var(--line);font-size:12px;font-weight:600;color:var(--muted);display:flex;justify-content:space-between}.gateway+.gateway{border-top:1px solid var(--line)}summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:14px;padding:20px 22px;min-height:80px}summary::-webkit-details-marker{display:none}summary:hover{background:#f9fbfa}.monogram{width:36px;height:36px;display:grid;place-items:center;background:#f1f4f2;border:1px solid var(--line);border-radius:9px;font-size:12px;font-weight:600;flex-shrink:0}.identity{min-width:0;flex:1}.name{font-weight:600;display:block}.category{font-size:12px;color:var(--muted);margin-top:2px;display:block}.badges{display:flex;gap:8px;align-items:center}.badge{border:1px solid var(--line);color:var(--muted);padding:3px 9px;border-radius:5px;font-size:11px;font-weight:500;white-space:nowrap}.active{background:#edf7f1;border-color:#d5eade;color:#226447}.default{background:#f4f6f5;color:var(--ink)}.chevron{width:8px;height:8px;border-right:1.5px solid var(--muted);border-bottom:1.5px solid var(--muted);transform:rotate(-45deg);margin:0 3px 0 12px;transition:transform .15s}details[open] .chevron{transform:rotate(45deg)}details[open]>summary{background:#f8faf9;border-bottom:1px solid var(--line)}.editor{padding:25px 24px 24px 72px}.options{display:flex;gap:24px;flex-wrap:wrap;padding-bottom:22px}.option{display:flex;align-items:center;gap:8px;font-size:13px}.option input{width:16px;height:16px;accent-color:var(--green);margin:0}.fields{display:grid;grid-template-columns:1fr 1fr;gap:18px 22px;margin:18px 0 24px}.field{display:flex;flex-direction:column;gap:7px;font-size:12px;font-weight:500}.field input,.field textarea{width:100%;min-width:0;background:white;border:1px solid #ced7d1;border-radius:6px;padding:10px 12px;color:var(--ink);font-size:13px;font-weight:400}.field textarea{min-height:96px;resize:vertical}.field input::placeholder,.field textarea::placeholder{color:#64716c;opacity:1}.field:has(textarea){grid-column:1/-1}:focus-visible{outline:2px solid var(--green);outline-offset:3px}.hint{font-size:12px;max-width:640px}.actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.actions form{margin:0}button{cursor:pointer;border:1px solid #ced7d1;background:white;color:var(--ink);border-radius:6px;padding:9px 15px;font-size:12px;font-weight:600}button:hover{background:#f0f4f1}.primary{background:var(--green);border-color:var(--green);color:white}.primary:hover{background:#10543f}.feedback{padding:12px 14px;margin:0 0 20px;border:1px solid #d5eade;border-radius:6px;background:#edf7f1;color:#226447}.feedback.error{background:#fff4f1;border-color:#edcdc4;color:#873b2a}.footer{font-size:12px;margin-top:22px;color:var(--muted)}@media(max-width:640px){.bar{padding:18px 20px}main{padding:32px 16px}.bar .subtle{display:none}h1{font-size:26px}summary{padding:16px 14px;gap:10px;flex-wrap:wrap}.monogram{display:none}.badges{gap:5px;flex-wrap:wrap;flex-basis:100%;order:3}.badge{padding:3px 6px}.editor{padding:20px 16px}.fields{grid-template-columns:1fr}.options{gap:16px}.chevron{margin-left:auto}.list-heading{padding:14px}.name{font-size:13px}.overview{gap:14px}}
</style></head><body><header><div class="bar"><a class="brand" href="${esc(prefix)}"><span class="brand-mark" aria-hidden="true">a</span>aidly-pay</a><span class="subtle">Payment settings</span></div></header><main><div class="intro"><h1>Payment gateways</h1><p>Choose how your customers pay.</p><div class="overview"><span><strong>${rows.length}</strong> gateways</span><span><strong>${active}</strong> enabled</span><span><strong>${rows.length - active}</strong> inactive</span></div></div>${view.feedback ? `<div class="feedback ${view.feedback.error ? "error" : ""}" role="${view.feedback.error ? "alert" : "status"}">${esc(view.feedback.message)}</div>` : ""}<div class="list"><div class="list-heading"><span>Gateway</span><span>Select to configure</span></div>${rows
    .map((row) => {
      const config = settings.config(row.code);
      const state = readiness(row.code, config);
      const name = esc(row.name),
        action = esc(prefix + "/" + row.code);
      const fields = Object.keys(mapping[row.code])
        .filter((k) => k !== "sandbox")
        .map((k) => {
          const secret = /key|secret|password/.test(k),
            value = secret ? "" : esc(String(config[k] ?? ""));
          const input =
            k === "private_key" || k === "public_key"
              ? `<textarea name="credentials[${k}]" autocomplete="off" spellcheck="false" placeholder="Leave blank to keep current value"></textarea>`
              : `<input name="credentials[${k}]" type="${secret ? "password" : "text"}" value="${value}" autocomplete="off" ${secret ? 'placeholder="Leave blank to keep current value"' : ""}>`;
          return `<label class="field">${label(k)}${input}</label>`;
        })
        .join("");
      return `<details class="gateway" id="${esc(row.code)}"${opened === row.code ? " open" : ""}><summary><span class="monogram" aria-hidden="true">${esc(
        row.name
          .replace(/[^A-Za-z]/g, "")
          .slice(0, 2)
          .toUpperCase(),
      )}</span><span class="identity"><span class="name">${name}</span><span class="category">${esc(row.category)}</span></span><span class="badges"><span class="badge">${state.configured ? "Configured" : "Needs credentials"}</span>${row.is_default ? '<span class="badge default">Default</span>' : ""}<span class="badge environment">${row.is_sandbox ? "Sandbox" : "Live"}</span><span class="badge ${row.is_active ? "active" : ""}">${row.is_active ? "Enabled" : "Inactive"}</span></span><span class="chevron" aria-hidden="true"></span></summary><div class="editor"><form method="post" action="${action}"><div class="options"><label class="option"><input type="checkbox" name="is_active" ${row.is_active ? "checked" : ""}>Enable gateway</label><label class="option"><input type="checkbox" name="is_sandbox" ${row.is_sandbox ? "checked" : ""}>Sandbox mode</label><input type="hidden" name="is_default" value="0"><label class="option"><input type="checkbox" name="is_default" ${row.is_default ? "checked" : ""}>Default gateway</label></div><p class="hint">${state.configured ? "Required checkout settings are present. Provider access has not been tested." : `Missing: ${esc(state.missing.map(label).join(", "))}.`} Use sandbox credentials for testing. Leave secret fields blank to keep their saved values. Disabling a gateway also removes its default status.</p><div class="fields">${fields}</div><div class="actions"><button class="primary" type="submit">Save changes</button></div></form></div></details>`;
    })
    .join(
      "",
    )}</div><p class="footer">Select a gateway to manage credentials and payment preferences.</p></main></body></html>`;
}
