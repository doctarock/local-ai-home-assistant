import test from "node:test";
import assert from "node:assert/strict";
import { NOVA_PERSONA, applyPersonaDefaults, personaName } from "./persona.js";
import { createNovaTrust } from "./trust.js";

test("persona fills only generic defaults", () => {
  const fresh = applyPersonaDefaults({ botName: "Agent", avatarModelPath: "/assets/characters/Nova.glb", backgroundImagePath: "", voicePreferences: [] });
  assert.deepEqual(fresh.changed, ["botName", "backgroundImagePath", "voicePreferences"]);
  assert.equal(fresh.app.botName, "Nova");
  assert.equal(fresh.app.backgroundImagePath, NOVA_PERSONA.backgroundImagePath);
  assert.equal(fresh.app.voicePreferences.length, 8);

  const custom = applyPersonaDefaults({ botName: "Juno", avatarModelPath: "/a.glb", backgroundImagePath: "/b.png", voicePreferences: ["Aria"] });
  assert.deepEqual(custom.changed, []);
  assert.equal(custom.app.botName, "Juno");
  assert.equal(personaName({}), "Nova");
});

function trustFor(config, name = "Nova") {
  return createNovaTrust({
    getObserverConfig: () => config,
    getVoicePatternStore: () => ({ profiles: [] }),
    getPersonaName: () => name,
    hashRef: (value = "") => `h${String(value).length}`
  });
}

test("trust policy: sender matching, levels and the mail command prefix", () => {
  const trust = trustFor({ app: { trust: { records: [
    { label: "Sam", email: "sam@example.com", aliases: ["Sammy"], trustLevel: "trusted" },
    { label: "Lee", email: "lee@example.com", trustLevel: "known" }
  ] } } }, "Juno");
  assert.equal(trust.assessEmailSourceIdentity({ fromAddress: "SAM@example.com" }).trustLevel, "trusted");
  assert.equal(trust.assessEmailSourceIdentity({ fromName: "sammy" }).matchedBy, "alias");
  assert.equal(trust.assessEmailSourceIdentity({ fromAddress: "lee@example.com" }).trustLevel, "known");
  assert.equal(trust.assessEmailSourceIdentity({ fromAddress: "x@y.z" }).trustLevel, "unknown");
  assert.equal(trust.getSourceTrustPolicy("trusted").canExecuteCommands, true);
  assert.equal(trust.getSourceTrustPolicy("known").replyMode, "safe_only");
  assert.equal(trust.getSourceTrustPolicy("whatever").requiresUserDecision, true);
  // The prefix follows the persona name, and "nova" keeps working.
  assert.deepEqual(trust.inspectMailCommand({ subject: "[juno]: water the plants" }), { detected: true, text: "water the plants" });
  assert.deepEqual(trust.inspectMailCommand({ text: "Nova - book the dentist\nthanks" }), { detected: true, text: "book the dentist" });
  assert.equal(trust.inspectMailCommand({ subject: "Novak: hello" }).detected, false);
  assert.equal(trust.sanitizeTrustRecordForConfig({ label: "V", signature: [0.1] }).signature.length, 0);
});
