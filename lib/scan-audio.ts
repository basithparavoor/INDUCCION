// Web Audio tones + Web Speech API voice announcements for continuous QR scanning

let sharedAudioCtx: AudioContext | null = null;
let speakTimer: ReturnType<typeof setTimeout> | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockScanAudio() {
  try {
    getAudioContext();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      // Prime speech engine quietly on user gesture
      window.speechSynthesis.getVoices();
    }
  } catch {
    // Ignore browser audio restriction errors
  }
}

function playBeep(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = "sine",
  gainPeak = 0.22
) {
  const startAt = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(gainPeak, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.02);
}

export function playScanTone(kind: "ok" | "dup" | "err") {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (kind === "ok") {
      playBeep(ctx, 880, 0, 0.09, "triangle", 0.22);
      playBeep(ctx, 1318.5, 0.085, 0.14, "triangle", 0.24);
    } else if (kind === "dup") {
      playBeep(ctx, 660, 0, 0.08, "sine", 0.18);
      playBeep(ctx, 660, 0.11, 0.09, "sine", 0.18);
    } else {
      playBeep(ctx, 310, 0, 0.14, "sawtooth", 0.16);
      playBeep(ctx, 215, 0.15, 0.18, "sawtooth", 0.16);
    }
  } catch {
    // Ignore audio playback errors
  }
}

export function speakStudentAnnouncement(text: string, enabled = true) {
  if (!enabled || !text.trim()) return;
  try {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text.trim());
    utter.rate = 1.04;
    utter.pitch = 1.0;
    utter.volume = 1.0;
    const voices = synth.getVoices();
    const preferred =
      voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ||
      voices.find((v) => v.lang.toLowerCase().startsWith("en"));
    if (preferred) utter.voice = preferred;
    synth.speak(utter);
  } catch {
    // Ignore speech synthesis errors
  }
}

export function announceScanResult({
  kind,
  speech,
  audioEnabled = true,
  voiceEnabled = true,
}: {
  kind: "ok" | "dup" | "err";
  speech?: string;
  audioEnabled?: boolean;
  voiceEnabled?: boolean;
}) {
  if (audioEnabled) {
    playScanTone(kind);
  }
  if (voiceEnabled && speech) {
    if (speakTimer) clearTimeout(speakTimer);
    speakTimer = setTimeout(() => {
      speakStudentAnnouncement(speech, true);
    }, audioEnabled ? 150 : 0);
  }
}
