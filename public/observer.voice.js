function refreshKnownVoices() {
  if (!("speechSynthesis" in window)) {
    knownVoices = [];
    return knownVoices;
  }
  knownVoices = window.speechSynthesis.getVoices();
  return knownVoices;
}

function unlockSpeech() {
  speechUnlocked = true;
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.resume();
    } catch {
      // ignore browser-specific failures
    }
  }
}

const VOICE_FINGERPRINT_SAMPLE_INTERVAL_MS = 120;
const VOICE_FINGERPRINT_RETENTION_MS = 60000;
const VOICE_FINGERPRINT_CAPTURE_MS = 3200;
const VOICE_FINGERPRINT_BINS = 24;
const TRUSTED_VOICE_GRACE_MS = 5 * 60 * 1000;

function getConfiguredVoiceTrustProfiles() {
  const profiles = runtimeOptions?.app?.trust?.voiceProfiles;
  return Array.isArray(profiles) ? profiles : [];
}

function hasConfiguredVoiceTrustProfiles() {
  return getConfiguredVoiceTrustProfiles().length > 0;
}

function getEffectiveVoiceSourceIdentity() {
  const graceIdentity = getTrustedVoiceGraceIdentity();
  if (graceIdentity) {
    return graceIdentity;
  }
  return latestVoiceSourceIdentity;
}

function isVoiceIdentityTrusted(sourceIdentity = null) {
  if (!sourceIdentity || typeof sourceIdentity !== "object") {
    return false;
  }
  return isTrustLevelAtLeast(sourceIdentity?.trustLevel, getVoiceCommandMinimumLevel());
}

function getTrustedVoiceGraceIdentity() {
  if (!trustedVoiceGraceIdentity || Date.now() >= Number(trustedVoiceGraceUntil || 0)) {
    trustedVoiceGraceIdentity = null;
    trustedVoiceGraceUntil = 0;
    return null;
  }
  return trustedVoiceGraceIdentity;
}

function refreshTrustedVoiceGrace(sourceIdentity = null) {
  if (!hasConfiguredVoiceTrustProfiles() || !isVoiceIdentityTrusted(sourceIdentity)) {
    return null;
  }
  trustedVoiceGraceIdentity = {
    ...sourceIdentity,
    trustedGrace: true,
    trustedGraceUntil: Date.now() + TRUSTED_VOICE_GRACE_MS
  };
  trustedVoiceGraceUntil = trustedVoiceGraceIdentity.trustedGraceUntil;
  return trustedVoiceGraceIdentity;
}

function formatTrustedVoiceGraceRemaining() {
  const remainingMs = Math.max(0, Number(trustedVoiceGraceUntil || 0) - Date.now());
  if (!remainingMs) {
    return "";
  }
  const remainingMinutes = Math.floor(remainingMs / 60000);
  const remainingSeconds = Math.ceil((remainingMs % 60000) / 1000);
  return remainingMinutes > 0
    ? `${remainingMinutes}m ${remainingSeconds}s`
    : `${remainingSeconds}s`;
}

function getVoiceAuthorizationIdentity(sourceIdentity = null) {
  if (isVoiceIdentityTrusted(sourceIdentity)) {
    if (sourceIdentity?.trustedGrace === true) {
      return sourceIdentity;
    }
    return refreshTrustedVoiceGrace(sourceIdentity) || sourceIdentity;
  }
  return getTrustedVoiceGraceIdentity() || sourceIdentity;
}

function formatVoiceSourceIdentity(sourceIdentity = getEffectiveVoiceSourceIdentity()) {
  if (!sourceIdentity) {
    return "";
  }
  const label = String(sourceIdentity.speakerLabel || sourceIdentity.label || "Unknown speaker").trim() || "Unknown speaker";
  const trust = trustLevelLabel(sourceIdentity.trustLevel);
  const similarity = Number(sourceIdentity.similarity || 0);
  return `${label} (${trust}${similarity > 0 ? ` ${Math.round(similarity * 100)}%` : ""})`;
}

function updateVoiceTrustDisplay() {
  if (!voiceTrustEl) {
    return;
  }
  if (!speechRecognitionSupported) {
    voiceTrustEl.className = "voice-trust voice-trust-bad";
    voiceTrustEl.textContent = "Voice trust: unavailable";
    return;
  }
  if (!hasConfiguredVoiceTrustProfiles()) {
    voiceTrustEl.className = "voice-trust voice-trust-warn";
    voiceTrustEl.textContent = "Voice trust: open (no profile)";
    return;
  }
  const effectiveVoiceSourceIdentity = getEffectiveVoiceSourceIdentity();
  const sourceIdentity = effectiveVoiceSourceIdentity && typeof effectiveVoiceSourceIdentity === "object"
    ? effectiveVoiceSourceIdentity
    : null;
  const label = String(sourceIdentity?.speakerLabel || sourceIdentity?.label || "Awaiting speaker").trim() || "Awaiting speaker";
  const trustLevel = normalizeTrustLevel(sourceIdentity?.trustLevel, "unknown");
  const commandsAllowed = shouldAllowVoiceCommand(sourceIdentity);
  const similarity = Number(sourceIdentity?.similarity || 0);
  const suffix = similarity > 0 ? ` ${Math.round(similarity * 100)}%` : "";
  const tone = commandsAllowed
    ? "voice-trust-ok"
    : trustLevel === "unknown"
      ? "voice-trust-bad"
      : "voice-trust-warn";
  voiceTrustEl.className = `voice-trust ${tone}`;
  const graceRemaining = sourceIdentity?.trustedGrace ? formatTrustedVoiceGraceRemaining() : "";
  voiceTrustEl.textContent = `Voice trust: ${trustLevelLabel(trustLevel)} | ${label}${suffix}${commandsAllowed ? " | commands allowed" : " | commands blocked"}${graceRemaining ? ` | grace ${graceRemaining}` : ""}`;
}

function getVoiceCommandMinimumLevel() {
  return normalizeTrustLevel(runtimeOptions?.app?.trust?.voiceCommandMinLevel, "trusted");
}

function shouldAllowVoiceCommand(sourceIdentity = getEffectiveVoiceSourceIdentity()) {
  if (!hasConfiguredVoiceTrustProfiles()) {
    return true;
  }
  if (isVoiceIdentityTrusted(sourceIdentity)) {
    if (sourceIdentity?.trustedGrace !== true) {
      refreshTrustedVoiceGrace(sourceIdentity);
    }
    return true;
  }
  return Boolean(getTrustedVoiceGraceIdentity());
}

function isVoiceUnlockCommand(transcript = "") {
  const normalized = normalizeVoiceText(transcript);
  if (!normalized) {
    return false;
  }
  const unlockPhrase = normalizeVoiceText(getUnlockPhrase());
  return Boolean(unlockPhrase && normalized.includes(unlockPhrase));
}

function isVoiceLockCommand(transcript = "") {
  const normalized = normalizeVoiceText(transcript);
  if (!normalized) {
    return false;
  }
  const lockPhrase = normalizeVoiceText(getLockPhrase());
  return Boolean(lockPhrase && normalized.includes(lockPhrase));
}

async function maybeHandleVoiceUnlockCommand(transcript = "", sourceIdentity = null, isFinal = false) {
  if (isFinal !== true || !isVoiceUnlockCommand(transcript)) {
    return false;
  }
  if (!shouldAllowVoiceCommand(sourceIdentity)) {
    rejectUnrecognizedVoice(sourceIdentity, "unlock");
    return true;
  }
  if (typeof observerApp.isUiSecurityLocked === "function" && !observerApp.isUiSecurityLocked()) {
    const authorizationIdentity = getVoiceAuthorizationIdentity(sourceIdentity);
    setVoiceStatus(`Already unlocked for <strong>${escapeHtml(formatVoiceSourceIdentity(authorizationIdentity) || "trusted voice")}</strong>.`);
    setVoiceMeta(`Say ${getWakeDisplayName()} to begin listening, or ${getLockPhrase()} to lock.`);
    resetVoiceCapture();
    return true;
  }
  try {
    const authorizationIdentity = getVoiceAuthorizationIdentity(sourceIdentity);
    await observerApp.unlockUiSecuritySessionWithVoice?.(authorizationIdentity);
    const greeting = `Hello ${getVoiceGreetingName(authorizationIdentity)}.`;
    setVoiceStatus(`Unlocked for <strong>${escapeHtml(formatVoiceSourceIdentity(authorizationIdentity) || "trusted voice")}</strong>.`);
    setVoiceMeta("Observer panel access restored.");
    speakVoiceSecurityLine(greeting);
    if (panelDrawerEl) {
      setPanelOpen(true);
    }
  } catch (error) {
    voiceLastError = `unlock failed: ${error.message}`;
    setVoiceStatus("Voice unlock failed.");
    setVoiceMeta(error.message);
  }
  resetVoiceCapture();
  return true;
}

