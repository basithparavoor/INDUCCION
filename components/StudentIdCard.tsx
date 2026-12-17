"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import jsPDF from "jspdf";
import { Download, Printer, QrCode, X, IdCard, CheckCircle2 } from "lucide-react";
import { formatIstTimestamp, getCampBrand, loadCampLogoDataUrl } from "@/lib/pdfBranding";

export function getStudentQrCodeValue(student: any): string {
  return (
    (student?.registration_no && String(student.registration_no).trim()) ||
    String(student?.id || "")
  );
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

function calcAgeText(dob: string | null | undefined): string {
  if (!dob) return "—";
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return "—";
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age >= 0 ? `${age} yrs` : "—";
}

/**
 * Exports a prefilled A4 PDF Registration Form for each student, including their unique QR code.
 */
export async function exportStudentFormsPdf(
  students: any[],
  opts?: {
    teamMap?: Map<string, string>;
    dormMap?: Map<string, string>;
    registrarMap?: Map<string, string>;
    filename?: string;
  }
) {
  if (!students.length) return;

  const teamMap = opts?.teamMap || new Map<string, string>();
  const dormMap = opts?.dormMap || new Map<string, string>();
  const registrarMap = opts?.registrarMap || new Map<string, string>();

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const brand = getCampBrand();
  const logoUrl = await loadCampLogoDataUrl();
  const pageW = doc.internal.pageSize.getWidth(); // 210mm
  const pageH = doc.internal.pageSize.getHeight(); // 297mm
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 182mm

  for (let i = 0; i < students.length; i++) {
    const st = students[i];
    if (i > 0) doc.addPage();

    // Outer double page border
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.5);
    doc.rect(7, 7, pageW - 14, pageH - 14);
    doc.setDrawColor(184, 146, 74);
    doc.setLineWidth(0.25);
    doc.rect(8.5, 8.5, pageW - 17, pageH - 17);

    // Emerald Header Banner
    doc.setFillColor(18, 61, 53);
    doc.rect(7, 7, pageW - 14, 29, "F");

    // Gold accent stripe
    doc.setFillColor(184, 146, 74);
    doc.rect(7, 36, pageW - 14, 1.5, "F");

    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(184, 146, 74);
        doc.setLineWidth(0.4);
        doc.roundedRect(14, 12, 19, 19, 2.5, 2.5, "FD");
        doc.addImage(logoUrl, "JPEG", 15, 13, 17, 17);
      } catch {
        // Ignore logo draw error
      }
    }

    const titleX = logoUrl ? 38 : 14;
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(brand.name, titleX, 17.8);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(227, 200, 138);
    doc.text("OFFICIAL STUDENT REGISTRATION RECORD (PREFILLED FORM)", titleX, 23.8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(220, 235, 229);
    doc.text(`${brand.institution} · ${brand.dateRange} · ${brand.code}`, titleX, 30);

    // Top Summary Card + QR Box
    const topY = 43;
    doc.setFillColor(248, 250, 249);
    doc.setDrawColor(214, 226, 220);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, topY, contentW, 38, 2.5, 2.5, "FD");

    // Student Name & Registration Pill on left
    const regNo = getStudentQrCodeValue(st) || "PENDING";
    doc.setTextColor(100, 116, 139);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text("APPLICANT / DELEGATE NAME", marginX + 5, topY + 7.5);

    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    const nameLines = doc.splitTextToSize(String(st.full_name || "—"), contentW - 48);
    doc.text(nameLines.slice(0, 2), marginX + 5, topY + 14.5);

    // Registration ID badge
    const pillY = nameLines.length > 1 ? topY + 25.5 : topY + 21;
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(marginX + 5, pillY, 44, 7.5, 1.5, 1.5, "FD");
    doc.setTextColor(18, 61, 53);
    doc.setFont("courier", "bold");
    doc.setFontSize(9.5);
    doc.text(regNo, marginX + 27, pillY + 5.1, { align: "center" });

    // Status summary next to pill
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const arrivedTxt = st.arrived ? "Arrived at Camp" : "Not Arrived";
    doc.text(`Camp Arrival: ${arrivedTxt}`, marginX + 53, pillY + 5.1);

    // QR Code framed on right of top card
    const qrPayload = getStudentQrCodeValue(st);
    const qrUrl = await makeQrDataUrl(qrPayload);
    if (qrUrl) {
      const qrBoxX = marginX + contentW - 36;
      const qrBoxY = topY + 3;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(qrBoxX, qrBoxY, 32, 32, 2, 2, "FD");
      doc.addImage(qrUrl, "PNG", qrBoxX + 2.5, qrBoxY + 1.8, 27, 27);
      doc.setFont("courier", "bold");
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text("SCAN CHECK-IN QR", qrBoxX + 16, qrBoxY + 30.8, { align: "center" });
    }

    // Helper to draw a section title and 2-column form field grid
    let curY = topY + 45;

    const drawSection = (
      sectionTitle: string,
      entries: Array<{ label: string; value: string; fullWidth?: boolean }>
    ) => {
      doc.setFillColor(18, 61, 53);
      doc.roundedRect(marginX, curY, contentW, 7, 1.2, 1.2, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text(sectionTitle.toUpperCase(), marginX + 3.5, curY + 4.8);
      curY += 9;

      const colGap = 4;
      const halfW = (contentW - colGap) / 2;
      let colIdx = 0;

      for (let idx = 0; idx < entries.length; idx++) {
        const item = entries[idx];
        const isFull = Boolean(item.fullWidth);
        if (isFull && colIdx === 1) {
          curY += 13.5;
          colIdx = 0;
        }
        const boxX = isFull ? marginX : marginX + colIdx * (halfW + colGap);
        const boxW = isFull ? contentW : halfW;

        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(220, 228, 223);
        doc.setLineWidth(0.3);
        doc.roundedRect(boxX, curY, boxW, 11.5, 1.2, 1.2, "FD");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.text(item.label.toUpperCase(), boxX + 3, curY + 4);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(9.2);
        doc.setTextColor(15, 23, 42);
        const valText = item.value && String(item.value).trim() ? String(item.value).trim() : "—";
        const clipped = doc.splitTextToSize(valText, boxW - 6)[0] || "—";
        doc.text(clipped, boxX + 3, curY + 9.2);

        if (isFull) {
          curY += 13.5;
          colIdx = 0;
        } else if (colIdx === 1 || idx === entries.length - 1) {
          curY += 13.5;
          colIdx = 0;
        } else {
          colIdx = 1;
        }
      }
      curY += 3;
    };

    drawSection("1. Personal & Academic Particulars", [
      { label: "Registration ID", value: st.registration_no || "—" },
      { label: "Student Full Name", value: st.full_name || "—" },
      { label: "Date of Birth", value: st.dob || "—" },
      { label: "Age", value: calcAgeText(st.dob) },
      { label: "Gender", value: st.gender || "—" },
      { label: "To Class / Grade", value: st.class_grade || "—" },
      { label: "Current Institution", value: st.institution || "—", fullWidth: true },
    ]);

    drawSection("2. Parent / Guardian & Geographical Details", [
      { label: "Parent / Guardian Name", value: st.parent_name || "—" },
      { label: "Parent Mobile", value: st.parent_phone || "—" },
      { label: "Emergency Contact", value: st.emergency_phone || "—" },
      { label: "Division", value: st.division || "—" },
      { label: "Zone", value: st.zone || "—" },
      {
        label: "Registered By",
        value: st.registered_by ? registrarMap.get(st.registered_by) || "Authorized Staff" : "—",
      },
    ]);

    const teamLabel = st.team_id ? teamMap.get(st.team_id) || "Assigned" : "Unassigned";
    const dormLabel = st.dormitory_id ? dormMap.get(st.dormitory_id) || "Assigned" : "Unassigned";
    const feeText = st.fee_paid
      ? `Paid${st.fee_amount ? ` (Rs. ${st.fee_amount})` : ""}`
      : "Pending / Unpaid";
    const examText =
      st.exam_status && st.exam_status !== "not_required"
        ? `${String(st.exam_status).toUpperCase()}${
            st.exam_marks !== null && st.exam_marks !== undefined
              ? ` (${st.exam_marks}/${st.exam_max_marks ?? "?"})`
              : ""
          }`
        : "Not Required";

    drawSection("3. Camp Allocation, Dormitory & Assessment", [
      { label: "Assigned Team", value: teamLabel },
      { label: "Camp Arrival", value: st.arrived ? "Arrived" : "Not Arrived" },
      { label: "Dormitory Room", value: dormLabel },
      { label: "Dormitory Seat No", value: st.dorm_seat_no || "Unassigned" },
      { label: "Registration Fee", value: feeText },
      { label: "Entrance Exam", value: examText },
    ]);

    // Declaration & Signatures Strip
    const sigY = Math.min(curY + 2, pageH - 42);
    doc.setDrawColor(214, 226, 220);
    doc.setFillColor(249, 251, 250);
    doc.roundedRect(marginX, sigY, contentW, 24, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text("DECLARATION & OFFICE VERIFICATION", marginX + 4, sigY + 5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "I confirm that the particulars filled above are accurate and agree to abide by the INDUCCION 5.0 Camp guidelines.",
      marginX + 4,
      sigY + 9.5
    );

    const sigCols = [
      "Student / Guardian Signature",
      "Counter Verification Officer",
      "Camp Coordinator Seal",
    ];
    const sigColW = contentW / 3;
    sigCols.forEach((lbl, idx) => {
      const sx = marginX + idx * sigColW + 6;
      doc.setDrawColor(148, 163, 184);
      doc.line(sx, sigY + 19, sx + sigColW - 14, sigY + 19);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      doc.text(lbl, sx + (sigColW - 14) / 2, sigY + 22.3, { align: "center" });
    });

    // Footer metadata
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Generated ${formatIstTimestamp()} · ${brand.portalUrl} · Record ID: ${st.id || regNo}`,
      marginX,
      pageH - 10.5
    );
    doc.setFont("helvetica", "bold");
    doc.setTextColor(18, 61, 53);
    doc.text(`Page ${i + 1} of ${students.length}`, pageW - marginX, pageH - 10.5, {
      align: "right",
    });
  }

  const fallbackName =
    students.length === 1
      ? `induccion-student-${
          students[0]?.registration_no || students[0]?.full_name || "form"
        }.pdf`
      : `induccion-student-forms-${new Date().toISOString().slice(0, 10)}.pdf`;

  doc.save((opts?.filename || fallbackName).replaceAll(/\s+/g, "-"));
}

/**
 * Exports Portrait Student ID Cards (3 cols × 3 rows = 9 Portrait Cards per A4 Page).
 */
export async function exportIdCardsPdf(
  students: any[],
  teamMap: Map<string, string>,
  filename = `induccion-portrait-id-cards-${new Date().toISOString().slice(0, 10)}.pdf`
) {
  if (!students.length) return;

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const idBrand = getCampBrand();
  const logoUrl = await loadCampLogoDataUrl();
  // Portrait lanyard badge: 58mm × 86mm (3 columns × 3 rows = 9 cards per A4 sheet)
  const cardW = 58;
  const cardH = 86;
  const marginX = 11;
  const marginY = 12.5;
  const gapX = 7;
  const gapY = 7;

  for (let i = 0; i < students.length; i++) {
    const st = students[i];
    const indexOnPage = i % 9;
    if (i > 0 && indexOnPage === 0) {
      doc.addPage();
    }

    const col = indexOnPage % 3;
    const row = Math.floor(indexOnPage / 3);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    // Card surface & double border
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.4);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, "FD");
    doc.setDrawColor(184, 146, 74);
    doc.setLineWidth(0.18);
    doc.roundedRect(x + 0.8, y + 0.8, cardW - 1.6, cardH - 1.6, 2.5, 2.5, "S");

    // Emerald Portrait Header Banner
    doc.setFillColor(18, 61, 53);
    doc.roundedRect(x, y, cardW, 15, 3, 3, "F");
    doc.rect(x, y + 9, cardW, 6, "F");

    // Gold Accent Stripe
    doc.setFillColor(184, 146, 74);
    doc.rect(x, y + 15, cardW, 0.9, "F");

    // Lanyard punch hole guide
    doc.setFillColor(255, 255, 255);
    doc.circle(x + cardW / 2, y + 2.6, 0.9, "F");

    // Logo on left of header
    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + 3.2, y + 4.4, 8.5, 8.5, 1.3, 1.3, "F");
        doc.addImage(logoUrl, "JPEG", x + 3.6, y + 4.8, 7.7, 7.7);
      } catch {
        // Ignore logo error
      }
    }

    const hdrX = logoUrl ? x + 13.5 : x + 4;
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(idBrand.name, hdrX, y + 8.3);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.3);
    doc.setTextColor(227, 200, 138);
    doc.text(`DELEGATE PASS · ${idBrand.dateRange.toUpperCase()}`, hdrX, y + 12.1);

    // Centered Unique QR Code at upper-center
    const qrPayload = getStudentQrCodeValue(st);
    const regNo = qrPayload || "PENDING";
    const qrDataUrl = await makeQrDataUrl(qrPayload);

    const qrBoxSize = 27;
    const qrX = x + (cardW - qrBoxSize) / 2;
    const qrY = y + 18.5;
    if (qrDataUrl) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(214, 226, 220);
      doc.setLineWidth(0.3);
      doc.roundedRect(qrX, qrY, qrBoxSize, qrBoxSize, 2, 2, "FD");
      doc.addImage(qrDataUrl, "PNG", qrX + 1.5, qrY + 1.5, qrBoxSize - 3, qrBoxSize - 3);
    }

    // Registration ID Pill centered below QR
    const pillW = 36;
    const pillX = x + (cardW - pillW) / 2;
    const pillY = qrY + qrBoxSize + 2.2;
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(pillX, pillY, pillW, 5.2, 1.3, 1.3, "FD");
    doc.setTextColor(18, 61, 53);
    doc.setFont("courier", "bold");
    doc.setFontSize(7.5);
    doc.text(regNo, x + cardW / 2, pillY + 3.6, { align: "center" });

    // Student Name centered
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    const nameLines = doc.splitTextToSize(String(st.full_name || "Student"), cardW - 8);
    doc.text(nameLines.slice(0, 2), x + cardW / 2, pillY + 9.8, { align: "center" });

    // Compact Details Block at bottom of Portrait Card
    const boxTop = nameLines.length > 1 ? pillY + 16.5 : pillY + 13.5;
    doc.setFillColor(248, 250, 249);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x + 3.5, boxTop, cardW - 7, y + cardH - boxTop - 3.5, 1.5, 1.5, "FD");

    const teamLabel = st.team_id ? teamMap.get(st.team_id) || "Assigned" : "Unassigned";
    const infoRows = [
      `Div: ${st.division || "—"}`,
      `Zone: ${st.zone || "—"}`,
      `Class: ${st.class_grade || "—"} | ${st.gender || "—"}`,
      `Team: ${teamLabel}`,
      `Seat: ${st.dorm_seat_no || "—"} | Ph: ${st.parent_phone || st.emergency_phone || "—"}`,
    ];

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.setTextColor(51, 65, 85);
    let infoY = boxTop + 4;
    infoRows.forEach((line) => {
      if (infoY > y + cardH - 4.5) return;
      const clipped = doc.splitTextToSize(line, cardW - 11)[0];
      doc.text(clipped, x + 5.5, infoY);
      infoY += 3.9;
    });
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
    <div className="print-id-card w-full max-w-[270px] rounded-2xl border border-[#d6e2dc] bg-white shadow-sm overflow-hidden flex flex-col">
      {/* Portrait Header */}
      <div className="relative bg-forest px-4 pt-3.5 pb-3 text-white border-b-2 border-gold">
        <div className="mx-auto mb-2 h-1.5 w-8 rounded-full bg-white/30" />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/logo.jpg"
              alt="INDUCCION 5.0"
              className="h-8 w-8 rounded-lg bg-white object-contain p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider truncate">
                INDUCCION 5.0
              </div>
              <div className="text-[9px] text-amber-200 font-semibold uppercase tracking-wide truncate">
                Delegate Pass · Dec 2026
              </div>
            </div>
          </div>
          {student.arrived && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 px-2 py-0.5 text-[9px] font-bold text-emerald-100 shrink-0">
              <CheckCircle2 size={9} /> Arrived
            </span>
          )}
        </div>
      </div>

      {/* Portrait Body */}
      <div className="p-4 flex flex-col items-center text-center gap-3 flex-1">
        {/* Centered QR */}
        <div className="flex flex-col items-center gap-1 rounded-xl border border-[#dce4df] bg-white p-2 shadow-xs">
          {qrUrl ? (
            <img src={qrUrl} alt={`QR for ${qrValue}`} className="h-28 w-28" />
          ) : (
            <div className="h-28 w-28 flex items-center justify-center text-slate-300">
              <QrCode size={36} />
            </div>
          )}
          <span className="font-mono text-[8.5px] font-bold uppercase tracking-wider text-slate-400">
            Scan Check-In
          </span>
        </div>

        {/* Registration Pill & Student Name */}
        <div className="space-y-1.5 w-full">
          <div className="inline-block rounded-md border border-emerald-200 bg-mint-soft px-2.5 py-0.5 font-mono text-xs font-bold text-forest">
            {qrValue || "PENDING"}
          </div>
          <div className="font-bold text-sm text-slate-900 leading-snug break-words">
            {student.full_name}
          </div>
        </div>

        {/* Structured Details Footer */}
        <div className="w-full rounded-xl border border-[#e8eeea] bg-[#f8faf9] p-3 text-left text-[11px] text-slate-600 space-y-1 mt-auto">
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-500">Division</span>
            <span className="font-medium text-slate-800 truncate">{student.division || "—"}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-500">Zone</span>
            <span className="font-medium text-slate-800 truncate">{student.zone || "—"}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-500">Class / Gender</span>
            <span className="font-medium text-slate-800 truncate">
              {student.class_grade || "—"} · {student.gender || "—"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-500">Team</span>
            <span className="font-medium text-forest truncate">{teamLabel || "Unassigned"}</span>
          </div>
          {student.dorm_seat_no && (
            <div className="flex justify-between gap-2">
              <span className="font-semibold text-slate-500">Dorm Seat</span>
              <span className="font-mono font-bold text-slate-800">{student.dorm_seat_no}</span>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-500">Contact</span>
            <span className="font-mono text-[10px] text-slate-800">
              {student.parent_phone || student.emergency_phone || "—"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function IdCardsModal({
  students,
  teamMap,
  title = "Student ID Cards & QR Passes (Portrait)",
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
                {students.length} portrait QR pass{students.length === 1 ? "" : "es"} ready to print or download (9/page A4)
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
              {downloading ? "Generating PDF..." : "Download PDF (9/Page)"}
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
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 justify-items-center">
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
