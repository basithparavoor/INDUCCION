"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import jsPDF from "jspdf";
import {
  Award,
  CheckCircle2,
  Download,
  QrCode,
  ShieldCheck,
  X,
} from "lucide-react";
import { getStudentQrCodeValue } from "./StudentIdCard";
import { getCampBrand, loadCampLogoDataUrl } from "@/lib/pdfBranding";

async function fetchLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch("/logo.jpg");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Logo load failed"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function fetchPublicImageDataUrl(path: string): Promise<string | null> {
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error(`Image load failed: ${path}`));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function getCertificateCode(student: any): string {
  const reg = getStudentQrCodeValue(student);
  return `CERT-${reg || "STUDENT"}`;
}

export function getCertificateVerifyUrl(student: any, originOverride?: string): string {
  const origin =
    originOverride ||
    (typeof window !== "undefined" ? window.location.origin : "");
  const code = getStudentQrCodeValue(student);
  const param = student?.registration_no
    ? `reg=${encodeURIComponent(student.registration_no)}`
    : `id=${encodeURIComponent(code)}`;
  return `${origin}/verify?${param}`;
}

export type CertificateOptions = {
  teamMap?: Map<string, string>;
  courseTitle?: string;
  campDates?: string;
  signatoryLeftTitle?: string;
  signatoryLeftSub?: string;
  signatoryRightTitle?: string;
  signatoryRightSub?: string;
  issueDateText?: string;
  filename?: string;
  onProgress?: (done: number, total: number) => void;
};

/**
 * Helper to draw a scalloped/starburst gold award rosette with dark-green ribbons in jsPDF.
 */
function drawAwardRosettePdf(
  doc: jsPDF,
  cx: number,
  cy: number,
  issueLabel: string
) {
  // Two dark-green ribbon tails hanging below the seal
  doc.setFillColor(18, 61, 53);
  doc.triangle(cx - 10, cy + 8, cx - 2, cy + 8, cx - 10, cy + 28, "F");
  doc.triangle(cx - 2, cy + 8, cx - 2, cy + 24, cx - 10, cy + 28, "F");
  doc.triangle(cx - 10, cy + 28, cx - 6, cy + 22, cx - 2, cy + 24, "F");
  // Clean crisp ribbon polygons using lines()
  doc.setFillColor(14, 50, 43);
  doc.lines(
    [
      [7.5, 0],
      [0, 19],
      [-3.75, -3.6],
      [-3.75, 3.6],
    ],
    cx - 8.2,
    cy + 9,
    [1, 1],
    "F",
    true
  );
  doc.setFillColor(18, 61, 53);
  doc.lines(
    [
      [7.5, 0],
      [0, 19],
      [-3.75, -3.6],
      [-3.75, 3.6],
    ],
    cx + 0.7,
    cy + 9,
    [1, 1],
    "F",
    true
  );

  // Outer scalloped gold burst (20 points)
  const teeth = 20;
  const rOuter = 15.8;
  const rInner = 13.7;
  const startX = cx + rOuter;
  const startY = cy;
  const segs: [number, number][] = [];
  let prevX = startX;
  let prevY = startY;
  for (let i = 1; i <= teeth * 2; i++) {
    const angle = (i * Math.PI) / teeth;
    const r = i % 2 === 1 ? rInner : rOuter;
    const nx = cx + r * Math.cos(angle);
    const ny = cy + r * Math.sin(angle);
    segs.push([nx - prevX, ny - prevY]);
    prevX = nx;
    prevY = ny;
  }
  doc.setFillColor(212, 166, 63);
  doc.setDrawColor(168, 124, 34);
  doc.setLineWidth(0.35);
  doc.lines(segs, startX, startY, [1, 1], "FD", true);

  // Middle & inner gold concentric circles
  doc.setFillColor(240, 205, 108);
  doc.setDrawColor(178, 134, 42);
  doc.setLineWidth(0.45);
  doc.circle(cx, cy, 12.2, "FD");

  doc.setDrawColor(18, 61, 53);
  doc.setLineWidth(0.28);
  doc.circle(cx, cy, 10.4, "S");

  // Subtle top/bottom star dots
  doc.setFillColor(18, 61, 53);
  for (const ang of [-118, -90, -62, 62, 90, 118]) {
    const rad = (ang * Math.PI) / 180;
    doc.circle(cx + 8.1 * Math.cos(rad), cy + 8.1 * Math.sin(rad), 0.55, "F");
  }

  doc.setTextColor(18, 61, 53);
  doc.setFont("times", "bold");
  doc.setFontSize(6.2);
  doc.text("INDUCCION", cx, cy - 1.6, { align: "center" });
  doc.setFontSize(7.4);
  doc.text("5.0", cx, cy + 2.2, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.4);
  doc.setTextColor(122, 84, 16);
  doc.text(issueLabel.toUpperCase().slice(0, 14), cx, cy + 5.2, { align: "center" });
}