async function maybeHandleVoiceLockCommand(transcript = "", sourceIdentity = null, isFinal = false) {
  if (isFinal !== true || !isVoiceLockCommand(transcript)) {
    return false;
  }
  if (!shouldAllowVoiceCommand(sourceIdentity)) {
    rejectUnrecognizedVoice(sourceIdentity, "lock");
    return true;
  }
  trustedVoiceGraceIdentity = null;
  trustedVoiceGraceUntil = 0;
  try {
    await observerApp.relockUiSecuritySession?.("voice");
    const farewell = `Goodbye ${getVoiceGreetingName(getVoiceAuthorizationIdentity(sourceIdentity))}.`;
    setVoiceStatus("Locked.");
    setVoiceMeta(`${getWakeDisplayName()} locked by trusted voice.`);
    speakVoiceSecurityLine(farewell);
  } catch (error) {
    voiceLastError = `lock failed: ${error.message}`;
    setVoiceStatus("Voice lock failed.");
    setVoiceMeta(error.message);
  }
  resetVoiceCapture();
  return true;
}

const UNRECOGNIZED_VOICE_REJECTIONS = [
  "Nice try, mystery human. The velvet rope remains very much in place.",
  "I heard that. I just do not know you well enough to make bad decisions together.",
  "Access denied. Charming confidence, insufficient voice print.",
  "Nope. That voice is not on the guest list.",
  "Bold entrance. Tiny problem: I have no idea who you are.",
  "Security says no. I am choosing to be difficult for excellent reasons.",
  "Unrecognized voice. Please step away from the imaginary command console.",
  "That sounded important. It also sounded unauthorized.",
  "I admire the attempt. I reject the premise.",
  "Voice not recognized. My trust issues are currently load bearing."
];

function pickUnrecognizedVoiceRejection() {
  return UNRECOGNIZED_VOICE_REJECTIONS[Math.floor(Math.random() * UNRECOGNIZED_VOICE_REJECTIONS.length)] || "Voice not recognized.";
}

function getVoiceGreetingName(sourceIdentity = null) {
  const raw = String(sourceIdentity?.speakerLabel || sourceIdentity?.label || "there").trim() || "there";
  return raw.split(/\s+/)[0] || raw;
}

function speakVoiceSecurityLine(text = "") {
  const message = String(text || "").trim();
  if (!message || typeof window.ObserverApp?.speakWakeAcknowledgement !== "function") {
    return;
  }
  window.ObserverApp.speakWakeAcknowledgement(message);
}

function speakVoiceRequestFailure(error = null) {
  const reason = String(error?.message || error || "").trim();
  if (/observer is locked/i.test(reason)) {
    speakVoiceSecurityLine(`Still locked. That voice command didn't unlock me, try again.`);
    return;
  }
  speakVoiceSecurityLine(`That request failed. ${reason || "Check the panel for details."}`);
}

function rejectUnrecognizedVoice(sourceIdentity = null, context = "voice") {
  const rejection = pickUnrecognizedVoiceRejection();
  resetVoiceCapture();
  setVoiceStatus(`${escapeHtml(rejection)}`);
  setVoiceMeta(`Voice ${context} blocked from ${formatVoiceSourceIdentity(sourceIdentity) || "Unknown speaker"}. Minimum level is ${trustLevelLabel(getVoiceCommandMinimumLevel())}.`);
  speakVoiceSecurityLine(rejection);
  window.setTimeout(() => {
    if (voiceListeningEnabled && !voicePausedForTts) {
      startVoiceListeningNow();
      scheduleVoiceRestart(VOICE_RESTART_AFTER_SUBMIT_MS);
    }
  }, VOICE_RESTART_AFTER_SUBMIT_MS);
}

function blockUntrustedVoiceWake(sourceIdentity = null) {
  rejectUnrecognizedVoice(sourceIdentity, "wake");
}

function normalizeVoiceFingerprint(vector = []) {
  const values = Array.isArray(vector)
    ? vector.map((value) => Number(value)).filter((value) => Number.isFinite(value))
    : [];
  if (!values.length) {
    return [];
  }
  const magnitude = Math.sqrt(values.reduce((sum, value) => sum + (value * value), 0));
  if (!magnitude) {
    return [];
  }
  return values.map((value) => Number((value / magnitude).toFixed(6)));
}

function averageVoiceFingerprint(vectors = []) {
  const valid = vectors.filter((entry) => Array.isArray(entry) && entry.length);
  if (!valid.length) {
    return [];
  }
  const length = valid[0].length;
  const sums = new Array(length).fill(0);
  for (const vector of valid) {
    for (let index = 0; index < length; index += 1) {
      sums[index] += Number(vector[index] || 0);
    }
  }
  return normalizeVoiceFingerprint(sums.map((value) => value / valid.length));
}

function cosineSimilarity(left = [], right = []) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length === 0 || right.length === 0 || left.length !== right.length) {
    return 0;
  }
  let dot = 0;
  let leftMag = 0;
  let rightMag = 0;
  for (let index = 0; index < left.length; index += 1) {
    const a = Number(left[index] || 0);
    const b = Number(right[index] || 0);
    dot += a * b;
    leftMag += a * a;
    rightMag += b * b;
  }
  if (!leftMag || !rightMag) {
    return 0;
  }
  return dot / (Math.sqrt(leftMag) * Math.sqrt(rightMag));
}

function sampleVoiceFingerprintFrame() {
  if (!voiceMicAnalyserNode) {
    return;
  }
  const timeData = new Uint8Array(voiceMicAnalyserNode.fftSize);
  voiceMicAnalyserNode.getByteTimeDomainData(timeData);
  let energy = 0;
  for (let index = 0; index < timeData.length; index += 1) {
    energy += Math.abs(timeData[index] - 128);
  }
  const averageEnergy = energy / timeData.length;
  if (averageEnergy < 5) {
    return;
  }
  const freqData = new Uint8Array(voiceMicAnalyserNode.frequencyBinCount);
  voiceMicAnalyserNode.getByteFrequencyData(freqData);
  const capped = freqData.slice(0, Math.min(freqData.length, 240));
  const chunkSize = Math.max(1, Math.floor(capped.length / VOICE_FINGERPRINT_BINS));
  const bins = [];
  for (let index = 0; index < VOICE_FINGERPRINT_BINS; index += 1) {
    const start = index * chunkSize;
    const end = Math.min(capped.length, start + chunkSize);
    let total = 0;
    let count = 0;
    for (let cursor = start; cursor < end; cursor += 1) {
      total += capped[cursor];
      count += 1;
    }
    bins.push(count ? total / (count * 255) : 0);
  }
  const normalized = normalizeVoiceFingerprint(bins);
  if (!normalized.length) {
    return;
  }
  const now = Date.now();
  voiceFingerprintFrames.push({ at: now, signature: normalized });
  voiceFingerprintFrames = voiceFingerprintFrames.filter((entry) => now - Number(entry.at || 0) <= VOICE_FINGERPRINT_RETENTION_MS);
}

async function ensureVoiceFingerprintMonitor() {
  if (voiceMicAnalyserNode && voiceMicStream) {
    return;
  }
  if (voiceMicSetupPromise) {
    await voiceMicSetupPromise;
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("microphone capture is unavailable in this browser");
  }
  voiceMicSetupPromise = (async () => {
    voiceMicStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error("Web Audio is unavailable in this browser");
    }
    voiceMicAudioContext = new AudioCtx();
    voiceMicSourceNode = voiceMicAudioContext.createMediaStreamSource(voiceMicStream);
    voiceMicAnalyserNode = voiceMicAudioContext.createAnalyser();
    voiceMicAnalyserNode.fftSize = 1024;
    voiceMicAnalyserNode.smoothingTimeConstant = 0.7;
    voiceMicSourceNode.connect(voiceMicAnalyserNode);
    sampleVoiceFingerprintFrame();
    if (voiceMicSampleTimer) {
      window.clearInterval(voiceMicSampleTimer);
    }
    voiceMicSampleTimer = window.setInterval(sampleVoiceFingerprintFrame, VOICE_FINGERPRINT_SAMPLE_INTERVAL_MS);
  })();
  try {
    await voiceMicSetupPromise;
  } finally {
    voiceMicSetupPromise = null;
  }
}

async function stopVoiceFingerprintMonitor() {
  voiceMicSetupPromise = null;
  if (voiceMicSampleTimer) {
    window.clearInterval(voiceMicSampleTimer);
    voiceMicSampleTimer = null;
  }
  if (voiceMicStream) {
    voiceMicStream.getTracks().forEach((track) => track.stop());
    voiceMicStream = null;
  }
  if (voiceMicAudioContext) {
    try {
      await voiceMicAudioContext.close();
    } catch {
      // ignore browser cleanup failures
    }
    voiceMicAudioContext = null;
  }
  voiceMicSourceNode = null;
  voiceMicAnalyserNode = null;
  voiceFingerprintFrames = [];
}

function getRecentVoiceFingerprint(windowMs = 4500, minAt = 0) {
  const cutoff = Math.max(0, Date.now() - Number(windowMs || 0), Number(minAt || 0));
  const signatures = voiceFingerprintFrames
    .filter((entry) => Number(entry.at || 0) >= cutoff)
    .map((entry) => entry.signature)
    .filter((entry) => Array.isArray(entry) && entry.length);
  return averageVoiceFingerprint(signatures);
}

