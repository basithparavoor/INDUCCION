"use client";

import { useState } from "react";
import jsPDF from "jspdf";
import { Download, MessageSquareShare, Printer, Receipt, X, CheckCircle2 } from "lucide-react";
import { getStudentQrCodeValue, makeQrDataUrl } from "./StudentIdCard";
import { formatIstTimestamp, getCampBrand, loadCampLogoDataUrl } from "@/lib/pdfBranding";
import { formatIstDateTime12h } from "@/lib/dateTime";

async function loadLogoUrl(): Promise<string | null> {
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

export async function exportFeeReceiptPdf(
  student: any,
  opts?: { receiverName?: string }
) {
  if (!student?.fee_paid) return;
  const brand = getCampBrand();
  const logoUrl = await loadCampLogoDataUrl();
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a5",
  });

  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();

  // Outer institutional double frame
  doc.setDrawColor(203, 219, 211);
  doc.setLineWidth(0.5);
  doc.rect(5, 5, w - 10, h - 10);
  doc.setDrawColor(184, 146, 74);
  doc.setLineWidth(0.25);
  doc.rect(6.5, 6.5, w - 13, h - 13);

  // Header Banner
  doc.setFillColor(18, 61, 53);
  doc.rect(5, 5, w - 10, 30, "F");
  doc.setFillColor(184, 146, 74);
  doc.rect(5, 35, w - 10, 1.5, "F");

  if (logoUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(184, 146, 74);
      doc.setLineWidth(0.4);
      doc.roundedRect(10, 9.5, 20, 20, 2, 2, "FD");
      doc.addImage(logoUrl, "JPEG", 11, 10.5, 18, 18);
    } catch {
      // Ignore if image fails
    }
  }

  const hdrX = logoUrl ? 34 : 10;
  doc.setTextColor(235, 206, 142);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.text(brand.institution.toUpperCase(), hdrX, 12);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.text(brand.name, hdrX, 18.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(214, 232, 224);
  doc.text(`${brand.dateRange} · Camp Code: ${brand.code}`, hdrX, 24);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(246, 211, 138);
  doc.text("OFFICIAL REGISTRATION FEE RECEIPT", hdrX, 30);

  // Receipt Meta Box
  const receiptNo = student.fee_receipt_no || "RCP26-PENDING";
  const paidDate = student.fee_paid_at
    ? formatIstTimestamp(new Date(student.fee_paid_at))
    : formatIstTimestamp();

  doc.setFillColor(246, 249, 247);
  doc.setDrawColor(214, 226, 220);
  doc.roundedRect(10, 41, w - 20, 18, 2, 2, "FD");

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(7);
  doc.text("RECEIPT NUMBER", 14, 47);
  doc.text("PAYMENT DATE & TIME", w - 14, 47, { align: "right" });

  doc.setTextColor(18, 61, 53);
  doc.setFont("courier", "bold");
  doc.setFontSize(11);
  doc.text(receiptNo, 14, 54);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(paidDate, w - 14, 54, { align: "right" });

  // Student Details Table
  const regId = getStudentQrCodeValue(student) || "—";
  const rows: [string, string][] = [
    ["Student Full Name", student.full_name || "—"],
    ["Registration ID", regId],
    ["Division / Zone", [student.division, student.zone].filter(Boolean).join(" · ") || "—"],
    ["Class / Gender", [student.class_grade, student.gender].filter(Boolean).join(" · ") || "—"],
    ["Parent Mobile", student.parent_phone || student.emergency_phone || "—"],
    ["Payment Mode", student.fee_payment_mode || "Cash"],
    ["Camp Arrival", student.arrived ? "Checked In (Arrived)" : "Pending"],
  ];

  let y = 66;
  rows.forEach(([label, val], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 251, 249);
      doc.rect(10, y - 4.5, w - 20, 8.5, "F");
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(label, 14, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(String(val), 60, y);
    y += 8.5;
  });

  // Amount Paid Highlight
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.5);
  doc.roundedRect(10, y + 3, w - 20, 18, 2.5, 2.5, "FD");
  doc.setTextColor(18, 61, 53);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("TOTAL AMOUNT PAID", 15, y + 10);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(5, 150, 105);
  doc.text("Settled towards camp registration fee", 15, y + 15.5);
  doc.setTextColor(18, 61, 53);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(`INR ${Number(student.fee_amount ?? 0).toFixed(2)}`, w - 15, y + 14.5, {
    align: "right",
  });

  // QR Code Verification Stamp
  const qrUrl = await makeQrDataUrl(regId);
  const footerY = y + 26;
  if (qrUrl) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(214, 226, 220);
    doc.roundedRect(11, footerY, 24, 24, 1.5, 1.5, "FD");
    doc.addImage(qrUrl, "PNG", 12, footerY + 1, 22, 22);
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(18, 61, 53);
  doc.text(
    `Received By: ${opts?.receiverName || "Camp Registration Counter"}`,
    39,
    footerY + 7
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    "This computer-generated receipt confirms camp arrival check-in fee settlement.",
    39,
    footerY + 13
  );
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`${brand.institution} · ${brand.portalUrl}`, 39, footerY + 19);

  doc.save(`induccion-receipt-${receiptNo}.pdf`);
}