/**
 * Generates an A4 Landscape (297mm × 210mm) geometric-corner Course Completion Certificate PDF
 * using INDUCCION 5.0 dark-green & gold colors, logo, rosette seal, and public verification QR code.
 */
export async function exportCourseCertificatesPdf(
  students: any[],
  opts?: CertificateOptions
) {
  if (!students.length) return;

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm
  const centerX = pageW / 2; // 148.5mm

  const brand = getCampBrand();
  const [logoUrl, campDirectorSignUrl, signUrl] = await Promise.all([
    loadCampLogoDataUrl(),
    fetchPublicImageDataUrl("/camp-director-sign.png"),
    fetchPublicImageDataUrl("/academic-coordinator-sign.png"),
  ]);
  const teamMap = opts?.teamMap || new Map<string, string>();
  const courseTitle =
    opts?.courseTitle?.trim() || `${brand.name} Academic & Leadership Course`;
  const campDates = opts?.campDates?.trim() || brand.fullDateRange;
  const sigLeftTitle = opts?.signatoryLeftTitle?.trim() || "RABBANI THAIBI";
  const sigLeftSub = opts?.signatoryLeftSub?.trim() || `Camp Director · ${brand.name}`;
  const sigRightTitle = opts?.signatoryRightTitle?.trim() || "BASITH ADANY";
  const sigRightSub =
    opts?.signatoryRightSub?.trim() || `Academic Coordinator · ${brand.name}`;
  const issueDate = opts?.issueDateText?.trim() || "December 2026";

  for (let i = 0; i < students.length; i++) {
    const st = students[i];
    if (i > 0) doc.addPage();
    opts?.onProgress?.(i + 1, students.length);

    const verifyUrl = getCertificateVerifyUrl(st);
    const qrUrl = await QRCode.toDataURL(verifyUrl, {
      width: 280,
      margin: 1,
      color: { dark: "#123d35", light: "#ffffff" },
    });
    const certCode = getCertificateCode(st);

    // 1. Clean light sage-cream background
    doc.setFillColor(246, 248, 247);
    doc.rect(0, 0, pageW, pageH, "F");

    // 2. Subtle repeating geometric diamond watermark pattern
    doc.setFillColor(233, 239, 236);
    for (let px = 12; px < pageW - 6; px += 14) {
      for (let py = 10; py < pageH - 6; py += 14) {
        doc.lines(
          [
            [1.6, 1.6],
            [-1.6, 1.6],
            [-1.6, -1.6],
          ],
          px,
          py - 1.6,
          [1, 1],
          "F",
          true
        );
      }
    }

    // 3. Geometric Diagonal Corners — Dark Green (#123d35) & Gold (#c99b3b)
    // Top-Left diagonal gold ribbon + dark green wedge
    doc.setFillColor(201, 155, 59);
    doc.triangle(0, 0, 82, 0, 0, 108, "F");
    doc.setFillColor(18, 61, 53);
    doc.triangle(0, 0, 80, 0, 0, 86, "F");
    // Small bright gold triangle accent inside top-left dark green wedge
    doc.setFillColor(236, 198, 92);
    doc.triangle(10, 12, 23, 24, 10, 36, "F");
    // Overlapping medium dark green triangle along left diagonal
    doc.setFillColor(18, 61, 53);
    doc.triangle(13, 68, 46, 68, 13, 100, "F");
    // Floating geometric accent triangles (left edge)
    doc.setFillColor(236, 198, 92);
    doc.triangle(10, 114, 21, 114, 21, 126, "F");
    doc.setFillColor(18, 61, 53);
    doc.triangle(20, 141, 29, 135, 29, 147, "F");

    // Bottom-Right diagonal gold ribbon + dark green wedge
    doc.setFillColor(201, 155, 59);
    doc.triangle(pageW, pageH, pageW - 68, pageH, pageW, pageH - 92, "F");
    doc.setFillColor(18, 61, 53);
    doc.triangle(pageW, pageH, pageW - 55, pageH, pageW, pageH - 70, "F");
    // Overlapping medium dark green triangle at bottom-right
    doc.setFillColor(22, 74, 64);
    doc.triangle(
      pageW - 25,
      pageH - 60,
      pageW - 5,
      pageH - 40,
      pageW - 25,
      pageH - 36,
      "F"
    );
    // Small gold triangle inside bottom-right wedge
    doc.setFillColor(236, 198, 92);
    doc.triangle(
      pageW - 21,
      pageH - 19,
      pageW - 9,
      pageH - 19,
      pageW - 9,
      pageH - 7,
      "F"
    );
    // Floating geometric accent triangles (right edge)
    doc.setFillColor(18, 61, 53);
    doc.triangle(pageW - 22, 108, pageW - 14, 108, pageW - 14, 116, "F");
    doc.setFillColor(236, 198, 92);
    doc.triangle(pageW - 14, 124, pageW - 6, 119, pageW - 6, 129, "F");

    // 4. Thin Gold L-Corner Frame Lines (Top-Right & Bottom-Left)
    doc.setDrawColor(198, 152, 62);
    doc.setLineWidth(0.55);
    // Top-Right L-Line
    doc.line(94, 14, pageW - 14, 14);
    doc.line(pageW - 14, 14, pageW - 14, 92);
    // Bottom-Left L-Line
    doc.line(14, pageH - 42, 14, pageH - 14);
    doc.line(14, pageH - 14, pageW - 86, pageH - 14);

    // 5. Top-Right Gold Rosette Award Seal with Dark Green Ribbons
    drawAwardRosettePdf(doc, 248, 46, issueDate);

    // 6. Top Center Logo & Institution Header
    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(198, 152, 62);
        doc.setLineWidth(0.55);
        doc.roundedRect(centerX - 8.5, 18.5, 17, 17, 3, 3, "FD");
        doc.addImage(logoUrl, "JPEG", centerX - 7.3, 19.7, 14.6, 14.6);
      } catch {
        // Ignore logo error
      }
    }

    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(brand.institution.toUpperCase(), centerX, 41.5, { align: "center" });

    // 7. CERTIFICATE Title + Dark Green Pill Badge ("OF COURSE COMPLETION")
    doc.setTextColor(18, 61, 53);
    doc.setFont("times", "bold");
    doc.setFontSize(34);
    doc.text("CERTIFICATE", centerX, 56, { align: "center" });

    doc.setFillColor(18, 61, 53);
    doc.roundedRect(centerX - 48, 59.5, 96, 8, 4, 4, "F");
    doc.setTextColor(252, 249, 240);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text("OF COURSE COMPLETION", centerX, 65.1, { align: "center" });

    // 8. Recipient Section
    doc.setTextColor(51, 65, 85);
    doc.setFont("times", "normal");
    doc.setFontSize(11.5);
    doc.text("This Certificate is Proudly Presented to:", centerX, 77.5, {
      align: "center",
    });

    const studentName = String(st.full_name || "STUDENT NAME").trim().toUpperCase();
    let nameSize = 29;
    doc.setFont("times", "bolditalic");
    doc.setFontSize(nameSize);
    while (doc.getTextWidth(studentName) > 206 && nameSize > 16) {
      nameSize -= 1;
      doc.setFontSize(nameSize);
    }
    doc.setTextColor(184, 134, 42);
    doc.text(studentName, centerX, 94.5, { align: "center" });

    // Clean Dark Green rule under recipient name
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.55);
    doc.line(66, 98.5, pageW - 66, 98.5);

    // Student Metadata Strip
    const metaParts = [
      st.registration_no ? `Reg ID: ${st.registration_no}` : null,
      st.class_grade ? `Class: ${st.class_grade}` : null,
      st.division ? `Division: ${st.division}` : null,
      st.zone ? `Zone: ${st.zone}` : null,
      st.team_id && teamMap.get(st.team_id)
        ? `Team: ${teamMap.get(st.team_id)}`
        : null,
    ].filter(Boolean);
    if (metaParts.length > 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.2);
      doc.setTextColor(18, 61, 53);
      doc.text(metaParts.join("   ·   "), centerX, 105.5, {
        align: "center",
        maxWidth: 230,
      });
    }

    // 9. Program Headline & Citation Paragraph
    doc.setFont("times", "bold");
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `For Successfully Completing ${courseTitle}`,
      centerX,
      116.5,
      { align: "center", maxWidth: 215 }
    );

    const instLine = st.institution ? ` from ${st.institution}` : "";
    const citation = `Conducted during ${campDates} at Thaiba Garden College of Integrated Studies${instLine}, in recognition of active participation, discipline, leadership, and academic excellence throughout the induction residential programme.`;
    doc.setFont("times", "normal");
    doc.setFontSize(10.5);
    doc.setTextColor(71, 85, 105);
    const wrapped = doc.splitTextToSize(citation, 200);
    doc.text(wrapped, centerX, 124.5, { align: "center", lineHeightFactor: 1.45 });

    // Optional eligibility badge if published
    if (st.result_published && st.eligibility_status === "eligible") {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(16, 185, 129);
      doc.setLineWidth(0.35);
      doc.roundedRect(centerX - 38, 141.5, 76, 6.8, 3.4, 3.4, "FD");
      doc.setTextColor(5, 122, 85);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.text("DISTINCTION · QUALIFIED / ELIGIBLE", centerX, 146, {
        align: "center",
      });
    }

    // 10. Bottom Signatures, Location/Date & Scannable QR Verification Box (kept clear of bottom-right diagonal)
    const sigLineY = 175.5;

    // Signature 1 (Left)
    if (campDirectorSignUrl) {
      try {
        doc.addImage(campDirectorSignUrl, "PNG", 34, sigLineY - 15.2, 30, 16.4);
      } catch {
        // Ignore signature image error
      }
    }
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.45);
    doc.line(26, sigLineY, 72, sigLineY);
    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(sigLeftTitle.toUpperCase(), 49, sigLineY + 5, { align: "center" });
    doc.setTextColor(100, 116, 139);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(sigLeftSub, 49, sigLineY + 9, { align: "center" });

    // Location & Date (Center-Left, matching reference layout)
    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text("THAIBA GARDEN CAMPUS", 99, sigLineY - 2, { align: "center" });
    doc.setTextColor(71, 85, 105);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.text(issueDate, 99, sigLineY + 2.8, { align: "center" });

    // Signature 2 (Center-Right)
    if (signUrl) {
      try {
        doc.addImage(signUrl, "PNG", 134, sigLineY - 17, 26, 19.8);
      } catch {
        // Ignore signature image error
      }
    }
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.45);
    doc.line(124, sigLineY, 170, sigLineY);
    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(sigRightTitle.toUpperCase(), 147, sigLineY + 5, { align: "center" });
    doc.setTextColor(100, 116, 139);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(sigRightSub, 147, sigLineY + 9, { align: "center" });

    // Verification QR Box (Bottom-Right, cleanly inside clear area before corner diagonal)
    const qrBoxX = 180;
    const qrBoxY = 155;
    const qrBoxW = 56;
    const qrBoxH = 31;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.5);
    doc.roundedRect(qrBoxX, qrBoxY, qrBoxW, qrBoxH, 2.5, 2.5, "FD");

    doc.addImage(qrUrl, "PNG", qrBoxX + 2.5, qrBoxY + 3, 25, 25);

    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    doc.text("SCAN TO VERIFY", qrBoxX + 29.5, qrBoxY + 8.5);

    doc.setDrawColor(198, 152, 62);
    doc.setLineWidth(0.35);
    doc.line(qrBoxX + 29.5, qrBoxY + 10.5, qrBoxX + qrBoxW - 3, qrBoxY + 10.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.8);
    doc.setTextColor(71, 85, 105);
    doc.text("Certificate ID:", qrBoxX + 29.5, qrBoxY + 15);
    doc.setFont("courier", "bold");
    doc.setFontSize(6);
    doc.setTextColor(18, 61, 53);
    doc.text(certCode, qrBoxX + 29.5, qrBoxY + 18.8, { maxWidth: 25 });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.4);
    doc.setTextColor(100, 116, 139);
    doc.text("Online Verify Portal", qrBoxX + 29.5, qrBoxY + 25.5);
  }

  const defaultName =
    students.length === 1
      ? `${String(
          students[0].registration_no || students[0].full_name || "student"
        )
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")}-certificate-a4-landscape.pdf`
      : `induccion-certificates-a4-landscape-${students.length}.pdf`;

  doc.save(opts?.filename || defaultName);
}