function matchVoiceFingerprint(signature = []) {
  const normalizedSignature = normalizeVoiceFingerprint(signature);
  if (!normalizedSignature.length) {
    return null;
  }
  let bestMatch = null;
  for (const profile of getConfiguredVoiceTrustProfiles()) {
    const profileSignature = normalizeVoiceFingerprint(profile?.signature);
    if (!profileSignature.length || profileSignature.length !== normalizedSignature.length) {
      continue;
    }
    const similarity = cosineSimilarity(normalizedSignature, profileSignature);
    if (!bestMatch || similarity > bestMatch.similarity) {
      bestMatch = {
        profile,
        similarity
      };
    }
  }
  if (!bestMatch) {
    return null;
  }
  const threshold = Math.max(0.45, Math.min(Number(bestMatch.profile?.threshold || 0.82), 0.99));
  if (bestMatch.similarity < threshold) {
    return null;
  }
  return {
    speakerId: String(bestMatch.profile?.id || "").trim(),
    speakerLabel: String(bestMatch.profile?.label || "Recognized speaker").trim(),
    trustLevel: normalizeTrustLevel(bestMatch.profile?.trustLevel, "known"),
    similarity: Number(bestMatch.similarity.toFixed(4)),
    threshold
  };
}

function buildVoiceSourceIdentity(match = null) {
  return match
    ? {
        kind: "voice",
        speakerId: match.speakerId,
        speakerLabel: match.speakerLabel,
        label: match.speakerLabel,
        trustLevel: match.trustLevel,
        similarity: match.similarity,
        threshold: match.threshold
      }
    : {
        kind: "voice",
        speakerId: "",
        speakerLabel: "Unknown speaker",
        label: "Unknown speaker",
        trustLevel: "unknown",
        similarity: 0,
        threshold: 0
      };
}

function resolveVoiceSourceIdentityFromSignature(signature = []) {
  latestVoiceFingerprint = signature;
  const match = matchVoiceFingerprint(signature);
  const sourceIdentity = buildVoiceSourceIdentity(match);
  latestVoiceSourceIdentity = sourceIdentity;
  if (isVoiceIdentityTrusted(sourceIdentity)) {
    refreshTrustedVoiceGrace(sourceIdentity);
  }
  return sourceIdentity;
}

function resolveCurrentVoiceSourceIdentity() {
  const signature = getRecentVoiceFingerprint();
  return resolveVoiceSourceIdentityFromSignature(signature);
}

function resolveVoiceSourceIdentityForTranscriptSegment(startedAt = 0) {
  const startedAtMs = Math.max(0, Number(startedAt || 0));
  const signature = startedAtMs
    ? getRecentVoiceFingerprint(Date.now() - startedAtMs + 300, startedAtMs)
    : getRecentVoiceFingerprint();
  return resolveVoiceSourceIdentityFromSignature(signature);
}

function resolveVoiceSourceIdentityForCommandCapture(startedAt = 0) {
  const startedAtMs = Math.max(0, Number(startedAt || 0));
  const signature = startedAtMs
    ? getRecentVoiceFingerprint(Date.now() - startedAtMs + 300, startedAtMs)
    : getRecentVoiceFingerprint();
  return resolveVoiceSourceIdentityFromSignature(signature);
}

async function captureVoiceTrustProfileSignature({ durationMs = VOICE_FINGERPRINT_CAPTURE_MS } = {}) {
  if (voiceCaptureSession) {
    throw new Error("voice capture is already in progress");
  }
  await ensureVoiceFingerprintMonitor();
  voiceCaptureSession = {
    startedAt: Date.now(),
    durationMs: Math.max(1500, Number(durationMs || VOICE_FINGERPRINT_CAPTURE_MS))
  };
  sampleVoiceFingerprintFrame();
  await new Promise((resolve) => {
    window.setTimeout(resolve, voiceCaptureSession.durationMs);
  });
  sampleVoiceFingerprintFrame();
  const signature = getRecentVoiceFingerprint(voiceCaptureSession.durationMs + 300, voiceCaptureSession.startedAt);
  voiceCaptureSession = null;
  if (!signature.length) {
    throw new Error("no clear voice sample was detected");
  }
  latestVoiceFingerprint = signature;
  latestVoiceSourceIdentity = resolveVoiceSourceIdentityFromSignature(signature);
  updateVoiceUi();
  return signature;
}

function syncVoiceFingerprintMonitor() {
  if (voiceListeningEnabled && speechRecognitionSupported) {
    ensureVoiceFingerprintMonitor().catch((error) => {
      voiceLastError = error?.message || "microphone capture unavailable";
      updateVoiceUi();
    });
    return;
  }
  stopVoiceFingerprintMonitor().catch(() => {
    // ignore cleanup failures
  });
}

