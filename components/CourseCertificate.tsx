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
 * Generates an A4 Landscape (297mm × 210mm) premium Course Completion Certificate PDF
 * with the INDUCCION 5.0 logo, ornamental borders, official seal, and public verification QR code.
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
  const logoUrl = await loadCampLogoDataUrl();
  const teamMap = opts?.teamMap || new Map<string, string>();
  const courseTitle =
    opts?.courseTitle?.trim() || `${brand.name} Academic & Leadership Course`;
  const campDates = opts?.campDates?.trim() || brand.fullDateRange;
  const sigLeftTitle = opts?.signatoryLeftTitle?.trim() || "Camp Director";
  const sigLeftSub = opts?.signatoryLeftSub?.trim() || brand.name;
  const sigRightTitle = opts?.signatoryRightTitle?.trim() || "Academic Coordinator";
  const sigRightSub =
    opts?.signatoryRightSub?.trim() || brand.institution;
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

    // 1. Warm ivory parchment canvas
    doc.setFillColor(252, 250, 244);
    doc.rect(0, 0, pageW, pageH, "F");

    // Subtle top/bottom emerald side accent bands
    doc.setFillColor(18, 61, 53);
    doc.rect(0, 0, pageW, 3.2, "F");
    doc.rect(0, pageH - 3.2, pageW, 3.2, "F");

    // 2. Multi-layer ornamental emerald + gold frames
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(1.5);
    doc.rect(8, 8, pageW - 16, pageH - 16);

    doc.setDrawColor(184, 146, 74);
    doc.setLineWidth(0.65);
    doc.rect(11.5, 11.5, pageW - 23, pageH - 23);

    doc.setDrawColor(214, 192, 144);
    doc.setLineWidth(0.25);
    doc.rect(13.2, 13.2, pageW - 26.4, pageH - 26.4);

    // Corner ornamental brackets & gold blocks
    const corners: [number, number, number, number][] = [
      [8, 8, 1, 1],
      [pageW - 8, 8, -1, 1],
      [8, pageH - 8, 1, -1],
      [pageW - 8, pageH - 8, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      doc.setFillColor(18, 61, 53);
      doc.rect(dx > 0 ? cx : cx - 10, dy > 0 ? cy : cy - 10, 10, 10, "F");
      doc.setFillColor(184, 146, 74);
      doc.rect(
        dx > 0 ? cx + 2.2 : cx - 7.8,
        dy > 0 ? cy + 2.2 : cy - 7.8,
        5.6,
        5.6,
        "F"
      );
    }

    // 3. Soft Watermark Crest behind main body
    doc.setDrawColor(238, 236, 226);
    doc.setLineWidth(0.7);
    doc.circle(centerX, 116, 42, "S");
    doc.setLineWidth(0.3);
    doc.circle(centerX, 116, 37, "S");
    doc.setTextColor(238, 235, 224);
    doc.setFont("times", "bold");
    doc.setFontSize(30);
    doc.text("INDUCCION 5.0", centerX, 119, { align: "center" });

    // 4. Top Crest with Logo
    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(184, 146, 74);
        doc.setLineWidth(0.6);
        doc.roundedRect(centerX - 11.5, 16.5, 23, 23, 3.5, 3.5, "FD");
        doc.addImage(logoUrl, "JPEG", centerX - 9.8, 18.2, 19.6, 19.6);
      } catch {
        // Ignore logo error
      }
    }

    // Flanking gold divider lines next to crest
    doc.setDrawColor(184, 146, 74);
    doc.setLineWidth(0.5);
    doc.line(34, 28, centerX - 18, 28);
    doc.line(centerX + 18, 28, pageW - 34, 28);
    doc.setLineWidth(0.2);
    doc.line(44, 30, centerX - 18, 30);
    doc.line(centerX + 18, 30, pageW - 44, 30);

    // Institution & Program Titles
    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(
      brand.institution.toUpperCase(),
      centerX,
      46.5,
      { align: "center" }
    );
    doc.setTextColor(154, 119, 54);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.text(
      `${brand.name}  ·  ${brand.tagline.toUpperCase()}  ·  ${campDates.toUpperCase()}`,
      centerX,
      52,
      { align: "center" }
    );

    // 5. CERTIFICATE Title
    doc.setTextColor(18, 61, 53);
    doc.setFont("times", "bold");
    doc.setFontSize(31);
    doc.text("CERTIFICATE", centerX, 68, { align: "center" });

    doc.setFillColor(18, 61, 53);
    doc.roundedRect(centerX - 46, 71.5, 92, 7.5, 3.7, 3.7, "F");
    doc.setTextColor(255, 245, 222);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text("OF COURSE COMPLETION", centerX, 76.7, { align: "center" });

    // 6. Recipient Section
    doc.setTextColor(71, 85, 105);
    doc.setFont("times", "italic");
    doc.setFontSize(12);
    doc.text("This is proudly presented to", centerX, 89.5, { align: "center" });

    const studentName = String(st.full_name || "STUDENT NAME").trim().toUpperCase();
    let nameSize = 27;
    doc.setFont("times", "bolditalic");
    doc.setFontSize(nameSize);
    while (doc.getTextWidth(studentName) > 224 && nameSize > 16) {
      nameSize -= 1;
      doc.setFontSize(nameSize);
    }
    doc.setTextColor(12, 43, 36);
    doc.text(studentName, centerX, 104, { align: "center" });

    // Gold rule under name
    doc.setDrawColor(184, 146, 74);
    doc.setLineWidth(0.7);
    doc.line(62, 107.5, pageW - 62, 107.5);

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
      doc.setFontSize(8.5);
      doc.setTextColor(18, 61, 53);
      doc.text(metaParts.join("   ·   "), centerX, 114, {
        align: "center",
        maxWidth: 245,
      });
    }

    // 7. Citation Paragraph
    const instLine = st.institution
      ? ` from ${st.institution}`
      : "";
    const citation = `has successfully completed the ${courseTitle} conducted during ${campDates} at Thaiba Garden College of Integrated Studies${instLine}, demonstrating active participation, leadership, and academic commitment.`;
    doc.setFont("times", "normal");
    doc.setFontSize(12);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(citation, 218);
    doc.text(wrapped, centerX, 124.5, { align: "center", lineHeightFactor: 1.45 });

    // Optional eligibility badge if published
    if (st.result_published && st.eligibility_status === "eligible") {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(16, 185, 129);
      doc.setLineWidth(0.35);
      doc.roundedRect(centerX - 38, 142.5, 76, 6.8, 3.4, 3.4, "FD");
      doc.setTextColor(5, 122, 85);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.6);
      doc.text("DISTINCTION · QUALIFIED / ELIGIBLE", centerX, 147, {
        align: "center",
      });
    }

    // 8. Bottom Signatures, Official Seal & Scannable QR Verification Box
    const sigLineY = 175.5;

    // Signature 1 (Left)
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.45);
    doc.line(26, sigLineY, 82, sigLineY);
    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(sigLeftTitle, 54, sigLineY + 5, { align: "center" });
    doc.setTextColor(100, 116, 139);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(sigLeftSub, 54, sigLineY + 9.2, { align: "center" });

    // Signature 2 (Middle-Left)
    doc.setDrawColor(18, 61, 53);
    doc.line(96, sigLineY, 152, sigLineY);
    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(sigRightTitle, 124, sigLineY + 5, { align: "center" });
    doc.setTextColor(100, 116, 139);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(sigRightSub, 124, sigLineY + 9.2, { align: "center" });

    // Official Circular Seal (Center-Right)
    const sealX = 180;
    const sealY = 169;
    doc.setFillColor(250, 244, 230);
    doc.setDrawColor(184, 146, 74);
    doc.setLineWidth(0.9);
    doc.circle(sealX, sealY, 14.5, "FD");
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.35);
    doc.circle(sealX, sealY, 12.2, "S");
    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.4);
    doc.text("INDUCCION 5.0", sealX, sealY - 4.2, { align: "center" });
    doc.setTextColor(154, 119, 54);
    doc.setFontSize(7.8);
    doc.text("VERIFIED", sealX, sealY + 1.2, { align: "center" });
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(5.8);
    doc.text(issueDate.toUpperCase(), sealX, sealY + 5.6, { align: "center" });

    // Verification QR Box (Bottom-Right)
    const qrBoxX = 207;
    const qrBoxY = 152.5;
    const qrBoxW = 70;
    const qrBoxH = 35;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.5);
    doc.roundedRect(qrBoxX, qrBoxY, qrBoxW, qrBoxH, 2.5, 2.5, "FD");

    doc.addImage(qrUrl, "PNG", qrBoxX + 3, qrBoxY + 3, 29, 29);

    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text("SCAN TO VERIFY", qrBoxX + 34.5, qrBoxY + 9.5);

    doc.setDrawColor(184, 146, 74);
    doc.setLineWidth(0.35);
    doc.line(qrBoxX + 34.5, qrBoxY + 11.5, qrBoxX + qrBoxW - 4, qrBoxY + 11.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text("Certificate ID:", qrBoxX + 34.5, qrBoxY + 16.5);
    doc.setFont("courier", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(12, 43, 36);
    doc.text(certCode, qrBoxX + 34.5, qrBoxY + 20.5, { maxWidth: 33 });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text("Online Authenticity Check", qrBoxX + 34.5, qrBoxY + 26.5);
    doc.text("induccion /verify portal", qrBoxX + 34.5, qrBoxY + 30.2);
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
  const [sigLeftTitle, setSigLeftTitle] = useState("Camp Director");
  const [sigLeftSub, setSigLeftSub] = useState("INDUCCION 5.0");
  const [sigRightTitle, setSigRightTitle] = useState("Academic Coordinator");
  const [sigRightSub, setSigRightSub] = useState("Thaiba Garden College");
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
            <div className="rounded-2xl border-4 border-[#123d35] bg-[#fcfaf4] p-5 shadow-inner">
              <div className="rounded-xl border-2 border-[#b8924a]/70 p-5 text-center space-y-3">
                <div className="flex items-center justify-center gap-3">
                  <div className="h-px flex-1 bg-[#b8924a]/50" />
                  <div className="h-12 w-12 overflow-hidden rounded-xl border border-[#b8924a] bg-white p-1 shadow-sm">
                    <img
                      src="/logo.jpg"
                      alt="INDUCCION 5.0 Logo"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="h-px flex-1 bg-[#b8924a]/50" />
                </div>

                <div>
                  <div className="text-[11px] font-bold tracking-[0.2em] text-forest">
                    THAIBA GARDEN COLLEGE OF INTEGRATED STUDIES
                  </div>
                  <div className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-[#123d35]">
                    CERTIFICATE
                  </div>
                  <span className="inline-block rounded-full bg-[#123d35] px-4 py-0.5 text-[10px] font-bold tracking-[0.18em] text-[#fff5de]">
                    OF COURSE COMPLETION
                  </span>
                </div>

                <div className="text-xs italic text-slate-500">
                  Preview for first recipient in batch ({targetStudents.length} total):
                </div>
                <div className="font-serif text-xl sm:text-2xl font-bold italic text-[#0c2b24] border-b border-[#b8924a] inline-block px-6 pb-1">
                  {sampleStudent.full_name}
                </div>
                <div className="text-[11px] font-semibold text-forest">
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

                <p className="mx-auto max-w-2xl text-xs leading-relaxed text-slate-600">
                  has successfully completed the <strong>{courseTitle}</strong>{" "}
                  conducted during {campDates} at Thaiba Garden College of
                  Integrated Studies.
                </p>

                <div className="mt-4 flex flex-wrap items-end justify-between gap-4 pt-3 text-left">
                  <div className="flex gap-8 text-center text-[11px]">
                    <div>
                      <div className="w-28 border-b border-[#123d35]" />
                      <div className="mt-1 font-bold text-[#123d35]">{sigLeftTitle}</div>
                      <div className="text-[10px] text-slate-500">{sigLeftSub}</div>
                    </div>
                    <div>
                      <div className="w-28 border-b border-[#123d35]" />
                      <div className="mt-1 font-bold text-[#123d35]">{sigRightTitle}</div>
                      <div className="text-[10px] text-slate-500">{sigRightSub}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 rounded-xl border border-[#123d35] bg-white px-3 py-2">
                    {previewQr ? (
                      <img src={previewQr} alt="Verification QR" className="h-14 w-14" />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center bg-slate-100">
                        <QrCode size={22} className="text-slate-400" />
                      </div>
                    )}
                    <div className="text-[10px]">
                      <div className="font-bold text-forest flex items-center gap-1">
                        <ShieldCheck size={12} /> SCAN TO VERIFY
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
