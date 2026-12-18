"use client";

import { useEffect, useState } from "react";
import jsPDF from "jspdf";
import { Download, Printer, Ticket, X } from "lucide-react";
import { getStudentQrCodeValue, makeQrDataUrl } from "./StudentIdCard";
import { getCampBrand, loadCampLogoDataUrl } from "@/lib/pdfBranding";
import { formatDateDmy, formatTimeRange12h } from "@/lib/dateTime";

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

export async function exportHallTicketsPdf(
  students: any[],
  hallMap: Map<string, any>,
  deskMap: Map<string, any>,
  teamMap: Map<string, string>,
  opts?: { writtenTitle?: string; vivaTitle?: string }
) {
  if (!students.length) return;
  const brand = getCampBrand();
  const logoUrl = await loadCampLogoDataUrl();
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const cardW = 186;
  const cardH = 85;
  const marginX = 12;
  const startY = 12;
  const gapY = 8;

  for (let i = 0; i < students.length; i++) {
    const st = students[i];
    const idxOnPage = i % 3;
    if (i > 0 && idxOnPage === 0) {
      doc.addPage();
    }

    const x = marginX;
    const y = startY + idxOnPage * (cardH + gapY);
    const hall = st.exam_hall_id ? hallMap.get(st.exam_hall_id) : null;
    const desk = st.viva_desk_id ? deskMap.get(st.viva_desk_id) : null;
    const regNo = getStudentQrCodeValue(st) || "PENDING";

    // Card double frame
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(0.5);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, "FD");
    doc.setDrawColor(184, 146, 74);
    doc.setLineWidth(0.2);
    doc.roundedRect(x + 1, y + 1, cardW - 2, cardH - 2, 2.5, 2.5, "S");

    // Top Header Banner
    doc.setFillColor(18, 61, 53);
    doc.roundedRect(x, y, cardW, 18, 3, 3, "F");
    doc.rect(x, y + 10, cardW, 8, "F");
    doc.setFillColor(184, 146, 74);
    doc.rect(x, y + 18, cardW, 1.1, "F");

    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(184, 146, 74);
        doc.setLineWidth(0.35);
        doc.roundedRect(x + 4, y + 2.8, 12.4, 12.4, 1.5, 1.5, "FD");
        doc.addImage(logoUrl, "JPEG", x + 4.5, y + 3.3, 11.4, 11.4);
      } catch {
        // Ignore
      }
    }

    const headX = logoUrl ? x + 20 : x + 5;
    doc.setTextColor(235, 206, 142);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.2);
    doc.text(`${brand.institution.toUpperCase()} · ${brand.dateRange.toUpperCase()}`, headX, y + 5.6);

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.2);
    doc.text(`${brand.name} — EXAM & VIVA HALL TICKET`, headX, y + 10.6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(214, 232, 224);
    doc.text(
      `${opts?.writtenTitle || brand.writtenTitle} & ${opts?.vivaTitle || brand.vivaTitle} · ${brand.code}`,
      headX,
      y + 15.2
    );

    // Candidate info left side
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(String(st.full_name || "STUDENT").toUpperCase(), x + 5, y + 26.2);

    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(x + 5, y + 28.5, 36, 6, 1.2, 1.2, "FD");
    doc.setFont("courier", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(18, 61, 53);
    doc.text(String(regNo || "PENDING").toUpperCase(), x + 7, y + 32.7);

    if (st.hall_seat_no) {
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(252, 211, 77);
      doc.roundedRect(x + 44, y + 28.5, 38, 6, 1.2, 1.2, "FD");
      doc.setTextColor(146, 64, 14);
      doc.text(`SEAT: ${String(st.hall_seat_no).toUpperCase()}`, x + 46, y + 32.7);
    }

    // Structured Allocation Box
    doc.setFillColor(248, 250, 249);
    doc.setDrawColor(220, 228, 223);
    doc.setLineWidth(0.3);
    doc.roundedRect(x + 5, y + 36.5, 134, 34, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(51, 65, 85);
    const teamLabel = st.team_id ? teamMap.get(st.team_id) || "ASSIGNED" : "UNASSIGNED";
    const infoLeft = [
      `DIVISION / ZONE: ${[st.division, st.zone].filter(Boolean).join(" · ").toUpperCase() || "—"}`,
      `CLASS / GENDER: ${[st.class_grade, st.gender].filter(Boolean).join(" · ").toUpperCase() || "—"}   |   TEAM: ${String(teamLabel).toUpperCase()}`,
      `EXAM HALL: ${hall ? `${String(hall.hall_code).toUpperCase()} — ${String(hall.hall_name).toUpperCase()}` : "NOT ASSIGNED"}`,
      `SCHEDULE: ${
        hall?.exam_date
          ? `${formatDateDmy(hall.exam_date).toUpperCase()}${hall.start_time ? ` (${formatTimeRange12h(hall.start_time, hall.end_time)})` : ""}`
          : "AS PER CAMP SCHEDULE"
      }   |   INVIGILATOR: ${String(hall?.invigilator_name || "—").toUpperCase()}`,
      `VIVA DESK: ${desk ? `${String(desk.desk_code).toUpperCase()} — ${String(desk.desk_name).toUpperCase()}` : "NOT ASSIGNED"}${
        desk && (desk.judge_1_name || desk.judge_2_name)
          ? ` (JUDGES: ${[desk.judge_1_name, desk.judge_2_name].filter(Boolean).join(" & ").toUpperCase()})`
          : ""
      }`,
    ];

    let rowY = y + 42;
    infoLeft.forEach((line) => {
      const clipped = doc.splitTextToSize(line, 128)[0];
      doc.text(clipped, x + 8, rowY);
      rowY += 6.2;
    });

    // Signatures footer
    doc.setDrawColor(148, 163, 184);
    doc.line(x + 5, y + 77.5, x + 55, y + 77.5);
    doc.line(x + 75, y + 77.5, x + 125, y + 77.5);
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text("Invigilator Signature", x + 5, y + 81.2);
    doc.text("Controller of Examinations", x + 75, y + 81.2);

    // Unique QR Code right side
    const qrUrl = await makeQrDataUrl(regNo);
    if (qrUrl) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(214, 226, 220);
      doc.roundedRect(x + 144, y + 23, 36, 36, 2, 2, "FD");
      doc.addImage(qrUrl, "PNG", x + 146, y + 25, 32, 32);
      doc.setFont("courier", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(18, 61, 53);
      doc.text("SCAN FOR HALL", x + 162, y + 64, { align: "center" });
    }
  }

  doc.save(`induccion-hall-tickets-${new Date().toISOString().slice(0, 10)}.pdf`);
}

function HallTicketCard({
  student,
  hall,
  desk,
  teamLabel,
}: {
  student: any;
  hall: any;
  desk: any;
  teamLabel: string;
}) {
  const [qrUrl, setQrUrl] = useState("");
  const regNo = getStudentQrCodeValue(student);

  useEffect(() => {
    let alive = true;
    makeQrDataUrl(regNo).then((u) => {
      if (alive) setQrUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [regNo]);

  return (
    <div className="print-id-card rounded-2xl border border-[#d6e2dc] bg-white overflow-hidden shadow-sm">
      <div className="flex items-center justify-between gap-3 bg-forest px-5 py-3 text-white border-b-2 border-gold">
        <div className="flex items-center gap-3">
          <img
            src="/logo.jpg"
            alt="INDUCCION 5.0"
            className="h-9 w-9 rounded-lg bg-white object-contain p-0.5"
          />
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wider">
              INDUCCION 5.0 — EXAM HALL TICKET
            </div>
            <div className="text-[10px] text-emerald-100">
              Final Written Examination &amp; Viva Voce
            </div>
          </div>
        </div>
        {student.hall_seat_no && (
          <span className="rounded-lg bg-amber-300/20 border border-amber-200/40 px-2.5 py-1 font-mono text-xs font-bold text-amber-100">
            SEAT: {student.hall_seat_no}
          </span>
        )}
      </div>

      <div className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 flex-1 min-w-[220px] uppercase">
          <div className="text-base font-bold text-slate-900">{student.full_name}</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-mint-soft border border-emerald-200 px-2.5 py-0.5 font-mono text-xs font-bold text-forest">
              {regNo || "PENDING"}
            </span>
            <span className="text-xs text-slate-500">Team: {teamLabel}</span>
          </div>

          <div className="pt-1.5 grid gap-1 text-xs text-slate-600">
            <div>
              <strong className="text-slate-800">Exam Hall:</strong>{" "}
              {hall ? `${hall.hall_code} — ${hall.hall_name}` : "Not Assigned"}
              {hall?.exam_date && (
                <span className="ml-2 font-mono text-slate-500">
                  ({formatDateDmy(hall.exam_date)}{" "}
                  {hall.start_time ? formatTimeRange12h(hall.start_time, hall.end_time) : ""})
                </span>
              )}
            </div>
            <div>
              <strong className="text-slate-800">Invigilator:</strong>{" "}
              {hall?.invigilator_name || "—"}
            </div>
            <div>
              <strong className="text-slate-800">Viva Desk:</strong>{" "}
              {desk ? `${desk.desk_code} — ${desk.desk_name}` : "Not Assigned"}
              {desk && (desk.judge_1_name || desk.judge_2_name) && (
                <span className="ml-1 text-slate-500">
                  (Judges: {[desk.judge_1_name, desk.judge_2_name].filter(Boolean).join(" & ")})
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0 flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-white p-2">
          {qrUrl ? (
            <img src={qrUrl} alt={`QR ${regNo}`} className="h-24 w-24" />
          ) : (
            <div className="h-24 w-24 bg-slate-100 rounded" />
          )}
          <span className="font-mono text-[9px] font-bold uppercase text-slate-400">
            Hall Entry QR
          </span>
        </div>
      </div>
    </div>
  );
}

export function HallTicketsModal({
  students,
  hallMap,
  deskMap,
  teamMap,
  writtenTitle,
  vivaTitle,
  onClose,
}: {
  students: any[];
  hallMap: Map<string, any>;
  deskMap: Map<string, any>;
  teamMap: Map<string, string>;
  writtenTitle?: string;
  vivaTitle?: string;
  onClose: () => void;
}) {
  const [downloading, setDownloading] = useState(false);

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <Ticket size={18} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Exam Hall Tickets ({students.length})
              </h2>
              <p className="text-xs text-slate-500">
                Download A4 PDF (3 hall tickets per page) or print directly
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloading || !students.length}
              onClick={async () => {
                setDownloading(true);
                await exportHallTicketsPdf(students, hallMap, deskMap, teamMap, {
                  writtenTitle,
                  vivaTitle,
                });
                setDownloading(false);
              }}
              className="btn text-xs"
            >
              <Download size={14} />
              {downloading ? "Generating PDF..." : "Download PDF (3/Page)"}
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

        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#f6f9f7] print-id-cards-sheet">
          {students.map((st) => (
            <HallTicketCard
              key={st.id}
              student={st}
              hall={st.exam_hall_id ? hallMap.get(st.exam_hall_id) : null}
              desk={st.viva_desk_id ? deskMap.get(st.viva_desk_id) : null}
              teamLabel={st.team_id ? teamMap.get(st.team_id) || "Assigned" : "Unassigned"}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
