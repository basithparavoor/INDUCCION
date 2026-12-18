"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatIstTimestamp, getCampBrand, loadCampLogoDataUrl } from "@/lib/pdfBranding";
import { formatDateDmy, formatTimeRange12h } from "@/lib/dateTime";
import {
  formatHallSeatLabel,
  getStudentBenchSeat,
  resolveHallLayout,
  type HallLayoutConfig,
} from "@/lib/examHallLayout";

async function loadLogoDataUrl(): Promise<string | null> {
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

export async function exportHallDoorChartsPdf(
  halls: any[],
  students: any[],
  teamMap: Map<string, string>,
  writtenTitle?: string
) {
  if (!halls.length) return;
  const brand = getCampBrand();
  const effectiveWrittenTitle = writtenTitle || brand.writtenTitle;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const logoUrl = await loadCampLogoDataUrl();

  for (let hIdx = 0; hIdx < halls.length; hIdx++) {
    const hall = halls[hIdx];
    if (hIdx > 0) doc.addPage();

    const hallStudents = students
      .filter((s) => s.exam_hall_id === hall.id)
      .sort((a, b) => {
        const pa = getStudentBenchSeat(a);
        const pb = getStudentBenchSeat(b);
        if (pa && pb) {
          if (pa.bench !== pb.bench) return pa.bench - pb.bench;
          if (pa.seat !== pb.seat) return pa.seat - pb.seat;
        } else if (pa) return -1;
        else if (pb) return 1;
        return (a.hall_seat_no || a.registration_no || a.full_name || "").localeCompare(
          b.hall_seat_no || b.registration_no || b.full_name || "",
          undefined,
          { numeric: true }
        );
      });

    // Outer page border
    doc.setDrawColor(210, 222, 216);
    doc.setLineWidth(0.75);
    doc.rect(14, 14, pageWidth - 28, pageHeight - 28);

    // Header banner
    doc.setFillColor(18, 61, 53);
    doc.rect(14, 14, pageWidth - 28, 72, "F");
    doc.setFillColor(184, 146, 74);
    doc.rect(14, 86, pageWidth - 28, 2.5, "F");

    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(184, 146, 74);
        doc.setLineWidth(0.8);
        doc.roundedRect(28, 27, 46, 46, 6, 6, "FD");
        doc.addImage(logoUrl, "JPEG", 31, 30, 40, 40);
      } catch {
        // Ignore logo draw error
      }
    }

    const titleX = logoUrl ? 86 : 28;
    doc.setTextColor(235, 206, 142);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text(`${brand.institution.toUpperCase()} · ${brand.dateRange.toUpperCase()}`, titleX, 37);

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(`${brand.name} — EXAM HALL DOOR CHART`, titleX, 55);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(214, 232, 224);
    doc.text(`${effectiveWrittenTitle} · Seating Plan & Door Notice (${brand.code})`, titleX, 70);

    // Hall info summary card
    doc.setFillColor(246, 249, 247);
    doc.setDrawColor(203, 219, 211);
    doc.setLineWidth(0.8);
    doc.roundedRect(28, 98, pageWidth - 56, 72, 8, 8, "FD");

    doc.setFillColor(18, 61, 53);
    doc.roundedRect(40, 108, 105, 24, 5, 5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(String(hall.hall_code || "HALL").toUpperCase(), 92.5, 124, {
      align: "center",
    });

    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    doc.text(String(hall.hall_name || "Examination Hall"), 158, 126);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    const scheduleStr = [
      hall.exam_date ? formatDateDmy(hall.exam_date) : "Date TBD",
      hall.start_time ? formatTimeRange12h(hall.start_time, hall.end_time) : null,
    ]
      .filter(Boolean)
      .join("  ·  ");

    doc.text(`Schedule: ${scheduleStr}`, 40, 152);
    doc.text(
      `Invigilator: ${hall.invigilator_name || "Unassigned"}`,
      235,
      152
    );
    doc.setFont("helvetica", "bold");
    doc.setTextColor(18, 61, 53);
    doc.text(
      `Seated: ${hallStudents.length}${hall.capacity ? ` / ${hall.capacity}` : ""}`,
      pageWidth - 40,
      152,
      { align: "right" }
    );

    const seatList = hallStudents.map((s) => s.hall_seat_no).filter(Boolean);
    const seatRange =
      seatList.length > 0 ? `${seatList[0]}  to  ${seatList[seatList.length - 1]}` : "—";
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Seat Range: ${seatRange}`, pageWidth - 40, 124, { align: "right" });

    if (!hallStudents.length) {
      doc.setFontSize(11);
      doc.setTextColor(100, 116, 139);
      doc.text("No students currently assigned to this exam hall.", pageWidth / 2, 230, {
        align: "center",
      });
    } else {
      autoTable(doc, {
        startY: 184,
        head: [["#", "Seat No", "Reg ID", "Student Name", "Class", "Team", "Division", "Sign / Check"]],
        body: hallStudents.map((s, idx) => [
          String(idx + 1),
          s.hall_seat_no || "—",
          s.registration_no || "—",
          s.full_name || "—",
          s.class_grade || "—",
          s.team_id ? teamMap.get(s.team_id) || "—" : "—",
          s.division || "—",
          "",
        ]),
        styles: {
          fontSize: 8.5,
          cellPadding: 5.5,
          textColor: [30, 41, 59],
          lineColor: [220, 228, 223],
          lineWidth: 0.5,
        },
        headStyles: {
          fillColor: [18, 61, 53],
          textColor: [255, 255, 255],
          fontStyle: "bold",
          fontSize: 8.5,
        },
        columnStyles: {
          0: { cellWidth: 24, halign: "center" },
          1: { cellWidth: 52, fontStyle: "bold" },
          2: { cellWidth: 74 },
          4: { cellWidth: 42, halign: "center" },
          7: { cellWidth: 64 },
        },
        alternateRowStyles: {
          fillColor: [247, 250, 248],
        },
        margin: { left: 28, right: 28, bottom: 38 },
        didDrawPage: () => {
          doc.setDrawColor(214, 226, 220);
          doc.setLineWidth(0.5);
          doc.line(28, pageHeight - 30, pageWidth - 28, pageHeight - 30);
          doc.setFontSize(7.5);
          doc.setTextColor(100, 116, 139);
          doc.text(
            `${brand.name} (${brand.code}) · ${brand.institution} · ${hall.hall_code} — ${hall.hall_name}`,
            28,
            pageHeight - 18
          );
          doc.text(formatIstTimestamp(), pageWidth - 28, pageHeight - 18, {
            align: "right",
          });
        },
      });
    }
  }

  const fileTag =
    halls.length === 1
      ? `${String(halls[0].hall_code || "hall").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-door-chart.pdf`
      : "all-exam-hall-door-charts.pdf";
  doc.save(fileTag);
}

export async function exportVivaDeskLabelsPdf(
  desks: any[],
  students: any[],
  profileMap: Map<string, any>,
  teamMap: Map<string, string>,
  vivaTitle?: string,
  includeRosters = true
) {
  if (!desks.length) return;
  const brand = getCampBrand();
  const effectiveVivaTitle = vivaTitle || brand.vivaTitle;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const logoUrl = await loadCampLogoDataUrl();

  // Part 1: Printable Large Desk Labels / Table Signboards (2 cards per A4 page)
  const cardMarginX = 28;
  const cardW = pageWidth - cardMarginX * 2;
  const cardH = 358;
  const topOffsets = [34, 434];

  for (let i = 0; i < desks.length; i++) {
    const desk = desks[i];
    const slot = i % 2;
    if (i > 0 && slot === 0) doc.addPage();

    const y = topOffsets[slot];
    const deskUser = desk.desk_user_id ? profileMap.get(desk.desk_user_id) : null;
    const assigned = students
      .filter((s) => s.viva_desk_id === desk.id)
      .sort((a, b) =>
        (a.registration_no || a.full_name || "").localeCompare(
          b.registration_no || b.full_name || "",
          undefined,
          { numeric: true }
        )
      );

    // Cut guide between top and bottom card
    if (slot === 0 && i + 1 < desks.length) {
      doc.setDrawColor(190, 200, 195);
      doc.setLineDashPattern([5, 4], 0);
      doc.line(20, 412, pageWidth - 20, 412);
      doc.setLineDashPattern([], 0);
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text("CUT ALONG DASHED LINE", pageWidth / 2, 415, { align: "center" });
    }

    // Card outer frame
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(18, 61, 53);
    doc.setLineWidth(1.5);
    doc.roundedRect(cardMarginX, y, cardW, cardH, 12, 12, "FD");

    // Top Header
    doc.setFillColor(18, 61, 53);
    doc.roundedRect(cardMarginX, y, cardW, 74, 12, 12, "F");
    doc.rect(cardMarginX, y + 48, cardW, 26, "F");
    doc.setFillColor(184, 146, 74);
    doc.rect(cardMarginX, y + 74, cardW, 4, "F");

    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(cardMarginX + 16, y + 15, 44, 44, 6, 6, "F");
        doc.addImage(logoUrl, "JPEG", cardMarginX + 19, y + 18, 38, 38);
      } catch {
        // Ignore
      }
    }

    const headX = logoUrl ? cardMarginX + 74 : cardMarginX + 18;
    doc.setTextColor(235, 206, 142);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text(`${brand.institution.toUpperCase()} · ${brand.dateRange.toUpperCase()}`, headX, y + 23);

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(`${brand.name} — ${effectiveVivaTitle.toUpperCase()}`, headX, y + 40);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(220, 236, 229);
    doc.text(
      `Viva Desk Signboard & Judging Panel Label${desk.room_location ? ` · ${desk.room_location}` : ""}`,
      headX,
      y + 57
    );

    // Big Desk Code & Title
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(1);
    doc.roundedRect(cardMarginX + 20, y + 96, 165, 68, 8, 8, "FD");
    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("DESK CODE", cardMarginX + 102.5, y + 115, { align: "center" });
    doc.setFontSize(26);
    doc.text(String(desk.desk_code || "DESK").toUpperCase(), cardMarginX + 102.5, y + 148, {
      align: "center",
    });

    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.text(String(desk.desk_name || "Viva Panel"), cardMarginX + 202, y + 124);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Location: ${desk.room_location || "Main Viva Venue"}   ·   Assigned Students: ${assigned.length}`,
      cardMarginX + 202,
      y + 146
    );
    if (deskUser) {
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Desk Account: ${deskUser.full_name}${deskUser.email ? ` (${deskUser.email})` : ""}`,
        cardMarginX + 202,
        y + 163
      );
    }

    // Two Judge Boxes
    const boxW = (cardW - 56) / 2;
    const judgeY = y + 184;
    [
      { label: "JUDGE 1", name: desk.judge_1_name || "Unassigned" },
      { label: "JUDGE 2", name: desk.judge_2_name || "Unassigned" },
    ].forEach((j, idx) => {
      const jx = cardMarginX + 20 + idx * (boxW + 16);
      doc.setFillColor(248, 250, 249);
      doc.setDrawColor(214, 226, 220);
      doc.setLineWidth(0.8);
      doc.roundedRect(jx, judgeY, boxW, 64, 8, 8, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(184, 146, 74);
      doc.text(j.label, jx + 14, judgeY + 21);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(13.5);
      doc.setTextColor(15, 23, 42);
      doc.text(String(j.name), jx + 14, judgeY + 45);
    });

    // Bottom Candidate Summary Strip
    doc.setFillColor(246, 249, 247);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cardMarginX + 20, y + 264, cardW - 40, 74, 8, 8, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(18, 61, 53);
    doc.text(
      `CANDIDATE QUEUE (${assigned.length} STUDENTS)`,
      cardMarginX + 34,
      y + 283
    );

    const previewText = assigned.length
      ? assigned
          .slice(0, 14)
          .map((s) => `${s.registration_no || "ID"} (${s.full_name})`)
          .join("  ·  ") +
        (assigned.length > 14 ? `  + ${assigned.length - 14} more (see Desk Roster)` : "")
      : "No students assigned to this desk yet.";
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const wrapped = doc.splitTextToSize(previewText, cardW - 68);
    doc.text(wrapped.slice(0, 3), cardMarginX + 34, y + 301);
  }

  // Part 2: Optional Door Roster Sheet per Viva Desk
  if (includeRosters) {
    for (const desk of desks) {
      doc.addPage();
      const deskUser = desk.desk_user_id ? profileMap.get(desk.desk_user_id) : null;
      const assigned = students
        .filter((s) => s.viva_desk_id === desk.id)
        .sort((a, b) =>
          (a.registration_no || a.full_name || "").localeCompare(
            b.registration_no || b.full_name || "",
            undefined,
            { numeric: true }
          )
        );

      doc.setDrawColor(210, 222, 216);
      doc.setLineWidth(0.75);
      doc.rect(14, 14, pageWidth - 28, pageHeight - 28);

      doc.setFillColor(18, 61, 53);
      doc.rect(14, 14, pageWidth - 28, 66, "F");
      doc.setFillColor(184, 146, 74);
      doc.rect(14, 80, pageWidth - 28, 2.5, "F");

      doc.setTextColor(235, 206, 142);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.text(`${brand.name} (${brand.code}) · ${brand.institution.toUpperCase()}`, 28, 30);

      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.text(
        `${desk.desk_code} — ${desk.desk_name} · VIVA CANDIDATE ROSTER`,
        28,
        47
      );
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(214, 232, 224);
      doc.text(
        `Judge 1: ${desk.judge_1_name || "—"}   |   Judge 2: ${desk.judge_2_name || "—"}   |   Location: ${
          desk.room_location || "—"
        }${deskUser ? `   |   Account: ${deskUser.full_name}` : ""}`,
        28,
        64
      );

      if (!assigned.length) {
        doc.setFontSize(11);
        doc.setTextColor(100, 116, 139);
        doc.text("No students assigned to this Viva Desk.", pageWidth / 2, 130, {
          align: "center",
        });
      } else {
        autoTable(doc, {
          startY: 96,
          head: [["#", "Reg ID", "Student Name", "Class", "Team", "Judge 1 Score", "Judge 2 Score", "Done"]],
          body: assigned.map((s, idx) => [
            String(idx + 1),
            s.registration_no || "—",
            s.full_name || "—",
            s.class_grade || "—",
            s.team_id ? teamMap.get(s.team_id) || "—" : "—",
            "",
            "",
            "",
          ]),
          styles: {
            fontSize: 8.5,
            cellPadding: 5.5,
            textColor: [30, 41, 59],
            lineColor: [220, 228, 223],
            lineWidth: 0.5,
          },
          headStyles: {
            fillColor: [18, 61, 53],
            textColor: [255, 255, 255],
            fontStyle: "bold",
            fontSize: 8.5,
          },
          columnStyles: {
            0: { cellWidth: 24, halign: "center" },
            1: { cellWidth: 74 },
            3: { cellWidth: 42, halign: "center" },
            5: { cellWidth: 64 },
            6: { cellWidth: 64 },
            7: { cellWidth: 38 },
          },
          alternateRowStyles: {
            fillColor: [247, 250, 248],
          },
          margin: { left: 28, right: 28, bottom: 38 },
          didDrawPage: () => {
            doc.setDrawColor(214, 226, 220);
            doc.setLineWidth(0.5);
            doc.line(28, pageHeight - 30, pageWidth - 28, pageHeight - 30);
            doc.setFontSize(7.5);
            doc.setTextColor(100, 116, 139);
            doc.text(
              `${brand.name} (${brand.code}) · ${brand.institution} · ${desk.desk_code}`,
              28,
              pageHeight - 18
            );
            doc.text(formatIstTimestamp(), pageWidth - 28, pageHeight - 18, {
              align: "right",
            });
          },
        });
      }
    }
  }

  const outName =
    desks.length === 1
      ? `${String(desks[0].desk_code || "desk").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-label-roster.pdf`
      : "all-viva-desk-labels-and-rosters.pdf";
  doc.save(outName);
}

export async function exportHallArrangementMapPdf(
  halls: any[],
  students: any[],
  teamCodeMap: Map<string, string>,
  layoutMap?: Map<string, HallLayoutConfig>,
  writtenTitle?: string,
  defaultTeamsCount = 4
) {
  if (!halls.length) return;
  const brand = getCampBrand();
  const effectiveWrittenTitle = writtenTitle || brand.writtenTitle;
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: "a4",
  });
  const pageWidth = doc.internal.pageSize.getWidth(); // 841.89
  const pageHeight = doc.internal.pageSize.getHeight(); // 595.28
  const logoUrl = await loadCampLogoDataUrl();

  const drawHeader = (hall: any, layout: HallLayoutConfig, seatedCount: number, isCont: boolean) => {
    doc.setDrawColor(210, 222, 216);
    doc.setLineWidth(0.75);
    doc.rect(14, 14, pageWidth - 28, pageHeight - 28);

    doc.setFillColor(18, 61, 53);
    doc.rect(14, 14, pageWidth - 28, 56, "F");
    doc.setFillColor(184, 146, 74);
    doc.rect(14, 70, pageWidth - 28, 2.5, "F");

    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(184, 146, 74);
        doc.setLineWidth(0.7);
        doc.roundedRect(24, 22, 38, 38, 5, 5, "FD");
        doc.addImage(logoUrl, "JPEG", 26.5, 24.5, 33, 33);
      } catch {
        // Ignore logo draw error
      }
    }

    const titleX = logoUrl ? 72 : 26;
    doc.setTextColor(235, 206, 142);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text(`${brand.institution.toUpperCase()} · ${brand.dateRange.toUpperCase()}`, titleX, 32);

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13.5);
    doc.text(
      `${brand.name} — EXAM HALL ARRANGEMENT MAP${isCont ? " (CONT.)" : ""}`,
      titleX,
      48
    );

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(214, 232, 224);
    doc.text(
      `${effectiveWrittenTitle} · ${hall.hall_code} — ${hall.hall_name}`,
      titleX,
      61
    );

    // Right badge summary in header
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(pageWidth - 196, 23, 170, 38, 5, 5, "F");
    doc.setTextColor(18, 61, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(`${hall.hall_code} · ${seatedCount} / ${layout.benchCount * layout.seatsPerBench} Seated`, pageWidth - 111, 38, {
      align: "center",
    });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${layout.benchCount} Benches × ${layout.seatsPerBench} Seats/Bench`,
      pageWidth - 111,
      52,
      { align: "center" }
    );

    // Meta bar
    doc.setFillColor(246, 249, 247);
    doc.setDrawColor(210, 222, 216);
    doc.setLineWidth(0.6);
    doc.roundedRect(24, 80, pageWidth - 48, 28, 5, 5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    const scheduleStr = [
      hall.exam_date ? formatDateDmy(hall.exam_date) : "Date TBD",
      hall.start_time ? formatTimeRange12h(hall.start_time, hall.end_time) : null,
    ]
      .filter(Boolean)
      .join(" · ");
    doc.text(`Hall: ${hall.hall_code} — ${hall.hall_name}`, 34, 97);
    doc.setFont("helvetica", "normal");
    doc.text(`Schedule: ${scheduleStr}`, 250, 97);
    doc.text(`Invigilator: ${hall.invigilator_name || "Unassigned"}`, 450, 97);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(18, 61, 53);
    doc.text(
      layout.seatingRule === "one_per_team"
        ? "Rule: 1 Member / Team / Bench"
        : "Rule: Sequential Seating",
      pageWidth - 34,
      97,
      { align: "right" }
    );

    if (!isCont) {
      // Front of classroom / Invigilator desk bar
      const deskW = 240;
      const deskX = (pageWidth - deskW) / 2;
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(217, 169, 66);
      doc.setLineWidth(0.75);
      doc.roundedRect(deskX, 114, deskW, 18, 4, 4, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(146, 64, 14);
      doc.text("FRONT OF CLASS · INVIGILATOR DESK", pageWidth / 2, 126, {
        align: "center",
      });
    }
  };

  const drawFooter = (hall: any) => {
    doc.setDrawColor(214, 226, 220);
    doc.setLineWidth(0.5);
    doc.line(24, pageHeight - 34, pageWidth - 24, pageHeight - 34);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${brand.name} (${brand.code}) · ${hall.hall_code} — ${hall.hall_name} · Invigilator: ${hall.invigilator_name || "Unassigned"}`,
      24,
      pageHeight - 21
    );
    doc.text(`Generated: ${formatIstTimestamp()}`, pageWidth - 24, pageHeight - 21, {
      align: "right",
    });
  };

  let firstPageUsed = false;

  for (let hIdx = 0; hIdx < halls.length; hIdx++) {
    const hall = halls[hIdx];
    const hallStudents = students.filter((s) => s.exam_hall_id === hall.id);
    const layout =
      layoutMap?.get(hall.id) || resolveHallLayout(hall, hallStudents, defaultTeamsCount);

    // Map occupied slots: `${bench}-${seat}` -> student
    const slotMap = new Map<string, any>();
    hallStudents.forEach((st) => {
      const pos = getStudentBenchSeat(st, layout.seatsPerBench);
      if (pos) {
        slotMap.set(`${pos.bench}-${pos.seat}`, st);
      }
    });

    if (firstPageUsed) doc.addPage();
    firstPageUsed = true;

    const cols = Math.max(1, Math.min(4, layout.benchesPerRow || 2));
    const marginX = 24;
    const gapX = 12;
    const gapY = 10;
    const benchW = (pageWidth - marginX * 2 - gapX * (cols - 1)) / cols;
    const seatRowH = layout.seatsPerBench <= 6 ? 18 : 15;
    const benchHeaderH = 20;
    const benchH = benchHeaderH + layout.seatsPerBench * seatRowH + 6;
    const footerLimitY = pageHeight - 44;

    drawHeader(hall, layout, hallStudents.length, false);
    drawFooter(hall);

    let cursorY = 140;

    const totalRows = Math.ceil(layout.benchCount / cols);
    for (let r = 0; r < totalRows; r++) {
      if (cursorY + benchH > footerLimitY) {
        doc.addPage();
        drawHeader(hall, layout, hallStudents.length, true);
        drawFooter(hall);
        cursorY = 116;
      }

      for (let c = 0; c < cols; c++) {
        const benchNo = r * cols + c + 1;
        if (benchNo > layout.benchCount) break;

        const bx = marginX + c * (benchW + gapX);
        const by = cursorY;

        // Bench outer container
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(18, 61, 53);
        doc.setLineWidth(0.8);
        doc.roundedRect(bx, by, benchW, benchH, 5, 5, "FD");

        // Bench top strip
        doc.setFillColor(18, 61, 53);
        doc.roundedRect(bx, by, benchW, benchHeaderH, 5, 5, "F");
        doc.rect(bx, by + benchHeaderH - 5, benchW, 5, "F");

        let benchFilled = 0;
        for (let sp = 1; sp <= layout.seatsPerBench; sp++) {
          if (slotMap.has(`${benchNo}-${sp}`)) benchFilled++;
        }

        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.text(`BENCH ${String(benchNo).padStart(2, "0")}`, bx + 8, by + 13);

        doc.setTextColor(235, 206, 142);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.text(
          `${benchFilled}/${layout.seatsPerBench} seated`,
          bx + benchW - 8,
          by + 13,
          { align: "right" }
        );

        // Seat rows inside bench
        for (let seatPos = 1; seatPos <= layout.seatsPerBench; seatPos++) {
          const sy = by + benchHeaderH + 3 + (seatPos - 1) * seatRowH;
          const st = slotMap.get(`${benchNo}-${seatPos}`);
          const seatCode = formatHallSeatLabel(benchNo, seatPos);

          if (seatPos > 1) {
            doc.setDrawColor(232, 238, 234);
            doc.setLineWidth(0.4);
            doc.line(bx + 6, sy, bx + benchW - 6, sy);
          }

          // Seat label badge
          doc.setFillColor(st ? 236 : 248, st ? 253 : 250, st ? 245 : 252);
          doc.setDrawColor(st ? 167 : 226, st ? 243 : 232, st ? 208 : 240);
          doc.setLineWidth(0.4);
          doc.roundedRect(bx + 6, sy + 2.5, 42, seatRowH - 5, 2.5, 2.5, "FD");
          doc.setFont("courier", "bold");
          doc.setFontSize(7);
          doc.setTextColor(st ? 18 : 148, st ? 61 : 163, st ? 53 : 184);
          doc.text(seatCode, bx + 27, sy + seatRowH / 2 + 2.2, { align: "center" });

          if (st) {
            const teamTag = st.team_id ? teamCodeMap.get(st.team_id) || "TM" : "—";
            // Team badge on right
            doc.setFillColor(254, 243, 199);
            doc.setDrawColor(252, 211, 77);
            doc.roundedRect(bx + benchW - 36, sy + 2.5, 30, seatRowH - 5, 2.5, 2.5, "FD");
            doc.setFont("helvetica", "bold");
            doc.setFontSize(6.8);
            doc.setTextColor(146, 64, 14);
            doc.text(String(teamTag).slice(0, 6), bx + benchW - 21, sy + seatRowH / 2 + 2.2, {
              align: "center",
            });

            // Reg No & Student Name
            const maxNameW = benchW - 42 - 36 - 20;
            const label = `${st.full_name || "Student"}${
              st.registration_no ? ` (${st.registration_no})` : ""
            }`;
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7.6);
            doc.setTextColor(15, 23, 42);
            const clipped = doc.splitTextToSize(label, maxNameW)[0];
            doc.text(clipped, bx + 54, sy + seatRowH / 2 + 2.3);
          } else {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7.2);
            doc.setTextColor(148, 163, 184);
            doc.text("Empty Seat", bx + 54, sy + seatRowH / 2 + 2.2);
          }
        }
      }

      cursorY += benchH + gapY;
    }
  }

  const outFile =
    halls.length === 1
      ? `${String(halls[0].hall_code || "hall").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-arrangement-map.pdf`
      : "all-exam-hall-arrangement-maps.pdf";
  doc.save(outFile);
}
