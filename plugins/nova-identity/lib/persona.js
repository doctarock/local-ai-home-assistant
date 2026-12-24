// Nova's default persona: what makes a fresh Nova look and sound like Nova rather than the
// generic agent the runtime starts as. Applied once, only to fields still at the runtime's
// generic defaults, so anything the user has set is left alone (and stays theirs afterwards).

export const NOVA_PERSONA = Object.freeze({
  botName: "Nova",
  avatarModelPath: "/assets/characters/Nova.glb",
  backgroundImagePath: "/assets/skies/sky-rainbow.png",
  voicePreferences: Object.freeze(["Zira", "Catherine", "Aria", "Jenny", "Libby", "Natasha", "Sonia", "Hazel"])
});

// The runtime's generic values (observer-core-state.js createInitialObserverConfig).
const GENERIC = {
  botName: (value) => !String(value || "").trim() || String(value).trim() === "Agent",
  avatarModelPath: (value) => !String(value || "").trim(),
  backgroundImagePath: (value) => !String(value || "").trim(),
  voicePreferences: (value) => !Array.isArray(value) || value.length === 0
};

// Returns the next app config and the fields that changed (empty when nothing to do).
export function applyPersonaDefaults(app = {}, persona = NOVA_PERSONA) {
  const next = { ...(app && typeof app === "object" ? app : {}) };
  const changed = [];
  for (const [field, isGeneric] of Object.entries(GENERIC)) {
    if (!(field in persona) || !isGeneric(next[field])) continue;
    next[field] = Array.isArray(persona[field]) ? [...persona[field]] : persona[field];
    changed.push(field);
  }
  return { app: next, changed };
}

export function personaName(app = {}) {
  return String(app?.botName || "").trim() || NOVA_PERSONA.botName;
}