export function FeeReceiptModal({
  student,
  receiverName,
  onClose,
}: {
  student: any;
  receiverName?: string;
  onClose: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const receiptNo = student.fee_receipt_no || "RCP26-PENDING";
  const amount = Number(student.fee_amount ?? 0);
  const paidAt = student.fee_paid_at
    ? `${formatIstDateTime12h(student.fee_paid_at, true)} IST`
    : formatIstTimestamp();

  const whatsappText = [
    `*INDUCCION 5.0 — Official Fee Receipt*`,
    `Receipt No: ${receiptNo}`,
    `Student: ${student.full_name}`,
    `Reg ID: ${student.registration_no || "—"}`,
    student.division ? `Division: ${student.division}` : "",
    `Amount Paid: Rs. ${amount}`,
    `Mode: ${student.fee_payment_mode || "Cash"}`,
    `Date: ${paidAt}`,
    `Status: Arrived & Fee Paid`,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
      <div className="card my-auto flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden shadow-2xl">
        <div className="no-print flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Receipt size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Fee Receipt</h2>
              <p className="text-xs font-mono text-slate-500">{receiptNo}</p>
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

        <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4 print-id-card">
          <div className="flex items-center justify-between rounded-xl bg-forest px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.jpg"
                alt="INDUCCION 5.0"
                className="h-9 w-9 rounded-lg bg-white object-contain p-0.5"
              />
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider">
                  INDUCCION 5.0
                </div>
                <div className="text-[10px] text-emerald-100">
                  Official Registration Fee Receipt
                </div>
              </div>
            </div>
            <CheckCircle2 size={20} className="text-emerald-300" />
          </div>

          <div className="rounded-xl border border-[#e3eae6] bg-[#f8faf9] p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Receipt No</span>
              <span className="font-mono font-bold text-forest">{receiptNo}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Student Name</span>
              <span className="font-bold text-slate-900 text-right">
                {student.full_name}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Registration ID</span>
              <span className="font-mono font-semibold text-slate-800">
                {student.registration_no || "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Division / Zone</span>
              <span className="text-slate-800 text-right">
                {[student.division, student.zone].filter(Boolean).join(" · ") || "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Payment Mode</span>
              <span className="font-semibold text-slate-800">
                {student.fee_payment_mode || "Cash"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Paid On</span>
              <span className="text-slate-700 text-right">{paidAt}</span>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-900">
              Amount Paid
            </span>
            <span className="text-xl font-extrabold text-emerald-800">
              ₹{amount.toFixed(2)}
            </span>
          </div>
        </div>

        <div className="no-print flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-[#f9fbfa] px-6 py-4">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary text-xs"
          >
            <MessageSquareShare size={14} /> WhatsApp
          </a>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-secondary text-xs"
            >
              <Printer size={14} /> Print
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={async () => {
                setDownloading(true);
                await exportFeeReceiptPdf(student, { receiverName });
                setDownloading(false);
              }}
              className="btn text-xs"
            >
              <Download size={14} />
              {downloading ? "Saving..." : "Receipt PDF"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
