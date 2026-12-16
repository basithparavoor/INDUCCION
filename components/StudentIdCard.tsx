"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import jsPDF from "jspdf";
import { Download, Printer, QrCode, X, IdCard, CheckCircle2 } from "lucide-react";

export function getStudentQrCodeValue(student: any): string {
  return (student?.registration_no && String(student.registration_no).trim()) || String(student?.id || "");
}

export async function makeQrDataUrl(value: string): Promise<string> {
  if (!value) return "";
  return QRCode.toDataURL(value, {
    width: 240,
    margin: 1,
    color: {
      dark: "#0f2f24",
      light: "#ffffff",
    },
  });
}

async function fetchLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch("/logo.jpg");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Logo read failed"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function exportIdCardsPdf(
  students: any[],
  teamMap: Map<string, string>,
  filename = `induccion-id-cards-${new Date().toISOString().slice(0, 10)}.pdf`
) {
  if (!students.length) return;

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const logoUrl = await fetchLogoDataUrl();
  const cardW = 90;
  const cardH = 56;
  const marginX = 12;
  const marginY = 14;
  const gapX = 6;
  const gapY = 8;

  for (let i = 0; i < students.length; i++) {
    const st = students[i];
    const indexOnPage = i % 8;
    if (i > 0 && indexOnPage === 0) {
      doc.addPage();
    }

    const col = indexOnPage % 2;
    const row = Math.floor(indexOnPage / 2);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    // Outer card border & white background
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, "FD");

    // Emerald top header banner
    doc.setFillColor(18, 61, 53);
    doc.roundedRect(x, y, cardW, 13.5, 3, 3, "F");
    doc.rect(x, y + 8, cardW, 5.5, "F");

    // Gold accent stripe
    doc.setFillColor(184, 146, 74);
    doc.rect(x, y + 13.5, cardW, 0.9, "F");

    // Logo in header
    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + 3, y + 2, 9.5, 9.5, 1.5, 1.5, "F");
        doc.addImage(logoUrl, "JPEG", x + 3.5, y + 2.5, 8.5, 8.5);
      } catch {
        // Skip logo if unsupported
      }
    }

    const titleOffsetX = logoUrl ? x + 15 : x + 4;
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text("INDUCCION 5.0 · DELEGATE PASS", titleOffsetX, y + 6.2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.setTextColor(214, 232, 224);
    doc.text("Thaiba Garden · 21–24 Dec 2026", titleOffsetX, y + 10.2);

    // Student Name
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    const nameLines = doc.splitTextToSize(String(st.full_name || "Student"), 52);
    doc.text(nameLines.slice(0, 2), x + 4, y + 20.5);

    const afterNameY = nameLines.length > 1 ? y + 27.5 : y + 24.5;

    // Registration ID pill
    const regNo = getStudentQrCodeValue(st) || "PENDING";
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(x + 4, afterNameY - 3, 29, 5.2, 1.2, 1.2, "FD");
    doc.setTextColor(18, 61, 53);
    doc.setFont("courier", "bold");
    doc.setFontSize(7.5);
    doc.text(regNo, x + 5.5, afterNameY + 0.6);

    // Details column (left of QR)
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);

    const teamLabel = st.team_id ? teamMap.get(st.team_id) || "Assigned" : "Unassigned";
    const metaLines = [
      `Div: ${st.division || "—"}`,
      `Zone: ${st.zone || "—"}`,
      `Class: ${st.class_grade || "—"}  |  ${st.gender || "—"}`,
      `Team: ${teamLabel}`,
      `Ph: ${st.parent_phone || st.emergency_phone || "—"}`,
    ];

    let lineY = afterNameY + 6.2;
    metaLines.forEach((line) => {
      const clipped = doc.splitTextToSize(line, 52)[0];
      doc.text(clipped, x + 4, lineY);
      lineY += 4.3;
    });

    // Unique QR Code (right side)
    const qrPayload = getStudentQrCodeValue(st);
    const qrDataUrl = await makeQrDataUrl(qrPayload);
    if (qrDataUrl) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x + 59, y + 17.5, 27, 27, 2, 2, "FD");
      doc.addImage(qrDataUrl, "PNG", x + 60.5, y + 19, 24, 24);
      doc.setFont("courier", "bold");
      doc.setFontSize(5.8);
      doc.setTextColor(100, 116, 139);
      doc.text("SCAN CHECK-IN", x + 72.5, y + 48.2, { align: "center" });
    }
  }

  doc.save(filename);
}