function updateVoiceUi() {
  syncVoiceFingerprintMonitor();
  updateVoiceTrustDisplay();
  let visualMode = "off";
  const effectiveVoiceSourceIdentity = getEffectiveVoiceSourceIdentity();
  const speakerMeta = effectiveVoiceSourceIdentity ? ` | Speaker: ${formatVoiceSourceIdentity(effectiveVoiceSourceIdentity)}` : "";
  if (!speechRecognitionSupported) {
    voiceToggleBtn.disabled = true;
    voiceToggleBtn.textContent = "Voice unavailable";
    setVoiceStatus("Browser speech recognition is unavailable.");
    setVoiceMeta(`This browser does not expose SpeechRecognition.${speakerMeta}`);
    window.dispatchEvent(new CustomEvent("observer:voice-state", {
      detail: { mode: "unavailable", listeningEnabled: false, wakeActive: false, questionWaiting: false, at: Date.now() }
    }));
    return;
  }
  voiceToggleBtn.disabled = false;
  voiceToggleBtn.textContent = voiceListeningEnabled ? "Disable voice" : "Enable voice";
  if (!voiceListeningEnabled) {
    visualMode = "off";
    setVoiceStatus(renderLanguageString("voice.passiveOff", `Passive listening is off. Say <strong>{{botName}}</strong> to begin, then <strong>{{stopPhrase}}</strong> to finish once enabled.`, {
      botName: escapeHtml(getWakeDisplayName()),
      stopPhrase: escapeHtml(getStopPhrase())
    }));
    setVoiceMeta(`Wake phrase: ${getWakeDisplayName()} | Stop phrase: ${getStopPhrase()}${speakerMeta}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
    return;
  }
  if (pendingVoiceQuestionInviteTaskId && !voiceWakeActive && !pendingVoiceQuestionTaskId) {
    visualMode = "question_waiting";
    const remainingMs = Math.max(0, pendingVoiceQuestionInviteExpiresAt - Date.now());
    const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
    const invitationPrompt = pendingVoiceQuestionInviteExpiresAt > Date.now()
      ? `I have a question waiting. Say <strong>Yes ${escapeHtml(getWakeDisplayName())}</strong> within <strong>${remainingSeconds}s</strong> if you have a moment.`
      : `I have a question waiting. Say <strong>Yes ${escapeHtml(getWakeDisplayName())}</strong> if you have a moment.`;
    setVoiceStatus(invitationPrompt);
    setVoiceMeta(`Question waiting: ${pendingVoiceQuestionInviteText || "Nova is waiting for your direction."}${speakerMeta}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
    window.dispatchEvent(new CustomEvent("observer:voice-state", {
      detail: { mode: visualMode, listeningEnabled: voiceListeningEnabled, wakeActive: voiceWakeActive, questionWaiting: true, at: Date.now() }
    }));
    return;
  }
  if (pendingVoiceQuestionTaskId && !voiceWakeActive) {
    visualMode = "question_waiting";
    const remainingMs = Math.max(0, pendingVoiceQuestionExpiresAt - Date.now());
    const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
    const waitingPrompt = pendingVoiceQuestionExpiresAt > Date.now()
      ? `Question waiting. I will listen automatically after Nova asks it. Answer within <strong>${remainingSeconds}s</strong>.`
      : "Question waiting. I will listen automatically after Nova asks it.";
    setVoiceStatus(waitingPrompt);
    setVoiceMeta(`Question: ${pendingVoiceQuestionText || "Nova is waiting for your direction."} | Say "skip question" to remove it, or use the stop phrase when finished.${speakerMeta}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
    window.dispatchEvent(new CustomEvent("observer:voice-state", {
      detail: { mode: visualMode, listeningEnabled: voiceListeningEnabled, wakeActive: voiceWakeActive, questionWaiting: true, at: Date.now() }
    }));
    return;
  }
  if (voiceWakeActive) {
    visualMode = "listening";
    setVoiceStatus(renderLanguageString("voice.listening", `Listening for your request. Say <strong>{{stopPhrase}}</strong> to finish.`, {
      stopPhrase: escapeHtml(getStopPhrase())
    }));
    setVoiceMeta(`Last heard: ${voiceLastTranscript || "nothing yet"}${speakerMeta}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
    window.dispatchEvent(new CustomEvent("observer:voice-state", {
      detail: { mode: visualMode, listeningEnabled: voiceListeningEnabled, wakeActive: voiceWakeActive, questionWaiting: false, at: Date.now() }
    }));
    return;
  }
  visualMode = "passive";
  setVoiceStatus(renderLanguageString("voice.passiveOn", `Passive listening is on. Say <strong>{{botName}}</strong> to begin.`, {
    botName: escapeHtml(getWakeDisplayName())
  }));
  setVoiceMeta(`Last heard: ${voiceLastTranscript || "nothing yet"}${speakerMeta}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
  window.dispatchEvent(new CustomEvent("observer:voice-state", {
    detail: { mode: visualMode, listeningEnabled: voiceListeningEnabled, wakeActive: voiceWakeActive, questionWaiting: false, at: Date.now() }
  }));
}

function resetVoiceCapture() {
  voiceWakeActive = false;
  voiceFinalBuffer = "";
  voiceInterimBuffer = "";
  voiceCommandCaptureStartedAt = 0;
  voiceTranscriptSegmentStartedAt = 0;
  latestVoiceSourceIdentity = getEffectiveVoiceSourceIdentity() || null;
  updateVoiceUi();
}

function clearPendingVoiceQuestionWindow(options = {}) {
  const preserveStatus = options.preserveStatus === true;
  const preserveQuestionTime = options.preserveQuestionTime === true;
  const preserveTask = options.preserveTask === true;
  if (pendingVoiceQuestionTimer) {
    window.clearTimeout(pendingVoiceQuestionTimer);
    pendingVoiceQuestionTimer = null;
  }
  if (pendingVoiceQuestionArmTimer) {
    window.clearTimeout(pendingVoiceQuestionArmTimer);
    pendingVoiceQuestionArmTimer = null;
  }
  if (!preserveTask) {
    pendingVoiceQuestionTaskId = "";
    pendingVoiceQuestionText = "";
  }
  pendingVoiceQuestionExpiresAt = 0;
  voiceQuestionCaptureActive = false;
  pendingImmediateVoiceQuestionTask = null;
  if (!preserveQuestionTime && typeof setQuestionTimeActive === "function") {
    setQuestionTimeActive(false);
  }
  if (!preserveStatus) {
    updateVoiceUi();
  }
}

function clearPendingVoiceQuestionInvite(options = {}) {
  const preserveStatus = options.preserveStatus === true;
  const preserveTask = options.preserveTask === true;
  if (pendingVoiceQuestionInviteTimer) {
    window.clearTimeout(pendingVoiceQuestionInviteTimer);
    pendingVoiceQuestionInviteTimer = null;
  }
  if (!preserveTask) {
    pendingVoiceQuestionInviteTaskId = "";
    pendingVoiceQuestionInviteText = "";
  }
  pendingVoiceQuestionInviteExpiresAt = 0;
  if (!preserveStatus) {
    updateVoiceUi();
  }
}

function timeoutPendingVoiceQuestionInvite() {
  if (!pendingVoiceQuestionInviteTaskId) {
    return;
  }
  clearPendingVoiceQuestionInvite({ preserveStatus: true, preserveTask: true });
  setVoiceStatus("Question invitation timed out. The question is still waiting in the Questions section.");
  setVoiceMeta(`Say ${getWakeDisplayName()} to talk to Nova, or start Question Time manually when you're ready.`);
}

function armPendingVoiceQuestionInvite(task) {
  if (!task?.id || String(task.status || "") !== "waiting_for_user") {
    return;
  }
  if (!voiceListeningEnabled || !speechRecognitionSupported) {
    return;
  }
  clearPendingVoiceQuestionWindow({ preserveStatus: true, preserveQuestionTime: true });
  pendingVoiceQuestionInviteTaskId = String(task.id || "");
  pendingVoiceQuestionInviteText = String(task.questionForUser || "").trim();
  pendingVoiceQuestionInviteExpiresAt = Date.now() + VOICE_QUESTION_INVITE_TIMEOUT_MS;
  if (pendingVoiceQuestionInviteTimer) {
    window.clearTimeout(pendingVoiceQuestionInviteTimer);
  }
  pendingVoiceQuestionInviteTimer = window.setTimeout(() => {
    timeoutPendingVoiceQuestionInvite();
  }, VOICE_QUESTION_INVITE_TIMEOUT_MS);
  updateVoiceUi();
}

function timeoutPendingVoiceQuestionWindow() {
  if (!pendingVoiceQuestionTaskId) {
    return;
  }
  clearPendingVoiceQuestionWindow({ preserveStatus: true, preserveQuestionTime: true, preserveTask: true });
  setVoiceStatus("Voice answer window timed out. Replay the question or use the Questions section to answer manually.");
  setVoiceMeta("The follow-up question is still waiting in the queue.");
}

function armPendingVoiceQuestionWindow(task) {
  if (!task?.id || String(task.status || "") !== "waiting_for_user") {
    return;
  }
  if (!voiceListeningEnabled || !speechRecognitionSupported) {
    return;
  }
  clearPendingVoiceQuestionInvite({ preserveStatus: true });
  pendingVoiceQuestionTaskId = String(task.id || "");
  pendingVoiceQuestionText = String(task.questionForUser || "").trim();
  pendingVoiceQuestionExpiresAt = Date.now() + VOICE_QUESTION_WAKE_TIMEOUT_MS;
  voiceQuestionCaptureActive = false;
  if (pendingVoiceQuestionTimer) {
    window.clearTimeout(pendingVoiceQuestionTimer);
  }
  pendingVoiceQuestionTimer = window.setTimeout(() => {
    timeoutPendingVoiceQuestionWindow();
  }, VOICE_QUESTION_WAKE_TIMEOUT_MS);
  updateVoiceUi();
}

function maybeStartVoiceQuestionWindow(task) {
  if (!task?.id || String(task.status || "") !== "waiting_for_user") {
    return;
  }
  if (!voiceListeningEnabled || !speechRecognitionSupported) {
    return;
  }
  if (pendingVoiceQuestionArmTimer) {
    window.clearTimeout(pendingVoiceQuestionArmTimer);
  }
  const attemptArm = () => {
    if (activeUtterance || queueDisplayActive) {
      pendingVoiceQuestionArmTimer = window.setTimeout(attemptArm, 200);
      return;
    }
    pendingVoiceQuestionArmTimer = null;
    armPendingVoiceQuestionWindow(task);
  };
  pendingVoiceQuestionArmTimer = window.setTimeout(attemptArm, 120);
}

function requestImmediateVoiceQuestionCapture(task) {
  if (!task?.id || String(task.status || "") !== "waiting_for_user") {
    return;
  }
  pendingImmediateVoiceQuestionTask = task;
  if (!voicePausedForTts) {
    window.setTimeout(() => {
      if (pendingImmediateVoiceQuestionTask && typeof beginImmediateVoiceQuestionCapture === "function") {
        const pendingTask = pendingImmediateVoiceQuestionTask;
        pendingImmediateVoiceQuestionTask = null;
        beginImmediateVoiceQuestionCapture(pendingTask);
      }
    }, 60);
  }
}

function beginImmediateVoiceQuestionCapture(task) {
  if (!task?.id || String(task.status || "") !== "waiting_for_user") {
    return;
  }
  if (!voiceListeningEnabled || !speechRecognitionSupported) {
    return;
  }
  clearPendingVoiceQuestionInvite({ preserveStatus: true });
  armPendingVoiceQuestionWindow(task);
  voiceWakeActive = true;
  voiceCommandCaptureStartedAt = Date.now();
  voiceQuestionCaptureActive = true;
  voiceFinalBuffer = "";
  voiceInterimBuffer = "";
  voiceSubmissionCooldownUntil = 0;
  voiceStopRequested = false;
  if (voiceRestartTimer) {
    window.clearTimeout(voiceRestartTimer);
    voiceRestartTimer = null;
  }
  if (speechRecognition) {
    try {
      speechRecognition.stop();
    } catch {
      // ignore restart races
    }
    window.setTimeout(() => {
      voiceStopRequested = false;
      startVoiceListeningNow();
      scheduleVoiceRestart(400);
      playRecordingStartBeep();
    }, 80);
  }
  updateVoiceUi();
  setVoiceStatus(renderLanguageString("voice.listening", `Listening for your request. Say <strong>{{stopPhrase}}</strong> to finish.`, {
    stopPhrase: escapeHtml(getStopPhrase())
  }));
  setVoiceMeta(`Question: ${pendingVoiceQuestionText || "Nova is waiting for your direction."}`);
}

function playWakeChime() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return;
  }
  try {
    if (!wakeAudioContext) {
      wakeAudioContext = new AudioCtx();
    }
    const ctx = wakeAudioContext;
    const now = ctx.currentTime;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const gain = ctx.createGain();

    oscA.type = "sine";
    oscA.frequency.setValueAtTime(740, now);
    oscA.frequency.exponentialRampToValueAtTime(988, now + 0.14);

    oscB.type = "triangle";
    oscB.frequency.setValueAtTime(988, now + 0.08);
    oscB.frequency.exponentialRampToValueAtTime(1318, now + 0.22);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(ctx.destination);

    oscA.start(now);
    oscA.stop(now + 0.18);
    oscB.start(now + 0.06);
    oscB.stop(now + 0.28);
  } catch {
    // ignore audio init/playback failures
  }
}

function playRecordingStartBeep() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return;
  }
  try {
    if (!wakeAudioContext) {
      wakeAudioContext = new AudioCtx();
    }
    const ctx = wakeAudioContext;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1174, now + 0.12);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.17);
  } catch {
    // ignore audio init/playback failures
  }
}

