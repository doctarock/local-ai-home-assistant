#!/usr/bin/env node
// Clicks through every Nova UI tab and subtab (including tabs plugins add) in Edge or Chromium and
// reports, per tab, failed requests, HTTP errors, console errors and page errors. It only
// switches tabs; it never presses action buttons.
// Usage: node scripts/ui-crawl.mjs <baseUrl> [screenshotDir]
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const [base = "http://127.0.0.1:3220", shotDir = ""] = process.argv.slice(2);
const browser = await chromium.launch({ channel: process.env.UI_SMOKE_CHANNEL || "msedge" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
let where = "load";
const problems = [];
const note = (kind, text) => problems.push({ where, kind, text: String(text).slice(0, 260) });
page.on("console", (msg) => { if (msg.type() === "error") note("console", msg.text()); });
page.on("pageerror", (error) => note("pageerror", error?.message || error));
page.on("requestfailed", (req) => {
  const reason = req.failure()?.errorText || "";
  if (/ERR_ABORTED/.test(reason) && /\/events|stream|sse/i.test(req.url())) return; // closed streams on navigation
  note("failed", `${req.method()} ${req.url()} ${reason}`);
});
page.on("response", (res) => { if (res.status() >= 400) note(`http ${res.status()}`, `${res.request().method()} ${res.url()}`); });

if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
const snap = async (name) => { if (shotDir) await page.screenshot({ path: path.join(shotDir, `${name.replace(/[^a-z0-9-]+/gi, "_")}.png`) }); };

await page.goto(base, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(6000);
await snap("00-load");

const visited = [];
const tabs = await page.$$eval("[data-tab-target], .tab-button", (els) => [...new Set(els.map((el) => el.getAttribute("data-tab-target") || el.textContent.trim()).filter(Boolean))]);
for (const tab of tabs) {
  where = `tab:${tab}`;
  const button = page.locator(`[data-tab-target="${tab}"]`).first();
  const target = (await button.count()) ? button : page.locator(".tab-button", { hasText: tab }).first();
  try {
    await target.click({ timeout: 3000 });
  } catch (error) {
    note("click", `could not open tab ${tab}: ${error.message.split("\n")[0]}`);
    continue;
  }
  await page.waitForTimeout(1500);
  visited.push(where);
  await snap(where);
  // Subtabs: any visible button whose data attribute names a subtab target, or a plugin subtab button.
  const subtabs = await page.$$eval("button", (els) => els
    .filter((el) => el.offsetParent !== null)
    .map((el) => {
      const attr = [...el.attributes].find((a) => /subtab-target$/.test(a.name));
      if (attr) return { selector: `[${attr.name}="${attr.value}"]`, label: attr.value };
      if (/subtab-button/.test(el.className) && el.textContent.trim()) return { selector: null, className: el.className.split(/\s+/).find((c) => /subtab-button/.test(c)), label: el.textContent.trim() };
      return null;
    })
    .filter(Boolean));
  for (const sub of subtabs) {
    where = `tab:${tab} > ${sub.label}`;
    const locator = sub.selector ? page.locator(sub.selector).first() : page.locator(`.${sub.className}`, { hasText: sub.label }).first();
    // Nested subtabs belong to a panel an earlier click may have hidden.
    if (!(await locator.isVisible().catch(() => false))) continue;
    try {
      await locator.click({ timeout: 2000 });
      await page.waitForTimeout(1200);
      visited.push(where);
      await snap(where);
    } catch (error) {
      note("click", `could not open subtab ${sub.label}: ${error.message.split("\n")[0]}`);
    }
  }
}

console.log(`visited ${visited.length} views`);
const seen = new Set();
const unique = problems.filter((p) => { const key = `${p.kind}|${p.text}`; if (seen.has(key)) return false; seen.add(key); return true; });
console.log(`problems (${unique.length}):`);
for (const p of unique) console.log(`  [${p.where}] ${p.kind}: ${p.text}`);
await browser.close();
process.exitCode = unique.length ? 1 : 0;