export function StudentIdCardPreview({
  student,
  teamLabel,
}: {
  student: any;
  teamLabel?: string;
}) {
  const [qrUrl, setQrUrl] = useState("");
  const qrValue = getStudentQrCodeValue(student);

  useEffect(() => {
    let alive = true;
    makeQrDataUrl(qrValue).then((url) => {
      if (alive) setQrUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [qrValue]);

  return (
    <div className="print-id-card rounded-2xl border border-[#d6e2dc] bg-white shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2.5 bg-forest px-4 py-3 text-white border-b-2 border-gold">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/logo.jpg"
            alt="INDUCCION 5.0"
            className="h-9 w-9 rounded-lg bg-white object-contain p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider truncate">
              INDUCCION 5.0
            </div>
            <div className="text-[10px] text-emerald-100/90 truncate">
              Delegate Pass · 21–24 Dec 2026
            </div>
          </div>
        </div>
        {student.arrived && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold text-emerald-100 shrink-0">
            <CheckCircle2 size={10} /> Arrived
          </span>
        )}
      </div>

      {/* Body */}
      <div className="p-4 flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1.5 flex-1">
          <div className="font-bold text-sm text-slate-900 leading-tight break-words">
            {student.full_name}
          </div>
          <div className="inline-block rounded-md border border-emerald-200 bg-mint-soft px-2 py-0.5 font-mono text-xs font-bold text-forest">
            {qrValue || "PENDING"}
          </div>
          <div className="pt-1 space-y-0.5 text-[11px] text-slate-600">
            <div className="truncate">
              <span className="font-semibold text-slate-800">Div:</span>{" "}
              {student.division || "—"}
            </div>
            <div className="truncate">
              <span className="font-semibold text-slate-800">Zone:</span>{" "}
              {student.zone || "—"}
            </div>
            <div className="truncate">
              <span className="font-semibold text-slate-800">Class:</span>{" "}
              {student.class_grade || "—"} · {student.gender || "—"}
            </div>
            <div className="truncate">
              <span className="font-semibold text-slate-800">Team:</span>{" "}
              {teamLabel || "Unassigned"}
            </div>
            <div className="truncate font-mono text-[10px]">
              <span className="font-sans font-semibold text-slate-800">Ph:</span>{" "}
              {student.parent_phone || student.emergency_phone || "—"}
            </div>
          </div>
        </div>

        {/* Unique QR Code */}
        <div className="shrink-0 flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-white p-2">
          {qrUrl ? (
            <img src={qrUrl} alt={`QR for ${qrValue}`} className="h-24 w-24" />
          ) : (
            <div className="h-24 w-24 flex items-center justify-center text-slate-300">
              <QrCode size={32} />
            </div>
          )}
          <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
            Scan Check-In
          </span>
        </div>
      </div>
    </div>
  );
}

export function IdCardsModal({
  students,
  teamMap,
  title = "Student ID Cards & QR Passes",
  onClose,
}: {
  students: any[];
  teamMap: Map<string, string>;
  title?: string;
  onClose: () => void;
}) {
  const [downloading, setDownloading] = useState(false);

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await exportIdCardsPdf(students, teamMap);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm no-print-bg">
      <div className="card w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <IdCard size={18} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">{title}</h2>
              <p className="text-xs text-slate-500">
                {students.length} unique QR pass{students.length === 1 ? "" : "es"} ready to print or download as A4 PDF
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading || !students.length}
              className="btn text-xs"
            >
              <Download size={14} />
              {downloading ? "Generating PDF..." : "Download PDF (8/Page)"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-secondary text-xs"
            >
              <Printer size={14} /> Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-[#f6f9f7] print-id-cards-sheet">
          <div className="grid gap-4 md:grid-cols-2">
            {students.map((st) => (
              <StudentIdCardPreview
                key={st.id || st.registration_no}
                student={st}
                teamLabel={st.team_id ? teamMap.get(st.team_id) || "Assigned" : "Unassigned"}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