function scheduleVoiceRestart(delayMs = 300) {
  if (!voiceListeningEnabled || voiceStopRequested) {
    return;
  }
  if (voiceRestartTimer) {
    window.clearTimeout(voiceRestartTimer);
  }
  voiceRestartTimer = window.setTimeout(() => {
    voiceRestartTimer = null;
    startVoiceListeningNow();
  }, delayMs);
}

function startVoiceListeningNow() {
  if (!voiceListeningEnabled || voiceStopRequested || voicePausedForTts || !speechRecognition) {
    return;
  }
  const startEvent = new CustomEvent("observer:voice:listening-start-requested", {
    cancelable: true,
    detail: {
      recognition: speechRecognition,
      wakeActive: voiceWakeActive,
      pausedForTts: voicePausedForTts,
      at: Date.now()
    }
  });
  window.dispatchEvent(startEvent);
  if (startEvent.defaultPrevented) {
    return;
  }
  try {
    speechRecognition.start();
  } catch {
    // browser may still be settling after end/error
  }
}

function pauseVoiceListeningForTts() {
  if (!speechRecognitionSupported || !speechRecognition || !voiceListeningEnabled) {
    return;
  }
  voicePausedForTts = true;
  voiceStopRequested = true;
  if (voiceRestartTimer) {
    window.clearTimeout(voiceRestartTimer);
    voiceRestartTimer = null;
  }
  try {
    speechRecognition.stop();
  } catch {
    // ignore stop races
  }
}

function resumeVoiceListeningAfterTts() {
  if (!voicePausedForTts) {
    return;
  }
  voicePausedForTts = false;
  if (!voiceListeningEnabled) {
    return;
  }
  if (pendingImmediateVoiceQuestionTask && typeof beginImmediateVoiceQuestionCapture === "function") {
    const task = pendingImmediateVoiceQuestionTask;
    pendingImmediateVoiceQuestionTask = null;
    beginImmediateVoiceQuestionCapture(task);
    return;
  }
  voiceStopRequested = false;
  resetVoiceCapture();
  updateVoiceUi();
  window.setTimeout(() => {
    startVoiceListeningNow();
    scheduleVoiceRestart(400);
  }, 250);
}

function mergeVoiceTranscript(existingText, nextText) {
  const existing = String(existingText || "").trim();
  const next = String(nextText || "").trim();
  if (!existing) return next;
  if (!next) return existing;
  const normalizeToken = (token) => normalizeVoiceText(token).replace(/s\b/g, "");
  const existingTokens = existing.split(/\s+/).filter(Boolean);
  const nextTokens = next.split(/\s+/).filter(Boolean);
  const commonPrefixCount = (() => {
    const max = Math.min(existingTokens.length, nextTokens.length);
    let count = 0;
    for (let index = 0; index < max; index += 1) {
      if (normalizeToken(existingTokens[index]) !== normalizeToken(nextTokens[index])) {
        break;
      }
      count += 1;
    }
    return count;
  })();
  if (commonPrefixCount >= 2) {
    if (nextTokens.length >= existingTokens.length) {
      return next;
    }
    if (existingTokens.length >= nextTokens.length) {
      return existing;
    }
  }
  if (next.startsWith(existing)) return next;
  if (existing.startsWith(next)) return existing;
  if (existing.includes(next)) return existing;
  if (next.includes(existing)) return next;

  const maxOverlap = Math.min(existing.length, next.length);
  for (let size = maxOverlap; size >= 8; size -= 1) {
    if (existing.slice(-size).toLowerCase() === next.slice(0, size).toLowerCase()) {
      return `${existing}${next.slice(size)}`.trim();
    }
  }
  return `${existing} ${next}`.replace(/\s+/g, " ").trim();
}

function stripVoiceWakePrefix(text) {
  const source = String(text || "").trim();
  if (!source) {
    return "";
  }
  return source
    .replace(new RegExp(`^\\s*${escapeRegExp(getWakeDisplayName())}\\b`, "i"), "")
    .replace(/^[:,.!?\s-]+/, "")
    .trim();
}

function stripTrailingStopVariants(text) {
  let stripped = String(text || "").trim();
  if (!stripped) {
    return "";
  }
  for (const variant of getStopPhraseVariants()) {
    const trailingStopPattern = new RegExp(`(?:\\b${escapeRegExp(variant)}\\b[,.!?\\s-]*)+$`, "i");
    stripped = stripped.replace(trailingStopPattern, " ").trim();
  }
  return stripped.replace(/\s+/g, " ").trim();
}

function stripVoiceStopPhrase(text) {
  const source = String(text || "").trim();
  if (!source) {
    return "";
  }
  return stripTrailingStopVariants(source);
}

function endsWithStopPhrase(text) {
  const normalized = normalizeVoiceText(text);
  if (!normalized) {
    return false;
  }
  return getStopPhraseVariants().some((variant) => normalized.endsWith(variant));
}

function collapseRepeatedVoicePhrases(text) {
  const tokens = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) {
    return "";
  }

  const normalizedTokens = tokens.map((token) => normalizeVoiceText(token));
  const output = [];
  let index = 0;

  while (index < tokens.length) {
    let collapsed = false;
    const maxPhraseSize = Math.min(5, Math.floor((tokens.length - index) / 2));
    for (let size = maxPhraseSize; size >= 2; size -= 1) {
      const left = normalizedTokens.slice(index, index + size).join(" ");
      const right = normalizedTokens.slice(index + size, index + (size * 2)).join(" ");
      if (left && left === right) {
        output.push(...tokens.slice(index, index + size));
        index += size * 2;
        while (index + size <= tokens.length && normalizedTokens.slice(index, index + size).join(" ") === left) {
          index += size;
        }
        collapsed = true;
        break;
      }
    }
    if (collapsed) {
      continue;
    }
    const current = tokens[index];
    const previous = output[output.length - 1];
    if (!previous || normalizeVoiceText(previous) !== normalizeVoiceText(current)) {
      output.push(current);
    }
    index += 1;
  }

  return output.join(" ");
}

function trimRepeatedLeadIn(text) {
  let tokens = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 8) {
    return String(text || "").trim();
  }

  let changed = true;
  while (changed) {
    changed = false;
    const normalizedTokens = tokens.map((token) => normalizeVoiceText(token));
    const maxPrefixSize = Math.min(10, Math.floor(tokens.length / 2));
    for (let size = maxPrefixSize; size >= 4; size -= 1) {
      const prefix = normalizedTokens.slice(0, size).join(" ");
      let repeatedAt = -1;
      for (let index = size; index <= normalizedTokens.length - size; index += 1) {
        if (normalizedTokens.slice(index, index + size).join(" ") === prefix) {
          repeatedAt = index;
        }
      }
      if (repeatedAt > 0) {
        tokens = tokens.slice(repeatedAt);
        changed = true;
        break;
      }
    }
  }

  return tokens.join(" ");
}

function normalizeVoiceCommandText(text, { stripThank = false } = {}) {
  let cleaned = collapseRepeatedVoicePhrases(
    trimRepeatedLeadIn(String(text || "").trim())
  )
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (stripThank) {
    cleaned = cleaned.replace(/\bthank\b[,.!?\s-]*$/i, "").trim();
  }
  return cleaned;
}

function sanitizeVoiceCaptureText(text) {
  return normalizeVoiceCommandText(
    stripVoiceStopPhrase(
      stripVoiceWakePrefix(text)
    )
  );
}

function finalizeVoiceSubmissionText() {
  const rawMerged = mergeVoiceTranscript(voiceFinalBuffer, voiceInterimBuffer);
  return normalizeVoiceCommandText(
    stripTrailingStopVariants(stripVoiceWakePrefix(rawMerged)),
    { stripThank: true }
  );
}

async function resolveVoiceSubmissionExtension({ text = "", sourceIdentity = null, mode = "command" } = {}) {
  const responses = [];
  const detail = {
    text: String(text || "").trim(),
    sourceIdentity,
    mode: String(mode || "command").trim() || "command",
    at: Date.now(),
    respondWith(value) {
      responses.push(Promise.resolve(value));
    }
  };
  const event = new CustomEvent("observer:voice:before-submit", {
    cancelable: true,
    detail
  });
  window.dispatchEvent(event);
  if (event.defaultPrevented) {
    return { handled: true, cancelled: true };
  }
  if (!responses.length) {
    return { handled: false, text: detail.text, sourceIdentity };
  }
  for (const responsePromise of responses) {
    const response = await responsePromise;
    if (!response || typeof response !== "object") {
      continue;
    }
    if (response.handled === true || response.cancelled === true) {
      return {
        handled: true,
        cancelled: response.cancelled === true,
        text: String(response.text || detail.text || "").trim(),
        sourceIdentity: response.sourceIdentity || sourceIdentity,
        metadata: response.metadata && typeof response.metadata === "object" ? response.metadata : {}
      };
    }
    const nextText = String(response.text || response.translatedText || response.englishText || "").trim();
    if (nextText) {
      return {
        handled: false,
        text: nextText,
        sourceIdentity: response.sourceIdentity || sourceIdentity,
        metadata: response.metadata && typeof response.metadata === "object" ? response.metadata : {}
      };
    }
  }
  return { handled: false, text: detail.text, sourceIdentity };
}

