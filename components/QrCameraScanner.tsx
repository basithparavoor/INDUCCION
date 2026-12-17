"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Volume2,
  VolumeX,
  Pause,
  Play,
  X,
  Zap,
} from "lucide-react";
import { unlockScanAudio } from "@/lib/scan-audio";

export type QrScanStatusMessage = {
  type: "ok" | "dup" | "err";
  text: string;
  studentName?: string;
} | null;

export function QrCameraScannerModal({
  title = "Scan Student QR Code",
  subtitle = "Point your phone camera at the student ID card or Hall Ticket QR",
  statusMessage,
  audioVoiceEnabled = true,
  onToggleAudioVoice,
  autoAdvanceDefault = true,
  onScan,
  onClose,
}: {
  title?: string;
  subtitle?: string;
  statusMessage?: QrScanStatusMessage;
  audioVoiceEnabled?: boolean;
  onToggleAudioVoice?: (next: boolean) => void;
  autoAdvanceDefault?: boolean;
  onScan: (code: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastScannedRef = useRef<{ code: string; at: number; anyAt: number }>({
    code: "",
    at: 0,
    anyAt: 0,
  });
  const processingRef = useRef(false);

  const [continuous, setContinuous] = useState(autoAdvanceDefault);
  const [paused, setPaused] = useState(false);
  const [localAudioVoice, setLocalAudioVoice] = useState(audioVoiceEnabled);
  const [scanCount, setScanCount] = useState(0);
  const [flashKind, setFlashKind] = useState<"ok" | "dup" | "err" | null>(null);
  const [camErr, setCamErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const effectiveAudioVoice = onToggleAudioVoice ? audioVoiceEnabled : localAudioVoice;

  const onScanRef = useRef(onScan);
  const continuousRef = useRef(continuous);
  const pausedRef = useRef(paused);
  const onCloseRef = useRef(onClose);
  onScanRef.current = onScan;
  continuousRef.current = continuous;
  pausedRef.current = paused;
  onCloseRef.current = onClose;

  useEffect(() => {
    unlockScanAudio();
  }, []);

  useEffect(() => {
    if (!statusMessage) return;
    setFlashKind(statusMessage.type);
    const t = setTimeout(() => setFlashKind(null), 900);
    return () => clearTimeout(t);
  }, [statusMessage]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCamErr(
            "Camera access requires HTTPS or a supported mobile/desktop browser. Use the manual ID box if unavailable."
          );
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setReady(true);

        const tick = async () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (
            !pausedRef.current &&
            !processingRef.current &&
            v &&
            c &&
            v.readyState === v.HAVE_ENOUGH_DATA &&
            v.videoWidth > 0
          ) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const hit = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: "dontInvert",
              });
              if (hit?.data) {
                const code = hit.data.trim();
                const now = Date.now();
                const sameCodeCooldown =
                  code !== lastScannedRef.current.code ||
                  now - lastScannedRef.current.at > 2000;
                const betweenStudentsCooldown = now - lastScannedRef.current.anyAt > 420;
                if (code && sameCodeCooldown && betweenStudentsCooldown) {
                  lastScannedRef.current = { code, at: now, anyAt: now };
                  processingRef.current = true;
                  try {
                    if (navigator.vibrate) navigator.vibrate(80);
                  } catch {
                    // ignore
                  }
                  try {
                    await onScanRef.current(code);
                    setScanCount((n) => n + 1);
                  } finally {
                    processingRef.current = false;
                  }
                  if (!continuousRef.current) {
                    onCloseRef.current();
                    return;
                  }
                }
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
      } catch (err: any) {
        setCamErr(
          err?.message ||
            "Could not access camera. Please allow camera permission in your browser settings."
        );
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleToggleAudio = () => {
    unlockScanAudio();
    const next = !effectiveAudioVoice;
    if (onToggleAudioVoice) {
      onToggleAudioVoice(next);
    } else {
      setLocalAudioVoice(next);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm">
      <div className="card my-auto flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <Camera size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-slate-900">{title}</h2>
              <p className="truncate text-[11px] text-slate-500">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {scanCount > 0 && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                {scanCount} scanned
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {camErr ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700">
              {camErr}
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-2xl bg-slate-950 aspect-[4/3] flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className={`h-44 w-44 rounded-2xl border-2 transition-colors duration-200 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)] ${
                    flashKind === "ok"
                      ? "border-emerald-300 ring-4 ring-emerald-400/50"
                      : flashKind === "dup"
                      ? "border-amber-300 ring-4 ring-amber-400/50"
                      : flashKind === "err"
                      ? "border-red-400 ring-4 ring-red-400/50"
                      : "border-emerald-400/90"
                  }`}
                />
              </div>

              {statusMessage?.studentName && flashKind && (
                <div className="pointer-events-none absolute bottom-3 left-3 right-3 rounded-xl bg-black/80 px-3.5 py-2 text-center backdrop-blur-sm">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {statusMessage.type === "ok"
                      ? "Scanned · Auto-Advancing"
                      : statusMessage.type === "dup"
                      ? "Already Recorded"
                      : "Attention"}
                  </div>
                  <div className="truncate text-sm font-extrabold text-white">
                    {statusMessage.studentName}
                  </div>
                </div>
              )}

              {paused && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 text-white">
                  <Pause size={26} className="text-amber-300" />
                  <div className="text-xs font-bold uppercase tracking-wider">
                    Scanner Paused
                  </div>
                </div>
              )}

              {!ready && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-xs font-semibold text-white">
                  Starting camera...
                </div>
              )}
            </div>
          )}

          {statusMessage && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                statusMessage.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : statusMessage.type === "dup"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-red-200 bg-red-50 text-red-800"
              }`}
            >
              {statusMessage.type === "ok" ? (
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              ) : statusMessage.type === "dup" ? (
                <AlertTriangle size={15} className="text-amber-600 shrink-0" />
              ) : (
                <AlertCircle size={15} className="text-red-600 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Quick Audio/Voice + Auto-Advance Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e3eae6] bg-[#f8faf9] px-3 py-2">
            <button
              type="button"
              onClick={handleToggleAudio}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                effectiveAudioVoice
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-slate-200/70 text-slate-600"
              }`}
            >
              {effectiveAudioVoice ? <Volume2 size={14} /> : <VolumeX size={14} />}
              {effectiveAudioVoice ? "Beep & Read Name ON" : "Audio/Voice OFF"}
            </button>

            <button
              type="button"
              onClick={() => {
                unlockScanAudio();
                setPaused((p) => !p);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                paused
                  ? "bg-amber-100 text-amber-800"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
              {paused ? "Resume" : "Pause"}
            </button>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={continuous}
                onChange={(e) => {
                  unlockScanAudio();
                  setContinuous(e.target.checked);
                }}
                className="h-4 w-4 rounded accent-forest"
              />
              <Zap size={13} className="text-forest" />
              Auto-advance (keep scanning)
            </label>
            <button type="button" onClick={onClose} className="btn-secondary py-1.5 px-3 text-xs">
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
