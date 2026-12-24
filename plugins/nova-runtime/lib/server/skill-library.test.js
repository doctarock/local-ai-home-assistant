import test from "node:test";
import assert from "node:assert/strict";
import { parseClawhubSearchResults } from "./skill-library.js";

test("ClawHub search output parses in both the table format (0.26+) and the older format", () => {
  const table = [
    "- Searching",
    "tinyfish                      @tinyfish      Tinyfish            9 installs / 60d",
    "browser-automation            @peytoncasper  Browser Automation  4 installs / 60d",
    "browser-automation            @thcjp         browser-automation  0 installs / 60d"
  ].join("\n");
  assert.deepEqual(parseClawhubSearchResults(table), [
    { slug: "tinyfish", owner: "tinyfish", summary: "Tinyfish", installs: 9, score: 9 },
    { slug: "browser-automation", owner: "peytoncasper", summary: "Browser Automation", installs: 4, score: 4 },
    { slug: "browser-automation", owner: "thcjp", summary: "browser-automation", installs: 0, score: 0 }
  ]);
  assert.deepEqual(parseClawhubSearchResults("browser-automation  Drive a headless browser  (0.82)"), [
    { slug: "browser-automation", summary: "Drive a headless browser", score: 0.82 }
  ]);
});