function buildVoiceSubmissionText() {
  const committed = sanitizeVoiceCaptureText(voiceFinalBuffer);
  const interim = sanitizeVoiceCaptureText(voiceInterimBuffer);
  if (!committed) {
    return interim;
  }
  if (!interim) {
    return committed;
  }
  return sanitizeVoiceCaptureText(mergeVoiceTranscript(committed, interim));
}

function isVoiceSkipWaitingQuestionCommand(text = "") {
  const normalized = normalizeVoiceCommandText(String(text || ""), { stripThank: true })
    .toLowerCase()
    .replace(/[.!?]+$/g, "")
    .trim();
  if (!normalized) {
    return false;
  }
  return /^(skip|skip (it|this|that|the|current|next|one)|skip question|skip (this|that|the|current|next|one) question|next question|remove question|remove (this|that|the|current|next|one) question|discard question|discard (this|that|the|current|next|one) question)$/.test(normalized);
}

function isVoiceQuestionInvitationAcceptance(text = "") {
  const normalized = normalizeVoiceCommandText(String(text || ""), { stripThank: true })
    .toLowerCase()
    .replace(/[.!?]+$/g, "")
    .trim();
  if (!normalized) {
    return false;
  }
  const botName = normalizeVoiceText(getWakeDisplayName());
  const botPattern = escapeRegExp(botName).replace(/\s+/g, "\\s+");
  return new RegExp(`^(yes|yeah|yep|sure|ok|okay|please|go ahead|i do|i do have a moment|now is good|this is a good time)[,\\s-]*${botPattern}$`, "i").test(normalized)
    || new RegExp(`^${botPattern}[,\\s-]*(yes|yeah|yep|sure|ok|okay|go ahead)$`, "i").test(normalized);
}

async function submitVoicePrompt(text) {
  let cleaned = String(text || "").trim();
  if (!cleaned) {
    resetVoiceCapture();
    return;
  }
  const captureStartedAt = voiceCommandCaptureStartedAt;
  let sourceIdentity = resolveVoiceSourceIdentityForCommandCapture(captureStartedAt);
  if (!shouldAllowVoiceCommand(sourceIdentity)) {
    resetVoiceCapture();
    setVoiceStatus(`Voice command blocked from <strong>${escapeHtml(formatVoiceSourceIdentity(sourceIdentity) || "Unknown speaker")}</strong>.`);
    setVoiceMeta(`Minimum level for voice commands is ${trustLevelLabel(getVoiceCommandMinimumLevel())}. Capture or trust a speaker profile in Nova settings.`);
    window.setTimeout(() => {
      if (voiceListeningEnabled && !voicePausedForTts) {
        startVoiceListeningNow();
        scheduleVoiceRestart(VOICE_RESTART_AFTER_SUBMIT_MS);
      }
    }, VOICE_RESTART_AFTER_SUBMIT_MS);
    return;
  }
  sourceIdentity = getVoiceAuthorizationIdentity(sourceIdentity);
  if (
    typeof observerApp.isUiSecurityLocked === "function"
    && observerApp.isUiSecurityLocked()
    && typeof observerApp.unlockUiSecuritySessionWithVoice === "function"
  ) {
    try {
      await observerApp.unlockUiSecuritySessionWithVoice(sourceIdentity);
    } catch (error) {
      voiceLastError = `voice unlock refresh failed: ${error.message}`;
    }
  }
  observerApp.noteUiSecurityActivity?.();
  let extensionResult = null;
  try {
    setVoiceMeta(`Preparing voice request for extensions. Speaker: ${formatVoiceSourceIdentity(sourceIdentity) || "Unknown speaker"}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
    extensionResult = await resolveVoiceSubmissionExtension({
      text: cleaned,
      sourceIdentity,
      mode: "command"
    });
  } catch (error) {
    voiceLastError = `voice extension failed: ${error.message}`;
  }
  if (extensionResult?.handled) {
    voiceSubmissionCooldownUntil = Date.now() + VOICE_SUBMISSION_COOLDOWN_MS;
    voiceLastTranscript = extensionResult.text || cleaned;
    resetVoiceCapture();
    setVoiceStatus(extensionResult.cancelled
      ? "Voice request cancelled by extension."
      : "Voice request handled by extension.");
    setVoiceMeta(`${extensionResult.cancelled ? "No request was submitted." : "Extension completed the voice request."} Speaker: ${formatVoiceSourceIdentity(extensionResult.sourceIdentity || sourceIdentity) || "Unknown speaker"}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
    window.setTimeout(() => {
      if (voiceListeningEnabled && !voicePausedForTts) {
        startVoiceListeningNow();
        scheduleVoiceRestart(VOICE_RESTART_AFTER_SUBMIT_MS);
      }
    }, VOICE_RESTART_AFTER_SUBMIT_MS);
    return;
  }
  if (extensionResult?.text) {
    cleaned = String(extensionResult.text || "").trim();
  }
  if (extensionResult?.sourceIdentity) {
    sourceIdentity = extensionResult.sourceIdentity;
  }
  const metadata = extensionResult?.metadata && typeof extensionResult.metadata === "object"
    ? extensionResult.metadata
    : {};
  if (!cleaned) {
    resetVoiceCapture();
    return;
  }
  voiceSubmissionCooldownUntil = Date.now() + VOICE_SUBMISSION_COOLDOWN_MS;
  voiceLastTranscript = cleaned;
  resetVoiceCapture();
  if (voiceRestartTimer) {
    window.clearTimeout(voiceRestartTimer);
    voiceRestartTimer = null;
  }
  if (speechRecognition) {
    voiceStopRequested = true;
    try {
      speechRecognition.stop();
    } catch {
      voiceStopRequested = false;
    }
  }
  if (
    runBtn.disabled
    && typeof observerApp.isUiSecurityLocked === "function"
    && observerApp.isUiSecurityLocked()
  ) {
    await observerApp.syncUiSecuritySession?.({ silent: true }).catch(() => null);
    observerApp.updateRunButtonState?.();
  }
  if (runInFlight || runBtn.disabled) {
    pendingSubmissionPrompts.push({
      text: cleaned,
      sourceIdentity,
      metadata
    });
    setVoiceStatus(renderLanguageString("voice.capturedQueued", `Captured request queued: <strong>{{text}}</strong>`, {
      text: escapeHtml(cleaned)
    }));
    setVoiceMeta(`${renderLanguageString("voice.capturedQueuedMeta", "Nova will send this when ready.")} Speaker: ${formatVoiceSourceIdentity(sourceIdentity) || "Unknown speaker"}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
    window.setTimeout(() => {
      if (voiceListeningEnabled && !voicePausedForTts) {
        startVoiceListeningNow();
        scheduleVoiceRestart(VOICE_RESTART_AFTER_SUBMIT_MS);
      }
    }, VOICE_RESTART_AFTER_SUBMIT_MS);
    return;
  }
  document.getElementById("msg").value = cleaned;
  setVoiceStatus(renderLanguageString("voice.capturedRequest", `Captured request: <strong>{{text}}</strong>`, {
    text: escapeHtml(cleaned)
  }));
  setVoiceMeta(`${renderLanguageString("voice.capturedSubmitted", "Captured request submitted.")} Speaker: ${formatVoiceSourceIdentity(sourceIdentity) || "Unknown speaker"}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
  window.setTimeout(() => {
    startAgentRun(cleaned, { sourceIdentity, metadata }).catch((error) => {
      payloadsEl.innerHTML = `<div class="payload">Request failed: ${escapeHtml(error.message)}</div>`;
      resultEl.textContent = String(error);
      hintEl.textContent = "Voice submission failed before a response was returned.";
      speakVoiceRequestFailure(error);
    });
  }, 120);
  window.setTimeout(() => {
    if (voiceListeningEnabled && !voicePausedForTts) {
      startVoiceListeningNow();
      scheduleVoiceRestart(VOICE_RESTART_AFTER_SUBMIT_MS);
    }
  }, VOICE_RESTART_AFTER_SUBMIT_MS);
}

async function submitVoiceFollowUpAnswer(text) {
  const cleaned = String(text || "").trim();
  const taskId = String(pendingVoiceQuestionTaskId || "").trim();
  const skipCommand = isVoiceSkipWaitingQuestionCommand(cleaned);
  if (!cleaned || !taskId) {
    resetVoiceCapture();
    return;
  }
  const captureStartedAt = voiceCommandCaptureStartedAt;
  let sourceIdentity = resolveVoiceSourceIdentityForCommandCapture(captureStartedAt);
  if (!shouldAllowVoiceCommand(sourceIdentity)) {
    resetVoiceCapture();
    clearPendingVoiceQuestionWindow({ preserveStatus: true, preserveQuestionTime: true, preserveTask: true });
    setVoiceStatus(`Voice answer blocked from <strong>${escapeHtml(formatVoiceSourceIdentity(sourceIdentity) || "Unknown speaker")}</strong>.`);
    setVoiceMeta(`Minimum level for voice answers is ${trustLevelLabel(getVoiceCommandMinimumLevel())}.`);
    window.setTimeout(() => {
      if (voiceListeningEnabled && !voicePausedForTts) {
        startVoiceListeningNow();
        scheduleVoiceRestart(VOICE_RESTART_AFTER_SUBMIT_MS);
      }
    }, VOICE_RESTART_AFTER_SUBMIT_MS);
    return;
  }
  sourceIdentity = getVoiceAuthorizationIdentity(sourceIdentity);
  voiceSubmissionCooldownUntil = Date.now() + VOICE_SUBMISSION_COOLDOWN_MS;
  voiceLastTranscript = cleaned;
  resetVoiceCapture();
  clearPendingVoiceQuestionWindow({ preserveStatus: true, preserveQuestionTime: true });
  if (voiceRestartTimer) {
    window.clearTimeout(voiceRestartTimer);
    voiceRestartTimer = null;
  }
  if (speechRecognition) {
    voiceStopRequested = true;
    try {
      speechRecognition.stop();
    } catch {
      voiceStopRequested = false;
    }
  }
  setVoiceStatus(skipCommand
    ? "Skip command captured. Removing the current waiting question."
    : `Captured answer: <strong>${escapeHtml(cleaned)}</strong>`);
  setVoiceMeta(skipCommand
    ? "Removing follow-up question and loading the next one."
    : "Sending follow-up answer to Nova.");
  try {
    const adminFetch = typeof observerApp.adminFetch === "function"
      ? observerApp.adminFetch.bind(observerApp)
      : fetch;
    const r = await adminFetch(skipCommand ? "/api/tasks/remove" : "/api/tasks/answer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        taskId,
        ...(skipCommand
          ? {}
          : {
            answer: cleaned,
            sessionId: document.getElementById("sessionId")?.value || "Main"
          })
      })
    });
    const j = await r.json();
    if (skipCommand && j.code === "task_in_progress") {
      throw new Error("cannot remove a task that is currently in progress");
    }
    if (!r.ok || !j.ok) {
      throw new Error(j.error || (skipCommand ? "failed to remove task" : "failed to answer task"));
    }
    hintEl.textContent = skipCommand
      ? "Voice command skipped that waiting question."
      : "Voice answer saved and the task has been re-queued.";
    await loadTaskQueue();
    if (questionTimeActive && typeof replayWaitingQuestionThroughAvatar === "function") {
      replayWaitingQuestionThroughAvatar();
    }
    if (!questionTimeActive && typeof setQuestionTimeActive === "function") {
      setQuestionTimeActive(false);
    }
  } catch (error) {
    if (typeof setQuestionTimeActive === "function") {
      setQuestionTimeActive(false);
    }
    hintEl.textContent = `Voice follow-up failed: ${error.message}`;
    setVoiceStatus("Voice follow-up failed. Use the Questions section to answer.");
    setVoiceMeta(error.message);
  }
  window.setTimeout(() => {
    if (voiceListeningEnabled && !voicePausedForTts) {
      startVoiceListeningNow();
      scheduleVoiceRestart(VOICE_RESTART_AFTER_SUBMIT_MS);
    }
  }, VOICE_RESTART_AFTER_SUBMIT_MS);
}

