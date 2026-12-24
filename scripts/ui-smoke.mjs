#!/usr/bin/env node
// Loads the Nova UI in headless Chromium and reports console errors, failed requests and HTTP
// errors, plus a screenshot. Usage: node scripts/ui-smoke.mjs <baseUrl> <screenshot.png>
import { chromium } from "playwright";

const [base = "http://127.0.0.1:3220", shot = "ui-smoke.png"] = process.argv.slice(2);
const browser = await chromium.launch({ channel: process.env.UI_SMOKE_CHANNEL || "msedge" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems = [];
page.on("console", (msg) => { if (msg.type() === "error") problems.push(`console: ${msg.text().slice(0, 240)}`); });
page.on("pageerror", (error) => problems.push(`pageerror: ${String(error?.message || error).slice(0, 240)}`));
page.on("requestfailed", (req) => problems.push(`failed: ${req.method()} ${req.url()} ${req.failure()?.errorText || ""}`));
page.on("response", (res) => { if (res.status() >= 400) problems.push(`http ${res.status()}: ${res.request().method()} ${res.url()}`); });
await page.goto(base, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(8000);
const tabs = await page.$$eval("[data-tab], .tab-button, nav button", (els) => els.map((el) => el.textContent.trim()).filter(Boolean).slice(0, 30));
await page.screenshot({ path: shot });
console.log(`title: ${await page.title()}`);
console.log(`tabs: ${tabs.join(" | ")}`);
console.log(`problems (${problems.length}):`);
for (const p of [...new Set(problems)]) console.log(`  ${p}`);
await browser.close();
