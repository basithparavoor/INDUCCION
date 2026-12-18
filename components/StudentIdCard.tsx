"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import jsPDF from "jspdf";
import {
  Download,
  Printer,
  QrCode,
  X,
  IdCard,
  CheckCircle2,
  Image as ImageIcon,
  SlidersHorizontal,
  Scissors,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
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

export type PageSizePreset = "a4" | "a5" | "a3" | "letter" | "legal" | "custom";
export type CardSizePreset = "standard_58x86" | "cr80_54x86" | "large_68x102" | "custom";

export type IdSheetConfig = {
  pagePreset: PageSizePreset;
  customPageW: number;
  customPageH: number;
  orientation: "portrait" | "landscape";
  cardPreset: CardSizePreset;
  cardW: number;
  cardH: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
  gapX: number;
  gapY: number;
  bleedMm: number;
  showCropMarks: boolean;
  showCardBorder: boolean;
  centerOnPage: boolean;
};

const PAGE_PRESET_MM: Record<Exclude<PageSizePreset, "custom">, { label: string; w: number; h: number }> = {
  a4: { label: "A4 (210 × 297 mm)", w: 210, h: 297 },
  a5: { label: "A5 (148 × 210 mm)", w: 148, h: 210 },
  a3: { label: "A3 (297 × 420 mm)", w: 297, h: 420 },
  letter: { label: "Letter (215.9 × 279.4 mm)", w: 215.9, h: 279.4 },
  legal: { label: "Legal (215.9 × 355.6 mm)", w: 215.9, h: 355.6 },
};

const CARD_PRESET_MM: Record<Exclude<CardSizePreset, "custom">, { label: string; w: number; h: number }> = {
  standard_58x86: { label: "58 × 86 mm (Standard · 9/A4)", w: 58, h: 86 },
  cr80_54x86: { label: "54 × 85.6 mm (CR80 ID)", w: 54, h: 85.6 },
  large_68x102: { label: "68 × 102 mm (Large Badge)", w: 68, h: 102 },
};

export const DEFAULT_ID_SHEET_CONFIG: IdSheetConfig = {
  pagePreset: "a4",
  customPageW: 210,
  customPageH: 297,
  orientation: "portrait",
  cardPreset: "standard_58x86",
  cardW: 58,
  cardH: 86,
  marginTop: 11,
  marginRight: 11,
  marginBottom: 11,
  marginLeft: 11,
  gapX: 6,
  gapY: 6,
  bleedMm: 2,
  showCropMarks: true,
  showCardBorder: true,
  centerOnPage: true,
};

export function resolveSheetDimensions(cfg: IdSheetConfig) {
  const base =
    cfg.pagePreset === "custom"
      ? { w: Math.max(40, Number(cfg.customPageW) || 210), h: Math.max(40, Number(cfg.customPageH) || 297) }
      : PAGE_PRESET_MM[cfg.pagePreset];

  const minSide = Math.min(base.w, base.h);
  const maxSide = Math.max(base.w, base.h);
  const pageW = cfg.orientation === "landscape" ? maxSide : minSide;
  const pageH = cfg.orientation === "landscape" ? minSide : maxSide;

  const cardW = Math.max(25, Number(cfg.cardW) || 58);
  const cardH = Math.max(35, Number(cfg.cardH) || 86);
  const marginTop = Math.max(0, Number(cfg.marginTop) || 0);
  const marginRight = Math.max(0, Number(cfg.marginRight) || 0);
  const marginBottom = Math.max(0, Number(cfg.marginBottom) || 0);
  const marginLeft = Math.max(0, Number(cfg.marginLeft) || 0);
  const gapX = Math.max(0, Number(cfg.gapX) || 0);
  const gapY = Math.max(0, Number(cfg.gapY) || 0);
  const bleedMm = Math.max(0, Math.min(10, Number(cfg.bleedMm) || 0));

  const availW = Math.max(cardW, pageW - marginLeft - marginRight - bleedMm * 2);
  const availH = Math.max(cardH, pageH - marginTop - marginBottom - bleedMm * 2);

  const cols = Math.max(1, Math.floor((availW + gapX + 0.001) / (cardW + gapX)));
  const rows = Math.max(1, Math.floor((availH + gapY + 0.001) / (cardH + gapY)));
  const perPage = cols * rows;

  const gridW = cols * cardW + Math.max(0, cols - 1) * gapX;
  const gridH = rows * cardH + Math.max(0, rows - 1) * gapY;

  const startX = cfg.centerOnPage
    ? marginLeft + bleedMm + Math.max(0, (availW - gridW) / 2)
    : marginLeft + bleedMm;
  const startY = cfg.centerOnPage
    ? marginTop + bleedMm + Math.max(0, (availH - gridH) / 2)
    : marginTop + bleedMm;

  return {
    pageW,
    pageH,
    cardW,
    cardH,
    marginTop,
    marginRight,
    marginBottom,
    marginLeft,
    gapX,
    gapY,
    bleedMm,
    cols,
    rows,
    perPage,
    startX,
    startY,
  };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return ["—"];
  const lines: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${cur} ${words[i]}`;
    if (ctx.measureText(test).width <= maxW) {
      cur = test;
    } else {
      lines.push(cur);
      cur = words[i];
      if (lines.length >= maxLines) break;
    }
  }
  if (lines.length < maxLines) lines.push(cur);
  return lines.slice(0, maxLines);
}

/**
 * Renders a crisp ~305 DPI Portrait ID Card JPG for a student and triggers download.
 */
export async function exportStudentIdCardJpg(
  student: any,
  teamLabel = "Unassigned",
  opts?: { cardW?: number; cardH?: number; filename?: string }
) {
  if (!student || typeof document === "undefined") return;
  const cardW = opts?.cardW || 58;
  const cardH = opts?.cardH || 86;
  const pxPerMm = 12; // ~305 DPI
  const W = Math.round(cardW * pxPerMm);
  const H = Math.round(cardH * pxPerMm);
  const sx = W / 58;
  const sy = H / 86;
  const u = Math.min(sx, sy);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const idBrand = getCampBrand();
  const qrPayload = getStudentQrCodeValue(student);
  const regNo = qrPayload || "PENDING";
  const [logoUrl, qrDataUrl] = await Promise.all([
    loadCampLogoDataUrl(),
    makeQrDataUrl(qrPayload),
  ]);
  const [logoImg, qrImg] = await Promise.all([
    logoUrl ? loadHtmlImage(logoUrl) : Promise.resolve(null),
    qrDataUrl ? loadHtmlImage(qrDataUrl) : Promise.resolve(null),
  ]);

  // Base white background (clean JPG)
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Emerald header
  const hdrH = 15.5 * sy;
  ctx.fillStyle = "#123D35";
  ctx.fillRect(0, 0, W, hdrH);

  // Gold stripe
  ctx.fillStyle = "#B8924A";
  ctx.fillRect(0, hdrH, W, 1.1 * sy);

  // Lanyard slot
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  fillRoundedRect(ctx, W / 2 - 4 * sx, 1.6 * sy, 8 * sx, 1.4 * sy, 0.7 * u);
  ctx.fill();

  // Logo badge
  if (logoImg) {
    ctx.fillStyle = "#ffffff";
    fillRoundedRect(ctx, 3.2 * sx, 4.5 * sy, 8.8 * u, 8.8 * u, 1.4 * u);
    ctx.fill();
    ctx.drawImage(logoImg, 3.6 * sx, 4.9 * sy, 8 * u, 8 * u);
  }

  // Header brand text
  const hdrTextX = logoImg ? 3.2 * sx + 8.8 * u + 2 * sx : 4 * sx;
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${Math.round(3.1 * u)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText(idBrand.name, hdrTextX, 8.8 * sy);

  ctx.fillStyle = "#E3C88A";
  ctx.font = `700 ${Math.round(1.9 * u)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(`DELEGATE PASS · ${idBrand.dateRange.toUpperCase()}`, hdrTextX, 12.2 * sy);

  // Outer double border
  ctx.strokeStyle = "#123D35";
  ctx.lineWidth = 0.45 * u;
  fillRoundedRect(ctx, 0.5 * u, 0.5 * u, W - u, H - u, 2.5 * u);
  ctx.stroke();

  // Centered QR Code Frame
  const qrBoxSize = 27 * u;
  const qrX = (W - qrBoxSize) / 2;
  const qrY = 19 * sy;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#D6E2DC";
  ctx.lineWidth = 0.35 * u;
  fillRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 2 * u);
  ctx.fill();
  ctx.stroke();
  if (qrImg) {
    ctx.drawImage(qrImg, qrX + 1.5 * u, qrY + 1.5 * u, qrBoxSize - 3 * u, qrBoxSize - 3 * u);
  }

  // SCAN CHECK-IN
  ctx.fillStyle = "#64748B";
  ctx.font = `700 ${Math.round(1.7 * u)}px ui-monospace, monospace`;
  ctx.textAlign = "center";
  ctx.fillText("SCAN CHECK-IN", W / 2, qrY + qrBoxSize + 2.6 * sy);

  // Registration ID Pill
  const pillW = 36 * sx;
  const pillH = 5.4 * sy;
  const pillX = (W - pillW) / 2;
  const pillY = qrY + qrBoxSize + 4 * sy;
  ctx.fillStyle = "#ECFDF5";
  ctx.strokeStyle = "#A7F3D0";
  ctx.lineWidth = 0.35 * u;
  fillRoundedRect(ctx, pillX, pillY, pillW, pillH, 1.4 * u);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#123D35";
  ctx.font = `700 ${Math.round(2.7 * u)}px ui-monospace, monospace`;
  ctx.fillText(regNo, W / 2, pillY + 3.7 * sy);

  // Student Name
  ctx.fillStyle = "#0F172A";
  ctx.font = `800 ${Math.round(3.15 * u)}px system-ui, -apple-system, sans-serif`;
  const nameLines = wrapCanvasText(ctx, String(student.full_name || "Student"), W - 8 * sx, 2);
  nameLines.forEach((ln, idx) => {
    ctx.fillText(ln, W / 2, pillY + 9.5 * sy + idx * 3.8 * sy);
  });

  // Details Box
  const boxTop = pillY + (nameLines.length > 1 ? 15.8 : 12.6) * sy;
  const boxH = H - boxTop - 3 * sy;
  ctx.fillStyle = "#F8FAF9";
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 0.3 * u;
  fillRoundedRect(ctx, 3.4 * sx, boxTop, W - 6.8 * sx, boxH, 1.6 * u);
  ctx.fill();
  ctx.stroke();

  const detailPairs: [string, string][] = [
    ["Division", student.division || "—"],
    ["Zone", student.zone || "—"],
    ["Class / Gender", `${student.class_grade || "—"} · ${student.gender || "—"}`],
    ["Team", teamLabel || "Unassigned"],
    ...(student.dorm_seat_no ? ([["Dorm Seat", String(student.dorm_seat_no)]] as [string, string][]) : []),
    ["Contact", student.parent_phone || student.emergency_phone || "—"],
  ];

  const rowStep = Math.min(3.9 * sy, (boxH - 2 * sy) / Math.max(detailPairs.length, 1));
  let infoY = boxTop + 3.5 * sy;
  for (const [lbl, val] of detailPairs) {
    if (infoY > H - 4 * sy) break;
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748B";
    ctx.font = `600 ${Math.round(2.0 * u)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(lbl, 5.2 * sx, infoY);

    ctx.textAlign = "right";
    ctx.fillStyle = lbl === "Team" ? "#123D35" : "#0F172A";
    ctx.font = `700 ${Math.round(2.0 * u)}px system-ui, -apple-system, sans-serif`;
    let txt = String(val || "—");
    while (txt.length > 3 && ctx.measureText(txt).width > W - 26 * sx) {
      txt = `${txt.slice(0, -2)}…`;
    }
    ctx.fillText(txt, W - 5.2 * sx, infoY);
    infoY += rowStep;
  }

  const dataUrl = canvas.toDataURL("image/jpeg", 0.96);
  const a = document.createElement("a");
  a.href = dataUrl;
  const safeName = String(regNo || student.full_name || "card").replaceAll(/[^a-zA-Z0-9_-]+/g, "-");
  a.download = opts?.filename || `induccion-id-${safeName}.jpg`;
  a.click();
}

function drawCropMarks(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  bleedMm: number
) {
  const offset = bleedMm > 0 ? bleedMm + 0.6 : 0.8;
  const markLen = 2.6;
  doc.setDrawColor(45, 55, 72);
  doc.setLineWidth(0.16);

  // Top-left
  doc.line(x - offset - markLen, y, x - offset, y);
  doc.line(x, y - offset - markLen, x, y - offset);
  // Top-right
  doc.line(x + w + offset, y, x + w + offset + markLen, y);
  doc.line(x + w, y - offset - markLen, x + w, y - offset);
  // Bottom-left
  doc.line(x - offset - markLen, y + h, x - offset, y + h);
  doc.line(x, y + h + offset, x, y + h + offset + markLen);
  // Bottom-right
  doc.line(x + w + offset, y + h, x + w + offset + markLen, y + h);
  doc.line(x + w, y + h + offset, x + w, y + h + offset + markLen);
}

/**
 * Exports Portrait Student ID Cards with customizable page size, orientation, margins, card gaps, bleed, and crop marks.
 */
export async function exportCustomIdCardsPdf(
  students: any[],
  teamMap: Map<string, string>,
  config: IdSheetConfig = DEFAULT_ID_SHEET_CONFIG,
  filename?: string
) {
  if (!students.length) return;

  const m = resolveSheetDimensions(config);
  const doc = new jsPDF({
    orientation: config.orientation,
    unit: "mm",
    format: [m.pageW, m.pageH],
  });

  const idBrand = getCampBrand();
  const logoUrl = await loadCampLogoDataUrl();
  const sx = m.cardW / 58;
  const sy = m.cardH / 86;
  const u = Math.min(sx, sy);

  for (let i = 0; i < students.length; i++) {
    const st = students[i];
    const indexOnPage = i % m.perPage;
    if (i > 0 && indexOnPage === 0) {
      doc.addPage([m.pageW, m.pageH], config.orientation);
    }

    const col = indexOnPage % m.cols;
    const row = Math.floor(indexOnPage / m.cols);
    const x = m.startX + col * (m.cardW + m.gapX);
    const y = m.startY + row * (m.cardH + m.gapY);
    const b = m.bleedMm;

    // Bleed layer extending card background & header outward cleanly before trimming
    if (b > 0) {
      doc.setFillColor(255, 255, 255);
      doc.rect(x - b, y - b, m.cardW + 2 * b, m.cardH + 2 * b, "F");
      doc.setFillColor(18, 61, 53);
      doc.rect(x - b, y - b, m.cardW + 2 * b, 15 * sy + b, "F");
      doc.setFillColor(184, 146, 74);
      doc.rect(x - b, y + 15 * sy, m.cardW + 2 * b, 0.9 * sy, "F");
    }

    // Trim card surface & border
    if (b === 0) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(x, y, m.cardW, m.cardH, 3 * u, 3 * u, "F");
      doc.setFillColor(18, 61, 53);
      doc.roundedRect(x, y, m.cardW, 15 * sy, 3 * u, 3 * u, "F");
      doc.rect(x, y + 9 * sy, m.cardW, 6 * sy, "F");
      doc.setFillColor(184, 146, 74);
      doc.rect(x, y + 15 * sy, m.cardW, 0.9 * sy, "F");
    }

    if (config.showCardBorder) {
      doc.setDrawColor(18, 61, 53);
      doc.setLineWidth(0.35 * u);
      doc.roundedRect(x, y, m.cardW, m.cardH, b > 0 ? 0 : 3 * u, b > 0 ? 0 : 3 * u, "S");
      doc.setDrawColor(184, 146, 74);
      doc.setLineWidth(0.16 * u);
      doc.roundedRect(x + 0.8 * u, y + 0.8 * u, m.cardW - 1.6 * u, m.cardH - 1.6 * u, 2 * u, 2 * u, "S");
    }

    // Lanyard punch hole guide
    doc.setFillColor(255, 255, 255);
    doc.circle(x + m.cardW / 2, y + 2.6 * sy, 0.9 * u, "F");

    // Logo on left of header
    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + 3.2 * sx, y + 4.4 * sy, 8.5 * u, 8.5 * u, 1.3 * u, 1.3 * u, "F");
        doc.addImage(logoUrl, "JPEG", x + 3.6 * sx, y + 4.8 * sy, 7.7 * u, 7.7 * u);
      } catch {
        // Ignore logo error
      }
    }

    const hdrX = logoUrl ? x + 3.6 * sx + 8.9 * u : x + 4 * sx;
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8 * u);
    doc.text(idBrand.name, hdrX, y + 8.3 * sy);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.3 * u);
    doc.setTextColor(227, 200, 138);
    doc.text(`DELEGATE PASS · ${idBrand.dateRange.toUpperCase()}`, hdrX, y + 12.1 * sy);

    // Centered Unique QR Code
    const qrPayload = getStudentQrCodeValue(st);
    const regNo = qrPayload || "PENDING";
    const qrDataUrl = await makeQrDataUrl(qrPayload);

    const qrBoxSize = 27 * u;
    const qrX = x + (m.cardW - qrBoxSize) / 2;
    const qrY = y + 18.5 * sy;
    if (qrDataUrl) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(214, 226, 220);
      doc.setLineWidth(0.3 * u);
      doc.roundedRect(qrX, qrY, qrBoxSize, qrBoxSize, 2 * u, 2 * u, "FD");
      doc.addImage(qrDataUrl, "PNG", qrX + 1.5 * u, qrY + 1.5 * u, qrBoxSize - 3 * u, qrBoxSize - 3 * u);
    }

    // Registration ID Pill centered below QR
    const pillW = Math.min(36 * sx, m.cardW - 8 * sx);
    const pillX = x + (m.cardW - pillW) / 2;
    const pillY = qrY + qrBoxSize + 2.2 * sy;
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(pillX, pillY, pillW, 5.2 * sy, 1.3 * u, 1.3 * u, "FD");
    doc.setTextColor(18, 61, 53);
    doc.setFont("courier", "bold");
    doc.setFontSize(7.5 * u);
    doc.text(regNo, x + m.cardW / 2, pillY + 3.6 * sy, { align: "center" });

    // Student Name centered
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9 * u);
    const nameLines = doc.splitTextToSize(String(st.full_name || "Student"), m.cardW - 8 * sx);
    doc.text(nameLines.slice(0, 2), x + m.cardW / 2, pillY + 9.8 * sy, { align: "center" });

    // Compact Details Block at bottom of Portrait Card
    const boxTop = nameLines.length > 1 ? pillY + 16.5 * sy : pillY + 13.5 * sy;
    doc.setFillColor(248, 250, 249);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x + 3.5 * sx, boxTop, m.cardW - 7 * sx, y + m.cardH - boxTop - 3.5 * sy, 1.5 * u, 1.5 * u, "FD");

    const teamLabel = st.team_id ? teamMap.get(st.team_id) || "Assigned" : "Unassigned";
    const infoRows = [
      `Div: ${st.division || "—"}`,
      `Zone: ${st.zone || "—"}`,
      `Class: ${st.class_grade || "—"} | ${st.gender || "—"}`,
      `Team: ${teamLabel}`,
      `Seat: ${st.dorm_seat_no || "—"} | Ph: ${st.parent_phone || st.emergency_phone || "—"}`,
    ];

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2 * u);
    doc.setTextColor(51, 65, 85);
    let infoY = boxTop + 4 * sy;
    infoRows.forEach((line) => {
      if (infoY > y + m.cardH - 4.2 * sy) return;
      const clipped = doc.splitTextToSize(line, m.cardW - 11 * sx)[0];
      doc.text(clipped, x + 5.5 * sx, infoY);
      infoY += 3.9 * sy;
    });

    if (config.showCropMarks) {
      drawCropMarks(doc, x, y, m.cardW, m.cardH, b);
    }
  }

  const outName =
    filename ||
    `induccion-id-cards-${config.pagePreset}-${config.orientation}-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(outName);
}

/**
 * Exports Portrait Student ID Cards (3 cols × 3 rows = 9 Portrait Cards per A4 Page).
 */
export async function exportIdCardsPdf(
  students: any[],
  teamMap: Map<string, string>,
  filename = `induccion-portrait-id-cards-${new Date().toISOString().slice(0, 10)}.pdf`
) {
  return exportCustomIdCardsPdf(students, teamMap, DEFAULT_ID_SHEET_CONFIG, filename);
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
  const [viewMode, setViewMode] = useState<"cards" | "sheet">("cards");
  const [downloading, setDownloading] = useState(false);
  const [downloadingJpgId, setDownloadingJpgId] = useState<string | null>(null);
  const [sheetCfg, setSheetCfg] = useState<IdSheetConfig>(DEFAULT_ID_SHEET_CONFIG);
  const [uniformMargin, setUniformMargin] = useState<string>("11");
  const [previewPage, setPreviewPage] = useState(1);

  const metrics = useMemo(() => resolveSheetDimensions(sheetCfg), [sheetCfg]);
  const totalPages = Math.max(1, Math.ceil(students.length / metrics.perPage));
  const clampedPage = Math.min(previewPage, totalPages);
  const pageStudents = useMemo(() => {
    const start = (clampedPage - 1) * metrics.perPage;
    return students.slice(start, start + metrics.perPage);
  }, [students, clampedPage, metrics.perPage]);

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await exportCustomIdCardsPdf(students, teamMap, sheetCfg);
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadSingleJpg = async (st: any) => {
    const sid = st.id || st.registration_no || st.full_name;
    setDownloadingJpgId(sid);
    try {
      await exportStudentIdCardJpg(
        st,
        st.team_id ? teamMap.get(st.team_id) || "Assigned" : "Unassigned",
        { cardW: sheetCfg.cardW, cardH: sheetCfg.cardH }
      );
    } finally {
      setDownloadingJpgId(null);
    }
  };

  const applyUniformMargins = (val: number) => {
    const v = Math.max(0, Number.isFinite(val) ? val : 0);
    setUniformMargin(String(v));
    setSheetCfg((prev) => ({
      ...prev,
      marginTop: v,
      marginRight: v,
      marginBottom: v,
      marginLeft: v,
    }));
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm no-print-bg">
      <div className="card w-full max-w-6xl max-h-[94dvh] flex flex-col overflow-hidden shadow-2xl">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <IdCard size={18} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">{title}</h2>
              <p className="text-xs text-slate-500">
                {students.length} portrait pass{students.length === 1 ? "" : "es"} · {metrics.cols}×{metrics.rows} ({metrics.perPage}/page on{" "}
                {sheetCfg.pagePreset === "custom" ? `${metrics.pageW}×${metrics.pageH}mm` : sheetCfg.pagePreset.toUpperCase()})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#dce4df] bg-[#f8faf9] p-1">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === "cards" ? "bg-forest text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ImageIcon size={13} /> Cards &amp; JPG
              </button>
              <button
                type="button"
                onClick={() => setViewMode("sheet")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === "sheet" ? "bg-forest text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <SlidersHorizontal size={13} /> Page Sheet &amp; Cut Setup
              </button>
            </div>

            {students.length === 1 && (
              <button
                type="button"
                onClick={() => handleDownloadSingleJpg(students[0])}
                disabled={Boolean(downloadingJpgId)}
                className="btn-secondary text-xs"
              >
                <ImageIcon size={14} />
                {downloadingJpgId ? "Saving JPG..." : "Download JPG"}
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading || !students.length}
              className="btn text-xs"
            >
              <Download size={14} />
              {downloading
                ? "Generating PDF..."
                : viewMode === "sheet"
                ? `Download Sheet PDF (${metrics.perPage}/Page)`
                : `Download PDF (${metrics.perPage}/Page)`}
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

        {viewMode === "cards" ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-6 bg-[#f6f9f7] print-id-cards-sheet">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 justify-items-center">
              {students.map((st) => {
                const sid = st.id || st.registration_no || st.full_name;
                return (
                  <div key={sid} className="flex flex-col items-center gap-2 w-full max-w-[270px]">
                    <StudentIdCardPreview
                      student={st}
                      teamLabel={st.team_id ? teamMap.get(st.team_id) || "Assigned" : "Unassigned"}
                    />
                    <button
                      type="button"
                      onClick={() => handleDownloadSingleJpg(st)}
                      disabled={downloadingJpgId === sid}
                      className="no-print w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#d6e2dc] bg-white px-3 py-1.5 text-xs font-semibold text-forest hover:bg-mint-soft transition"
                    >
                      <ImageIcon size={13} />
                      {downloadingJpgId === sid ? "Rendering JPG..." : "Download Card JPG"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-[#f4f7f5]">
            {/* Sheet & Cutting Customizer Controls */}
            <div className="no-print w-full lg:w-[370px] shrink-0 overflow-y-auto border-b lg:border-b-0 lg:border-r border-[#dce4df] bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-forest">
                    Sheet Layout &amp; Print Settings
                  </div>
                  <div className="text-[11px] text-slate-500">
                    All dimensions in millimeters (mm)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSheetCfg(DEFAULT_ID_SHEET_CONFIG);
                    setUniformMargin("11");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <RotateCcw size={11} /> Reset
                </button>
              </div>

              {/* Page Size & Orientation */}
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Page Size
                  <select
                    className="input mt-1 py-1.5 text-xs font-semibold"
                    value={sheetCfg.pagePreset}
                    onChange={(e) => {
                      const preset = e.target.value as PageSizePreset;
                      setPreviewPage(1);
                      setSheetCfg((prev) => ({ ...prev, pagePreset: preset }));
                    }}
                  >
                    <option value="a4">A4 (210 × 297 mm)</option>
                    <option value="a5">A5 (148 × 210 mm)</option>
                    <option value="a3">A3 (297 × 420 mm)</option>
                    <option value="letter">Letter (215.9 × 279.4)</option>
                    <option value="legal">Legal (215.9 × 355.6)</option>
                    <option value="custom">Custom Size (mm)</option>
                  </select>
                </label>

                <label className="block text-[11px] font-semibold text-slate-700">
                  Orientation
                  <select
                    className="input mt-1 py-1.5 text-xs font-semibold"
                    value={sheetCfg.orientation}
                    onChange={(e) => {
                      setPreviewPage(1);
                      setSheetCfg((prev) => ({
                        ...prev,
                        orientation: e.target.value as "portrait" | "landscape",
                      }));
                    }}
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </label>
              </div>

              {sheetCfg.pagePreset === "custom" && (
                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#dce4df] bg-[#f8faf9] p-2.5">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Page Width (mm)
                    <input
                      type="number"
                      min={40}
                      max={1000}
                      step={0.5}
                      className="input mt-1 py-1 text-xs font-mono"
                      value={sheetCfg.customPageW}
                      onChange={(e) =>
                        setSheetCfg((prev) => ({ ...prev, customPageW: Number(e.target.value) || 210 }))
                      }
                    />
                  </label>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Page Height (mm)
                    <input
                      type="number"
                      min={40}
                      max={1000}
                      step={0.5}
                      className="input mt-1 py-1 text-xs font-mono"
                      value={sheetCfg.customPageH}
                      onChange={(e) =>
                        setSheetCfg((prev) => ({ ...prev, customPageH: Number(e.target.value) || 297 }))
                      }
                    />
                  </label>
                </div>
              )}

              {/* Card Size */}
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold text-slate-700">
                  ID Card Size
                  <select
                    className="input mt-1 py-1.5 text-xs font-semibold"
                    value={sheetCfg.cardPreset}
                    onChange={(e) => {
                      const cp = e.target.value as CardSizePreset;
                      setPreviewPage(1);
                      if (cp === "custom") {
                        setSheetCfg((prev) => ({ ...prev, cardPreset: "custom" }));
                      } else {
                        const dims = CARD_PRESET_MM[cp];
                        setSheetCfg((prev) => ({
                          ...prev,
                          cardPreset: cp,
                          cardW: dims.w,
                          cardH: dims.h,
                        }));
                      }
                    }}
                  >
                    <option value="standard_58x86">58 × 86 mm (Standard · 9/A4)</option>
                    <option value="cr80_54x86">54 × 85.6 mm (CR80 PVC)</option>
                    <option value="large_68x102">68 × 102 mm (Large Badge)</option>
                    <option value="custom">Custom Card Size (mm)</option>
                  </select>
                </label>

                {sheetCfg.cardPreset === "custom" && (
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#dce4df] bg-[#f8faf9] p-2.5">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Card Width (mm)
                      <input
                        type="number"
                        min={25}
                        max={200}
                        step={0.5}
                        className="input mt-1 py-1 text-xs font-mono"
                        value={sheetCfg.cardW}
                        onChange={(e) =>
                          setSheetCfg((prev) => ({ ...prev, cardW: Number(e.target.value) || 58 }))
                        }
                      />
                    </label>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Card Height (mm)
                      <input
                        type="number"
                        min={35}
                        max={280}
                        step={0.5}
                        className="input mt-1 py-1 text-xs font-mono"
                        value={sheetCfg.cardH}
                        onChange={(e) =>
                          setSheetCfg((prev) => ({ ...prev, cardH: Number(e.target.value) || 86 }))
                        }
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Page Margins */}
              <div className="rounded-xl border border-[#dce4df] bg-[#f8faf9] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-800">Page Margins (mm)</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-500">All:</span>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      step={0.5}
                      value={uniformMargin}
                      onChange={(e) => applyUniformMargins(Number(e.target.value))}
                      className="w-14 rounded-lg border border-[#d6e0da] bg-white px-2 py-0.5 font-mono text-[11px] text-center outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      ["marginTop", "Top"],
                      ["marginRight", "Right"],
                      ["marginBottom", "Bottom"],
                      ["marginLeft", "Left"],
                    ] as const
                  ).map(([key, lbl]) => (
                    <label key={key} className="block text-[10px] font-semibold text-slate-600 text-center">
                      {lbl}
                      <input
                        type="number"
                        min={0}
                        max={60}
                        step={0.5}
                        className="input mt-0.5 py-1 px-1 text-center font-mono text-[11px]"
                        value={sheetCfg[key]}
                        onChange={(e) =>
                          setSheetCfg((prev) => ({ ...prev, [key]: Math.max(0, Number(e.target.value) || 0) }))
                        }
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Space Between Cards & Bleeding */}
              <div className="grid grid-cols-3 gap-2">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Gap Horiz. (mm)
                  <input
                    type="number"
                    min={0}
                    max={40}
                    step={0.5}
                    className="input mt-1 py-1.5 font-mono text-xs"
                    value={sheetCfg.gapX}
                    onChange={(e) =>
                      setSheetCfg((prev) => ({ ...prev, gapX: Math.max(0, Number(e.target.value) || 0) }))
                    }
                  />
                </label>
                <label className="block text-[11px] font-semibold text-slate-700">
                  Gap Vert. (mm)
                  <input
                    type="number"
                    min={0}
                    max={40}
                    step={0.5}
                    className="input mt-1 py-1.5 font-mono text-xs"
                    value={sheetCfg.gapY}
                    onChange={(e) =>
                      setSheetCfg((prev) => ({ ...prev, gapY: Math.max(0, Number(e.target.value) || 0) }))
                    }
                  />
                </label>
                <label className="block text-[11px] font-semibold text-slate-700">
                  Bleed (mm)
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    className="input mt-1 py-1.5 font-mono text-xs"
                    value={sheetCfg.bleedMm}
                    onChange={(e) =>
                      setSheetCfg((prev) => ({
                        ...prev,
                        bleedMm: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                      }))
                    }
                  />
                </label>
              </div>

              {/* Cutting Marks & Grid Toggles */}
              <div className="space-y-2 rounded-xl border border-[#dce4df] bg-[#f8faf9] p-3 text-xs">
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sheetCfg.showCropMarks}
                    onChange={(e) =>
                      setSheetCfg((prev) => ({ ...prev, showCropMarks: e.target.checked }))
                    }
                    className="h-4 w-4 rounded accent-forest"
                  />
                  <Scissors size={13} className="text-forest" />
                  Print Cutting / Crop Marks
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sheetCfg.showCardBorder}
                    onChange={(e) =>
                      setSheetCfg((prev) => ({ ...prev, showCardBorder: e.target.checked }))
                    }
                    className="h-4 w-4 rounded accent-forest"
                  />
                  Show Trim Card Border
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sheetCfg.centerOnPage}
                    onChange={(e) =>
                      setSheetCfg((prev) => ({ ...prev, centerOnPage: e.target.checked }))
                    }
                    className="h-4 w-4 rounded accent-forest"
                  />
                  Center Cards Grid on Sheet
                </label>
              </div>

              {/* Calculated Sheet Info */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] text-emerald-950 space-y-1">
                <div className="font-bold">
                  Layout Summary: {metrics.cols} col{metrics.cols === 1 ? "" : "s"} × {metrics.rows} row
                  {metrics.rows === 1 ? "" : "s"} = {metrics.perPage} cards/page
                </div>
                <div>
                  Page: <span className="font-mono">{metrics.pageW} × {metrics.pageH} mm</span> · Total Pages:{" "}
                  <strong>{totalPages}</strong>
                </div>
                {metrics.bleedMm > 0 && Math.min(metrics.gapX, metrics.gapY) < metrics.bleedMm * 2 && (
                  <div className="text-amber-800 font-semibold">
                    Tip: Set Gaps to at least {metrics.bleedMm * 2} mm so neighboring {metrics.bleedMm} mm bleeds don&apos;t touch.
                  </div>
                )}
              </div>
            </div>

            {/* Live Scaled Page Preview Canvas */}
            <div className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col items-center gap-4">
              <div className="no-print flex flex-wrap items-center justify-between gap-3 w-full max-w-2xl">
                <div className="text-xs font-bold text-slate-700">
                  Live Sheet Preview ·{" "}
                  <span className="font-mono text-forest">
                    {metrics.pageW} × {metrics.pageH} mm
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={clampedPage <= 1}
                    onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 disabled:opacity-40"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="px-2 text-xs font-semibold text-slate-700">
                    Page {clampedPage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={clampedPage >= totalPages}
                    onClick={() => setPreviewPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 disabled:opacity-40"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>

              {/* Exact Proportional Paper Sheet */}
              <div
                className="relative bg-white shadow-xl border border-slate-300 shrink-0"
                style={{
                  width: sheetCfg.orientation === "landscape" ? "min(100%, 620px)" : "min(100%, 440px)",
                  aspectRatio: `${metrics.pageW} / ${metrics.pageH}`,
                }}
              >
                {/* Margin guide outline */}
                <div
                  className="pointer-events-none absolute border border-dashed border-sky-300/80"
                  style={{
                    top: `${(metrics.marginTop / metrics.pageH) * 100}%`,
                    right: `${(metrics.marginRight / metrics.pageW) * 100}%`,
                    bottom: `${(metrics.marginBottom / metrics.pageH) * 100}%`,
                    left: `${(metrics.marginLeft / metrics.pageW) * 100}%`,
                  }}
                />

                {/* Card Slots on Current Page */}
                {pageStudents.map((st, idx) => {
                  const col = idx % metrics.cols;
                  const row = Math.floor(idx / metrics.cols);
                  const x = metrics.startX + col * (metrics.cardW + metrics.gapX);
                  const y = metrics.startY + row * (metrics.cardH + metrics.gapY);
                  const b = metrics.bleedMm;
                  const leftPct = (x / metrics.pageW) * 100;
                  const topPct = (y / metrics.pageH) * 100;
                  const wPct = (metrics.cardW / metrics.pageW) * 100;
                  const hPct = (metrics.cardH / metrics.pageH) * 100;
                  const bleedLeftPct = ((x - b) / metrics.pageW) * 100;
                  const bleedTopPct = ((y - b) / metrics.pageH) * 100;
                  const bleedWPct = ((metrics.cardW + 2 * b) / metrics.pageW) * 100;
                  const bleedHPct = ((metrics.cardH + 2 * b) / metrics.pageH) * 100;

                  return (
                    <div key={st.id || st.registration_no || idx}>
                      {b > 0 && (
                        <div
                          className="absolute bg-rose-100/70 border border-rose-300/70"
                          style={{
                            left: `${bleedLeftPct}%`,
                            top: `${bleedTopPct}%`,
                            width: `${bleedWPct}%`,
                            height: `${bleedHPct}%`,
                          }}
                        />
                      )}
                      <div
                        className={`absolute bg-white flex flex-col items-center justify-between overflow-hidden ${
                          sheetCfg.showCardBorder ? "border border-[#123D35]/70" : ""
                        }`}
                        style={{
                          left: `${leftPct}%`,
                          top: `${topPct}%`,
                          width: `${wPct}%`,
                          height: `${hPct}%`,
                        }}
                      >
                        <div className="w-full h-[18%] bg-[#123D35] border-b-2 border-[#B8924A] flex items-center justify-center px-1">
                          <span className="text-[7px] font-extrabold text-white truncate">
                            INDUCCION 5.0
                          </span>
                        </div>
                        <div className="my-auto flex flex-col items-center px-1 text-center gap-0.5 min-w-0 w-full">
                          <div className="w-5 h-5 rounded border border-slate-300 bg-slate-50 flex items-center justify-center">
                            <QrCode size={12} className="text-forest" />
                          </div>
                          <span className="font-mono text-[6px] font-bold text-forest truncate max-w-full">
                            {getStudentQrCodeValue(st) || "ID"}
                          </span>
                          <span className="text-[7px] font-bold text-slate-900 truncate max-w-full">
                            {st.full_name}
                          </span>
                        </div>
                        <div className="w-full h-[14%] bg-[#f8faf9] border-t border-slate-200 flex items-center justify-center px-1">
                          <span className="text-[5.5px] text-slate-500 truncate">
                            {st.zone || st.division || "Delegate Pass"}
                          </span>
                        </div>
                      </div>

                      {/* Trim / Cutting Marks */}
                      {sheetCfg.showCropMarks && (
                        <>
                          <span
                            className="pointer-events-none absolute bg-slate-700"
                            style={{
                              left: `${((x - b - 2.6) / metrics.pageW) * 100}%`,
                              top: `${topPct}%`,
                              width: `${(2.2 / metrics.pageW) * 100}%`,
                              height: "1px",
                            }}
                          />
                          <span
                            className="pointer-events-none absolute bg-slate-700"
                            style={{
                              left: `${leftPct}%`,
                              top: `${((y - b - 2.6) / metrics.pageH) * 100}%`,
                              width: "1px",
                              height: `${(2.2 / metrics.pageH) * 100}%`,
                            }}
                          />
                          <span
                            className="pointer-events-none absolute bg-slate-700"
                            style={{
                              left: `${((x + metrics.cardW + b + 0.4) / metrics.pageW) * 100}%`,
                              top: `${topPct}%`,
                              width: `${(2.2 / metrics.pageW) * 100}%`,
                              height: "1px",
                            }}
                          />
                          <span
                            className="pointer-events-none absolute bg-slate-700"
                            style={{
                              left: `${((x + metrics.cardW) / metrics.pageW) * 100}%`,
                              top: `${((y - b - 2.6) / metrics.pageH) * 100}%`,
                              width: "1px",
                              height: `${(2.2 / metrics.pageH) * 100}%`,
                            }}
                          />
                          <span
                            className="pointer-events-none absolute bg-slate-700"
                            style={{
                              left: `${((x - b - 2.6) / metrics.pageW) * 100}%`,
                              top: `${((y + metrics.cardH) / metrics.pageH) * 100}%`,
                              width: `${(2.2 / metrics.pageW) * 100}%`,
                              height: "1px",
                            }}
                          />
                          <span
                            className="pointer-events-none absolute bg-slate-700"
                            style={{
                              left: `${leftPct}%`,
                              top: `${((y + metrics.cardH + b + 0.4) / metrics.pageH) * 100}%`,
                              width: "1px",
                              height: `${(2.2 / metrics.pageH) * 100}%`,
                            }}
                          />
                          <span
                            className="pointer-events-none absolute bg-slate-700"
                            style={{
                              left: `${((x + metrics.cardW + b + 0.4) / metrics.pageW) * 100}%`,
                              top: `${((y + metrics.cardH) / metrics.pageH) * 100}%`,
                              width: `${(2.2 / metrics.pageW) * 100}%`,
                              height: "1px",
                            }}
                          />
                          <span
                            className="pointer-events-none absolute bg-slate-700"
                            style={{
                              left: `${((x + metrics.cardW) / metrics.pageW) * 100}%`,
                              top: `${((y + metrics.cardH + b + 0.4) / metrics.pageH) * 100}%`,
                              width: "1px",
                              height: `${(2.2 / metrics.pageH) * 100}%`,
                            }}
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 border border-dashed border-sky-400" /> Page Margins
                </span>
                {metrics.bleedMm > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 bg-rose-200 border border-rose-300" /> Bleed ({metrics.bleedMm} mm)
                  </span>
                )}
                {sheetCfg.showCropMarks && (
                  <span className="inline-flex items-center gap-1.5">
                    <Scissors size={11} /> Cutting Marks
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
