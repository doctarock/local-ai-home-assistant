// Who Nova trusts and what each trust level may do. The records (people, their emails, phone
// numbers and voice profiles) are the user's, in Nova's config (app.trust) and voice pattern
// store; the normalizers are Genesis's (genesis-runtime/compat/trust). This is the policy:
//   - matching an email sender to a trust record (address, then alias)
//   - mail commands: a subject or first line starting "[<name>]:" or "<name>:" (the persona
//     name, and "nova"), e.g. "[nova]: book the dentist"
//   - per level: trusted senders can run commands and see confidential replies, known senders
//     get safe replies, unknown senders get none and need the user's decision
import * as trust from "genesis-runtime/compat/trust";

const escapeRegex = (value = "") => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function createNovaTrust({
  getObserverConfig = () => ({}),
  getVoicePatternStore = () => ({}),
  getPersonaName = () => "Nova",
  hashRef,
  compactTaskText = (value = "", max = 600) => String(value || "").slice(0, max)
} = {}) {
  const options = () => ({ hashRef, compactTaskText });

  function getAppTrustConfig() {
    const voiceProfiles = getVoicePatternStore()?.profiles;
    return trust.normalizeAppTrustConfig(getObserverConfig()?.app?.trust, {
      ...options(),
      voiceProfiles: Array.isArray(voiceProfiles) ? voiceProfiles : []
    });
  }

  function getTrustedEmailSourceRecords() {
    const sources = getAppTrustConfig().emailSources;
    return Array.isArray(sources) ? sources : [];
  }

  function findMatchingEmailTrustSource({ fromName = "", fromAddress = "" } = {}) {
    const normalizedAddress = String(fromAddress || "").trim().toLowerCase();
    const normalizedName = String(fromName || "").trim().toLowerCase();
    if (!normalizedAddress && !normalizedName) return null;
    for (const source of getTrustedEmailSourceRecords()) {
      if (source.email && source.email === normalizedAddress) return { source, matchedBy: "email" };
      if (Array.isArray(source.aliases) && source.aliases.some((alias) => alias.toLowerCase() === normalizedName)) {
        return { source, matchedBy: "alias" };
      }
    }
    return null;
  }

  function assessEmailSourceIdentity({ fromName = "", fromAddress = "" } = {}) {
    const normalizedAddress = String(fromAddress || "").trim().toLowerCase();
    const normalizedName = String(fromName || "").trim();
    const match = findMatchingEmailTrustSource({ fromName, fromAddress });
    if (!match) {
      return { kind: "email", label: normalizedName || normalizedAddress || "Unknown sender", email: normalizedAddress, sourceId: "", matchedBy: "", trustLevel: "unknown" };
    }
    return {
      kind: "email",
      label: match.source.label || normalizedName || normalizedAddress || "Known sender",
      email: normalizedAddress || match.source.email,
      sourceId: match.source.id,
      matchedBy: match.matchedBy,
      trustLevel: trust.normalizeTrustLevel(match.source.trustLevel, "known"),
      notes: match.source.notes || ""
    };
  }

  function commandPrefixPattern() {
    const names = [...new Set(["nova", String(getPersonaName() || "").trim().toLowerCase()].filter(Boolean))].map(escapeRegex);
    return new RegExp(`^\\s*(?:\\[(?:${names.join("|")})\\]|(?:${names.join("|")}))\\s*(?:[:,\\-]|[–—])\\s*(.+)$`, "i");
  }

  function inspectMailCommand(message = {}) {
    const pattern = commandPrefixPattern();
    const subject = String(message.subject || "").trim();
    const bodyLine = String(message.text || "").trim().split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
    const commandText = String(subject.match(pattern)?.[1] || bodyLine.match(pattern)?.[1] || "").trim();
    return { detected: Boolean(commandText), text: compactTaskText(commandText, 600) };
  }

  function getSourceTrustPolicy(level = "unknown") {
    const trustLevel = trust.normalizeTrustLevel(level, "unknown");
    if (trustLevel === "trusted") {
      return { trustLevel, canExecuteCommands: true, canRespond: true, canShareConfidential: true, requiresUserDecision: false, replyMode: "full" };
    }
    if (trustLevel === "known") {
      return { trustLevel, canExecuteCommands: false, canRespond: true, canShareConfidential: false, requiresUserDecision: false, replyMode: "safe_only" };
    }
    return { trustLevel, canExecuteCommands: false, canRespond: false, canShareConfidential: false, requiresUserDecision: true, replyMode: "none" };
  }

  // Trust records saved into config carry no voice signature (those stay in the pattern store).
  function sanitizeTrustRecordForConfig(entry = {}, index = 0) {
    return { ...trust.normalizeCombinedTrustRecord(entry, index, options()), signature: [] };
  }

  return {
    assessEmailSourceIdentity,
    findMatchingEmailTrustSource,
    getAppTrustConfig,
    getSourceTrustPolicy,
    getTrustedEmailSourceRecords,
    inspectMailCommand,
    sanitizeTrustRecordForConfig
  };
}