function flushPendingSubmissionPrompt() {
  if (runInFlight || runBtn.disabled || !pendingSubmissionPrompts.length) {
    return;
  }
  let nextPrompt = pendingSubmissionPrompts.shift();
  while (
    pendingSubmissionPrompts.length
    && String((pendingSubmissionPrompts[0] && typeof pendingSubmissionPrompts[0] === "object" ? pendingSubmissionPrompts[0].text : pendingSubmissionPrompts[0]) || "") === String((nextPrompt && typeof nextPrompt === "object" ? nextPrompt.text : nextPrompt) || "")
  ) {
    pendingSubmissionPrompts.shift();
  }
  const nextText = String((nextPrompt && typeof nextPrompt === "object" ? nextPrompt.text : nextPrompt) || "").trim();
  const nextSourceIdentity = nextPrompt && typeof nextPrompt === "object" ? nextPrompt.sourceIdentity : null;
  const nextMetadata = nextPrompt && typeof nextPrompt === "object" && nextPrompt.metadata && typeof nextPrompt.metadata === "object"
    ? nextPrompt.metadata
    : {};
  if (!nextText) {
    return;
  }
  document.getElementById("msg").value = nextText;
  setVoiceStatus(renderLanguageString("voice.sendingQueued", `Sending queued request: <strong>{{text}}</strong>`, {
    text: escapeHtml(nextText)
  }));
  setVoiceMeta(`${renderLanguageString("voice.queuedSubmitted", "Queued request submitted.")}${nextSourceIdentity ? ` Speaker: ${formatVoiceSourceIdentity(nextSourceIdentity)}` : ""}${voiceLastError ? ` | Last error: ${voiceLastError}` : ""}`);
  window.setTimeout(() => {
    startAgentRun(nextText, {
      ...(nextSourceIdentity ? { sourceIdentity: nextSourceIdentity } : {}),
      ...(Object.keys(nextMetadata).length ? { metadata: nextMetadata } : {})
    }).catch((error) => {
      payloadsEl.innerHTML = `<div class="payload">Request failed: ${escapeHtml(error.message)}</div>`;
      resultEl.textContent = String(error);
      hintEl.textContent = "Queued submission failed before a response was returned.";
      speakVoiceRequestFailure(error);
    });
  }, 120);
}

function getVoicePreviewText() {
  return sanitizeVoiceCaptureText(mergeVoiceTranscript(voiceFinalBuffer, voiceInterimBuffer));
}

function getVoiceStopDetectionText() {
  return stripVoiceWakePrefix(
    mergeVoiceTranscript(voiceFinalBuffer, voiceInterimBuffer)
  );
}

let lastPresenceTranscriptText = "";
let lastPresenceTranscriptAt = 0;

function submitPresenceVoiceTranscript(detail = {}) {
  const text = String(detail?.text || "").trim();
  if (!text || detail?.isFinal !== true || detail?.wakeActive === true) {
    return;
  }
  const normalized = text.toLowerCase();
  const now = Date.now();
  if (normalized === lastPresenceTranscriptText && now - lastPresenceTranscriptAt < 30000) {
    return;
  }
  lastPresenceTranscriptText = normalized;
  lastPresenceTranscriptAt = now;
  fetch("/api/presence/observe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text,
      isFinal: true,
      mode: detail.mode || "passive",
      source: "voice",
      sourceIdentity: detail.sourceIdentity || null,
      observedAt: Number(detail.at || 0) || now,
      audioAvailable: true,
      videoAvailable: false
    })
  }).catch(() => {
    // Presence is optional; voice capture should not depend on it.
  });
}

