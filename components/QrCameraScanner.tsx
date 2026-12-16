"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, CheckCircle2, AlertCircle, X } from "lucide-react";

export function QrCameraScannerModal({
  title = "Scan Student QR Code",
  subtitle = "Point your phone camera at the student ID card or Hall Ticket QR",
  statusMessage,
  onScan,
  onClose,
}: {
  title?: string;
  subtitle?: string;
  statusMessage?: { type: "ok" | "err"; text: string } | null;
  onScan: (code: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastScannedRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const [continuous, setContinuous] = useState(true);
  const [camErr, setCamErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const onScanRef = useRef(onScan);
  const continuousRef = useRef(continuous);
  const onCloseRef = useRef(onClose);
  onScanRef.current = onScan;
  continuousRef.current = continuous;
  onCloseRef.current = onClose;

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
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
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
                if (
                  code &&
                  (code !== lastScannedRef.current.code ||
                    now - lastScannedRef.current.at > 2000)
                ) {
                  lastScannedRef.current = { code, at: now };
                  try {
                    if (navigator.vibrate) navigator.vibrate(80);
                  } catch {
                    // ignore
                  }
                  await onScanRef.current(code);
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

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-md overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <Camera size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">{title}</h2>
              <p className="text-[11px] text-slate-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3">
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
                <div className="h-44 w-44 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)]" />
              </div>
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
                  : "border-red-200 bg-red-50 text-red-800"
              }`}
            >
              {statusMessage.type === "ok" ? (
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle size={15} className="text-red-600 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={continuous}
                onChange={(e) => setContinuous(e.target.checked)}
                className="h-4 w-4 rounded accent-forest"
              />
              Continuous scan (multiple students)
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
