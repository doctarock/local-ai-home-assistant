// Nova Identity: who Nova is and whom it trusts.
//   - persona (lib/persona.js): name, avatar, sky and preferred voices, filled into Nova's config
//     once where it still holds the runtime's generic defaults
//   - trust policy (lib/trust.js): matching email senders to the user's trust records, the
//     "[nova]: ..." mail command prefix (following the persona name), what each trust level may do
//
// nova-runtime hands over its config and voice-pattern accessors ("nova:identity:host") and uses
// the trust policy attached here ("nova:identity:attach"). Without this plugin Nova keeps the
// generic name and treats every sender as unknown.

import { applyPersonaDefaults, personaName } from "./lib/persona.js";
import { createNovaTrust } from "./lib/trust.js";

const MANIFEST = {
  schemaVersion: 1,
  // After nova-runtime (5), which loads Nova's config during its init.
  startupPriority: 6,
  permissions: {
    routes: false,
    uiPanels: false,
    data: true,
    capabilities: [],
    hooks: [],
    runtimeContext: [],
    tools: []
  },
  compatibility: { coreApiMin: "1.7.0", coreApiMax: "" },
  dependencies: {
    requiredCapabilities: ["nova:identity:host", "nova:identity:attach"],
    optionalCapabilities: []
  },
  security: { isolation: "inprocess" }
};

export default function createNovaIdentityPlugin() {
  return {
    id: "nova-identity",
    name: "Nova Identity",
    version: "0.1.0",
    description: "Nova's persona (name, avatar, sky, voices) and trust policy for email, voice and phone sources.",
    manifest: MANIFEST,

    async init(api) {
      const host = await api.getCapability("nova:identity:host")();

      // Persona: once per install; later edits (even back to a generic value) are the user's.
      const state = (await api.data.readJson("persona", null)) || {};
      if (!state.appliedAt) {
        const current = host.getObserverConfig() || {};
        const { app, changed } = applyPersonaDefaults(current.app);
        if (changed.length) {
          host.setObserverConfig({ ...current, app });
          await host.saveObserverConfig();
          console.log(`[nova-identity] persona applied: ${changed.join(", ")}`);
        }
        await api.data.writeJson("persona", { appliedAt: new Date().toISOString(), changed });
      }

      const trust = createNovaTrust({
        getObserverConfig: host.getObserverConfig,
        getVoicePatternStore: host.getVoicePatternStore,
        getPersonaName: () => personaName(host.getObserverConfig()?.app),
        hashRef: host.hashRef,
        compactTaskText: host.compactTaskText
      });
      await api.getCapability("nova:identity:attach")({ trust });
    }
  };
}