async function handleVoiceTranscript(text, isFinal) {
  if (voiceStopRequested || Date.now() < voiceSubmissionCooldownUntil) {
    return;
  }
  const transcript = String(text || "").trim();
  if (!transcript) {
    return;
  }
  const now = Date.now();
  if (!voiceTranscriptSegmentStartedAt) {
    voiceTranscriptSegmentStartedAt = now;
  }
  const sourceIdentity = hasConfiguredVoiceTrustProfiles()
    ? resolveVoiceSourceIdentityForTranscriptSegment(voiceWakeActive ? voiceCommandCaptureStartedAt || voiceTranscriptSegmentStartedAt : voiceTranscriptSegmentStartedAt)
    : null;
  if (await maybeHandleVoiceUnlockCommand(transcript, sourceIdentity, isFinal)) {
    return;
  }
  if (await maybeHandleVoiceLockCommand(transcript, sourceIdentity, isFinal)) {
    return;
  }
  if (isFinal !== true && (isVoiceUnlockCommand(transcript) || isVoiceLockCommand(transcript))) {
    voiceLastTranscript = transcript;
    setVoiceStatus("Voice security command heard.");
    setVoiceMeta("Waiting for final transcript.");
    return;
  }
  const transcriptDetail = {
    text: transcript,
    isFinal: isFinal === true,
    mode: voiceWakeActive ? "listening" : "passive",
    wakeActive: voiceWakeActive,
    sourceIdentity,
    at: now
  };
  window.dispatchEvent(new CustomEvent("observer:voice-transcript", { detail: transcriptDetail }));
  submitPresenceVoiceTranscript(transcriptDetail);
  voiceLastTranscript = transcript;
  const normalizedTranscript = normalizeVoiceText(transcript);
  const wakePhrase = normalizeVoiceText(getWakePhrase());
  const stopPhrase = normalizeVoiceText(getStopPhrase());

  if (!voiceWakeActive && pendingVoiceQuestionInviteTaskId && isVoiceQuestionInvitationAcceptance(transcript)) {
    if (!shouldAllowVoiceCommand(sourceIdentity)) {
      blockUntrustedVoiceWake(sourceIdentity);
      if (isFinal) {
        voiceTranscriptSegmentStartedAt = 0;
      }
      return;
    }
    voiceLastTranscript = transcript;
    const taskId = String(pendingVoiceQuestionInviteTaskId || "").trim();
    clearPendingVoiceQuestionInvite({ preserveStatus: true });
    if (typeof setActiveQuestionTimeTaskId === "function") {
      setActiveQuestionTimeTaskId(taskId);
    }
    if (typeof replayWaitingQuestionThroughAvatar === "function") {
      replayWaitingQuestionThroughAvatar();
    } else if (typeof window.maybeStartVoiceQuestionWindow === "function") {
      const waitingTask = (Array.isArray(latestTaskSnapshot?.waiting) ? latestTaskSnapshot.waiting : [])
        .find((entry) => String(entry?.id || "").trim() === taskId);
      if (waitingTask) {
        window.maybeStartVoiceQuestionWindow(waitingTask);
      }
    }
    return;
  }

  if (!voiceWakeActive) {
    const wakeIndex = normalizedTranscript.indexOf(wakePhrase);
    if (wakeIndex >= 0) {
      const wakeSourceIdentity = hasConfiguredVoiceTrustProfiles()
        ? resolveVoiceSourceIdentityForTranscriptSegment(voiceTranscriptSegmentStartedAt)
        : sourceIdentity;
      if (!shouldAllowVoiceCommand(wakeSourceIdentity)) {
        blockUntrustedVoiceWake(wakeSourceIdentity);
        if (isFinal) {
          voiceTranscriptSegmentStartedAt = 0;
        }
        return;
      }
      if (typeof observerApp.isUiSecurityLocked === "function" && observerApp.isUiSecurityLocked()) {
        if (isFinal) {
          await maybeHandleVoiceUnlockCommand(transcript, wakeSourceIdentity, true);
          setVoiceStatus(`Say <strong>${escapeHtml(getUnlockPhrase())}</strong> to unlock.`);
          setVoiceMeta(`Recognized ${formatVoiceSourceIdentity(wakeSourceIdentity) || "trusted voice"}, but ${getWakeDisplayName()} only begins listening after unlock.`);
        } else {
          setVoiceStatus(`Locked. Say <strong>${escapeHtml(getUnlockPhrase())}</strong> to unlock.`);
          setVoiceMeta(`Wake phrase heard while locked.`);
        }
        voiceTranscriptSegmentStartedAt = 0;
        return;
      }
      voiceWakeActive = true;
      voiceCommandCaptureStartedAt = Date.now();
      if (pendingVoiceQuestionTaskId) {
        voiceQuestionCaptureActive = true;
        if (pendingVoiceQuestionTimer) {
          window.clearTimeout(pendingVoiceQuestionTimer);
          pendingVoiceQuestionTimer = null;
        }
      }
      if (typeof window.ObserverApp?.speakWakeAcknowledgement === "function") {
        window.ObserverApp.speakWakeAcknowledgement("Yes.");
      }
      const afterWake = sanitizeVoiceCaptureText(transcript);
      if (isFinal) {
        voiceFinalBuffer = mergeVoiceTranscript("", afterWake);
        voiceInterimBuffer = "";
      } else {
        voiceFinalBuffer = "";
        voiceInterimBuffer = mergeVoiceTranscript(voiceInterimBuffer, afterWake);
      }
      updateVoiceUi();
      const previewText = getVoicePreviewText();
      if (previewText) {
        setVoiceStatus(renderLanguageString("voice.listeningHeard", `Listening for your request. Say <strong>{{stopPhrase}}</strong> to finish.<br><strong>Heard:</strong> {{previewText}}`, {
          stopPhrase: escapeHtml(stopPhrase),
          previewText: escapeHtml(previewText)
        }));
      }
    } else if (!isFinal) {
      updateVoiceUi();
    }
    if (isFinal) {
      voiceTranscriptSegmentStartedAt = 0;
    }
    return;
  }

  const stopHeardInChunk = endsWithStopPhrase(stripVoiceWakePrefix(transcript));
  const cleanedTranscript = sanitizeVoiceCaptureText(transcript);
  if (isFinal) {
    const mergedInterim = mergeVoiceTranscript(voiceFinalBuffer, voiceInterimBuffer);
    voiceFinalBuffer = mergeVoiceTranscript(mergedInterim, cleanedTranscript);
    voiceInterimBuffer = "";
  } else {
    voiceInterimBuffer = mergeVoiceTranscript(voiceInterimBuffer, cleanedTranscript);
  }
  const previewText = getVoicePreviewText();
  if (stopHeardInChunk || endsWithStopPhrase(getVoiceStopDetectionText())) {
    const finalText = (finalizeVoiceSubmissionText() || buildVoiceSubmissionText()).replace(/[,.!?;:\s-]+$/, "");
    if (voiceQuestionCaptureActive && pendingVoiceQuestionTaskId) {
      submitVoiceFollowUpAnswer(finalText);
    } else {
      submitVoicePrompt(finalText).catch((error) => {
        voiceLastError = `voice submission failed: ${error.message}`;
        updateVoiceUi();
      });
    }
    return;
  }

  if (!isFinal) {
    setVoiceStatus(renderLanguageString("voice.listeningHeard", `Listening for your request. Say <strong>{{stopPhrase}}</strong> to finish.<br><strong>Heard:</strong> {{previewText}}`, {
      stopPhrase: escapeHtml(stopPhrase),
      previewText: escapeHtml(previewText)
    }));
  }
}

function initVoiceRecognition() {
  const RecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!RecognitionCtor) {
    speechRecognitionSupported = false;
    updateVoiceUi();
    return;
  }

  speechRecognitionSupported = true;
  speechRecognition = new RecognitionCtor();
  speechRecognition.continuous = true;
  speechRecognition.interimResults = true;
  speechRecognition.lang = /^en/i.test(navigator.language || "") ? navigator.language : "en-US";
  window.dispatchEvent(new CustomEvent("observer:voice:recognition-configure", {
    detail: {
      recognition: speechRecognition,
      defaultLang: speechRecognition.lang,
      navigatorLanguage: navigator.language || "",
      at: Date.now()
    }
  }));

  speechRecognition.onstart = () => {
    voiceLastError = "";
    updateVoiceUi();
  };

  speechRecognition.onresult = (event) => {
    if (voiceStopRequested) {
      return;
    }
    let interimTranscript = "";
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      if (voiceStopRequested) {
        return;
      }
      const result = event.results[index];
      const transcript = String(result[0]?.transcript || "").trim();
      if (!transcript) {
        continue;
      }
      if (result.isFinal) {
        void handleVoiceTranscript(transcript, true);
      } else {
        interimTranscript = mergeVoiceTranscript(interimTranscript, transcript);
      }
    }
    if (interimTranscript) {
      void handleVoiceTranscript(interimTranscript, false);
    }
  };

  speechRecognition.onerror = (event) => {
    const errorCode = String(event?.error || "");
    if (errorCode === "no-speech" || errorCode === "aborted") {
      voiceLastError = "";
    } else if (errorCode === "not-allowed" || errorCode === "service-not-allowed") {
      voiceListeningEnabled = false;
      voiceStopRequested = true;
      voiceLastError = "microphone permission denied";
    } else if (errorCode === "audio-capture") {
      voiceListeningEnabled = false;
      voiceStopRequested = true;
      voiceLastError = "no microphone available";
    } else {
      voiceLastError = errorCode ? `recognition error: ${errorCode}` : "recognition error";
    }
    updateVoiceUi();
    if (voiceStopRequested) {
      return;
    }
    if (errorCode !== "not-allowed" && errorCode !== "service-not-allowed" && errorCode !== "audio-capture") {
      scheduleVoiceRestart(errorCode === "no-speech" ? 1200 : 800);
    }
  };

  speechRecognition.onend = () => {
    if (voiceStopRequested) {
      voiceStopRequested = false;
      if (voicePausedForTts) {
        return;
      }
      updateVoiceUi();
      return;
    }
    scheduleVoiceRestart(350);
  };

  updateVoiceUi();
}

window.maybeStartVoiceQuestionWindow = maybeStartVoiceQuestionWindow;
window.beginImmediateVoiceQuestionCapture = beginImmediateVoiceQuestionCapture;
window.requestImmediateVoiceQuestionCapture = requestImmediateVoiceQuestionCapture;
window.clearPendingVoiceQuestionWindow = clearPendingVoiceQuestionWindow;
window.armPendingVoiceQuestionInvite = armPendingVoiceQuestionInvite;
window.clearPendingVoiceQuestionInvite = clearPendingVoiceQuestionInvite;
Object.assign(observerApp, {
  captureVoiceTrustProfileSignature,
  getCurrentVoiceSourceIdentity: resolveCurrentVoiceSourceIdentity,
  formatVoiceSourceIdentity,
  shouldAllowVoiceCommand
});