export function CertificatesModal({
  initialStudents,
  allFilteredStudents,
  selectedStudents,
  teamMap,
  onClose,
}: {
  initialStudents: any[];
  allFilteredStudents: any[];
  selectedStudents: any[];
  teamMap: Map<string, string>;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<"selected" | "filtered" | "arrived" | "eligible">(
    selectedStudents.length > 0 ? "selected" : "filtered"
  );
  const [courseTitle, setCourseTitle] = useState(
    "INDUCCION 5.0 Academic & Leadership Course"
  );
  const [campDates, setCampDates] = useState("21st – 24th December 2026");
  const [sigLeftTitle, setSigLeftTitle] = useState("RABBANI THAIBI");
  const [sigLeftSub, setSigLeftSub] = useState("Camp Director · INDUCCION 5.0");
  const [sigRightTitle, setSigRightTitle] = useState("BASITH ADANY");
  const [sigRightSub, setSigRightSub] = useState(
    "Academic Coordinator · INDUCCION 5.0"
  );
  const [issueDateText, setIssueDateText] = useState("December 2026");
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [previewQr, setPreviewQr] = useState<string>("");

  const targetStudents =
    scope === "selected" && selectedStudents.length > 0
      ? selectedStudents
      : scope === "arrived"
      ? allFilteredStudents.filter((s) => Boolean(s.arrived))
      : scope === "eligible"
      ? allFilteredStudents.filter(
          (s) => s.result_published && s.eligibility_status === "eligible"
        )
      : initialStudents.length && scope === "filtered"
      ? allFilteredStudents
      : initialStudents;

  const sampleStudent = targetStudents[0] || allFilteredStudents[0] || initialStudents[0];

  useEffect(() => {
    if (!sampleStudent) return;
    QRCode.toDataURL(getCertificateVerifyUrl(sampleStudent), {
      width: 180,
      margin: 1,
      color: { dark: "#123d35", light: "#ffffff" },
    }).then(setPreviewQr);
  }, [sampleStudent]);

  const handleDownload = async () => {
    if (!targetStudents.length) return;
    setDownloading(true);
    setProgress({ done: 0, total: targetStudents.length });
    try {
      await exportCourseCertificatesPdf(targetStudents, {
        teamMap,
        courseTitle,
        campDates,
        signatoryLeftTitle: sigLeftTitle,
        signatoryLeftSub: sigLeftSub,
        signatoryRightTitle: sigRightTitle,
        signatoryRightSub: sigRightSub,
        issueDateText,
        onProgress: (done, total) => setProgress({ done, total }),
      });
    } finally {
      setDownloading(false);
      setProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-4xl max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <Award size={19} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Course Completion Certificates (A4 Landscape)
              </h2>
              <p className="text-xs text-slate-500">
                Premium design with INDUCCION 5.0 logo, verification QR code, and single / selected / bulk PDF export
              </p>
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

        <div className="overflow-y-auto p-6 space-y-5">
          {/* Batch Scope Selector */}
          <div className="grid gap-2.5 sm:grid-cols-4">
            <button
              type="button"
              disabled={!selectedStudents.length}
              onClick={() => setScope("selected")}
              className={`rounded-xl border p-3 text-left transition ${
                scope === "selected"
                  ? "border-forest bg-mint-soft text-forest ring-2 ring-forest/20"
                  : "border-[#dce4df] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-45"
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider">Selected Rows</div>
              <div className="mt-1 text-lg font-extrabold">{selectedStudents.length}</div>
            </button>
            <button
              type="button"
              onClick={() => setScope("filtered")}
              className={`rounded-xl border p-3 text-left transition ${
                scope === "filtered"
                  ? "border-forest bg-mint-soft text-forest ring-2 ring-forest/20"
                  : "border-[#dce4df] bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider">All Filtered</div>
              <div className="mt-1 text-lg font-extrabold">{allFilteredStudents.length}</div>
            </button>
            <button
              type="button"
              onClick={() => setScope("arrived")}
              className={`rounded-xl border p-3 text-left transition ${
                scope === "arrived"
                  ? "border-forest bg-mint-soft text-forest ring-2 ring-forest/20"
                  : "border-[#dce4df] bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider">Arrived Students</div>
              <div className="mt-1 text-lg font-extrabold">
                {allFilteredStudents.filter((s) => Boolean(s.arrived)).length}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setScope("eligible")}
              className={`rounded-xl border p-3 text-left transition ${
                scope === "eligible"
                  ? "border-forest bg-mint-soft text-forest ring-2 ring-forest/20"
                  : "border-[#dce4df] bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider">Published Eligible</div>
              <div className="mt-1 text-lg font-extrabold">
                {
                  allFilteredStudents.filter(
                    (s) => s.result_published && s.eligibility_status === "eligible"
                  ).length
                }
              </div>
            </button>
          </div>

          {/* Customization Inputs */}
          <div className="grid gap-3 sm:grid-cols-3 rounded-2xl border border-[#e3eae6] bg-[#f8faf9] p-4">
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Course / Programme Title
              </label>
              <input
                className="input mt-1 text-xs"
                value={courseTitle}
                onChange={(e) => setCourseTitle(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Camp Dates / Issue Period
              </label>
              <input
                className="input mt-1 text-xs"
                value={campDates}
                onChange={(e) => setCampDates(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Left Signatory Title
              </label>
              <input
                className="input mt-1 text-xs"
                value={sigLeftTitle}
                onChange={(e) => setSigLeftTitle(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Right Signatory Title
              </label>
              <input
                className="input mt-1 text-xs"
                value={sigRightTitle}
                onChange={(e) => setSigRightTitle(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Seal Month / Year
              </label>
              <input
                className="input mt-1 text-xs"
                value={issueDateText}
                onChange={(e) => setIssueDateText(e.target.value)}
              />
            </div>
          </div>

          {/* Visual A4 Landscape Preview Card */}
          {sampleStudent ? (
            <div className="relative overflow-hidden rounded-2xl border border-[#dce4df] bg-[#f6f8f7] px-6 py-7 sm:px-10 sm:py-8 shadow-inner">
              {/* Subtle Diamond Pattern Overlay */}
              <div
                className="pointer-events-none absolute inset-0 opacity-45"
                style={{
                  backgroundImage:
                    "radial-gradient(#cbd8d2 1.2px, transparent 1.2px)",
                  backgroundSize: "18px 18px",
                }}
              />

              {/* Geometric Top-Left & Bottom-Right SVG Corners (Dark Green + Gold) */}
              <svg
                viewBox="0 0 180 220"
                className="pointer-events-none absolute left-0 top-0 h-32 sm:h-44 w-auto"
                aria-hidden="true"
              >
                <polygon points="0,0 164,0 0,210" fill="#c99b3b" />
                <polygon points="0,0 160,0 0,168" fill="#123d35" />
                <polygon points="20,24 48,48 20,72" fill="#ecc65c" />
                <polygon points="24,132 90,132 24,196" fill="#123d35" />
              </svg>
              <svg
                viewBox="0 0 160 200"
                className="pointer-events-none absolute bottom-0 right-0 h-28 sm:h-40 w-auto"
                aria-hidden="true"
              >
                <polygon points="160,200 18,200 160,12" fill="#c99b3b" />
                <polygon points="160,200 48,200 160,54" fill="#123d35" />
                <polygon points="104,76 146,118 104,126" fill="#164a40" />
                <polygon points="116,162 142,162 142,188" fill="#ecc65c" />
              </svg>

              {/* Thin Gold L-Corner Lines */}
              <div className="pointer-events-none absolute right-3.5 top-3.5 h-24 w-1/2 border-r border-t border-[#c6983e]/80" />
              <div className="pointer-events-none absolute bottom-3.5 left-3.5 h-16 w-1/2 border-b border-l border-[#c6983e]/80" />

              {/* Top-Right Gold Rosette Award Seal with Dark Green Ribbons */}
              <div className="pointer-events-none absolute right-7 top-6 hidden sm:flex flex-col items-center">
                <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full border-4 border-dashed border-[#c99b3b] bg-gradient-to-br from-[#f3d778] via-[#e2b44b] to-[#b8882c] shadow-md">
                  <div className="flex h-12 w-12 flex-col items-center justify-center rounded-full border border-[#123d35]/70 text-center">
                    <span className="text-[7px] font-extrabold tracking-wider text-[#123d35]">
                      INDUCCION
                    </span>
                    <span className="font-serif text-[10px] font-extrabold leading-tight text-[#123d35]">
                      5.0
                    </span>
                  </div>
                </div>
                <div className="-mt-2 flex gap-1.5">
                  <div className="h-5 w-3 bg-[#123d35] [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]" />
                  <div className="h-5 w-3 bg-[#0e322b] [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]" />
                </div>
              </div>

              <div className="relative z-10 text-center space-y-2.5">
                <div className="mx-auto h-11 w-11 overflow-hidden rounded-xl border border-[#c6983e] bg-white p-1 shadow-sm">
                  <img
                    src="/logo.jpg"
                    alt="INDUCCION 5.0 Logo"
                    className="h-full w-full object-contain"
                  />
                </div>

                <div>
                  <div className="text-[10px] font-bold tracking-[0.2em] text-[#123d35]">
                    THAIBA GARDEN COLLEGE OF INTEGRATED STUDIES
                  </div>
                  <div className="mt-1 font-serif text-2xl sm:text-3xl font-bold tracking-wide text-[#123d35]">
                    CERTIFICATE
                  </div>
                  <span className="mt-1 inline-block rounded-full bg-[#123d35] px-5 py-1 text-[10px] font-bold tracking-[0.18em] text-[#fcfbf7]">
                    OF COURSE COMPLETION
                  </span>
                </div>

                <div className="pt-1 text-xs italic text-slate-600">
                  This Certificate is Proudly Presented to:
                </div>
                <div className="inline-block border-b-2 border-[#123d35] px-6 pb-1 font-serif text-xl sm:text-2xl font-bold italic text-[#b8862a]">
                  {sampleStudent.full_name}
                </div>
                <div className="text-[11px] font-semibold text-[#123d35]">
                  {[
                    sampleStudent.registration_no
                      ? `Reg ID: ${sampleStudent.registration_no}`
                      : null,
                    sampleStudent.class_grade
                      ? `Class: ${sampleStudent.class_grade}`
                      : null,
                    sampleStudent.division,
                    sampleStudent.zone,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>

                <div className="text-xs font-bold text-slate-900">
                  For Successfully Completing {courseTitle}
                </div>
                <p className="mx-auto max-w-xl text-[11px] leading-relaxed text-slate-600">
                  Conducted during {campDates} at Thaiba Garden College of
                  Integrated Studies, in recognition of active participation,
                  discipline, leadership, and academic excellence.
                </p>

                <div className="mt-4 flex flex-wrap items-end justify-between gap-4 pt-4 text-left sm:pr-12">
                  <div className="flex flex-wrap items-end gap-6 text-center text-[11px]">
                    <div className="flex flex-col items-center">
                      <img
                        src="/camp-director-sign.png"
                        alt="Camp Director Signature"
                        className="-mb-1.5 h-9 w-auto object-contain pointer-events-none select-none"
                      />
                      <div className="w-24 border-b border-[#123d35]" />
                      <div className="mt-1 font-bold uppercase text-[#123d35] text-[10px]">
                        {sigLeftTitle}
                      </div>
                      <div className="text-[9px] text-slate-500">{sigLeftSub}</div>
                    </div>
                    <div className="pb-1 text-[10px]">
                      <div className="font-bold text-[#123d35]">
                        THAIBA GARDEN CAMPUS
                      </div>
                      <div className="text-slate-500">{issueDateText}</div>
                    </div>
                    <div className="flex flex-col items-center">
                      <img
                        src="/academic-coordinator-sign.png"
                        alt="Academic Coordinator Signature"
                        className="-mb-2 h-10 w-auto object-contain pointer-events-none select-none"
                      />
                      <div className="w-24 border-b border-[#123d35]" />
                      <div className="mt-1 font-bold uppercase text-[#123d35] text-[10px]">
                        {sigRightTitle}
                      </div>
                      <div className="text-[9px] text-slate-500">{sigRightSub}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 rounded-xl border border-[#123d35] bg-white px-2.5 py-2 shadow-xs">
                    {previewQr ? (
                      <img src={previewQr} alt="Verification QR" className="h-12 w-12" />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center bg-slate-100">
                        <QrCode size={20} className="text-slate-400" />
                      </div>
                    )}
                    <div className="text-[9px]">
                      <div className="font-bold text-[#123d35] flex items-center gap-1">
                        <ShieldCheck size={11} /> SCAN TO VERIFY
                      </div>
                      <div className="mt-0.5 font-mono font-bold text-slate-800">
                        {getCertificateCode(sampleStudent)}
                      </div>
                      <div className="text-slate-400">/verify public QR check</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-xs font-semibold text-amber-800">
              No students match the selected certificate batch criteria.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
          <div className="text-xs text-slate-600">
            {progress ? (
              <span className="font-semibold text-forest">
                Generating certificate {progress.done} of {progress.total}…
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-600" />
                Ready to export <strong>{targetStudents.length}</strong> A4 Landscape PDF{" "}
                {targetStudents.length === 1 ? "page" : "pages"}
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-secondary">
              Close
            </button>
            <button
              type="button"
              disabled={!targetStudents.length || downloading}
              onClick={handleDownload}
              className="btn"
            >
              <Download size={15} />
              {downloading
                ? "Generating PDF…"
                : `Download PDF (${targetStudents.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
