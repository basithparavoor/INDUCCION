"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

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
  writtenTitle = "Final Written Examination"
) {
  if (!halls.length) return;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const logoUrl = await loadLogoDataUrl();

  for (let hIdx = 0; hIdx < halls.length; hIdx++) {
    const hall = halls[hIdx];
    if (hIdx > 0) doc.addPage();

    const hallStudents = students
      .filter((s) => s.exam_hall_id === hall.id)
      .sort((a, b) =>
        (a.hall_seat_no || a.registration_no || a.full_name || "").localeCompare(
          b.hall_seat_no || b.registration_no || b.full_name || "",
          undefined,
          { numeric: true }
        )
      );

    // Header banner
    doc.setFillColor(18, 61, 53);
    doc.rect(0, 0, pageWidth, 72, "F");
    doc.setFillColor(184, 146, 74);
    doc.rect(0, 72, pageWidth, 3, "F");

    if (logoUrl) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(28, 14, 44, 44, 6, 6, "F");
        doc.addImage(logoUrl, "JPEG", 31, 17, 38, 38);
      } catch {
        // Ignore logo draw error
      }
    }

    const titleX = logoUrl ? 84 : 28;
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text("INDUCCION 5.0 — EXAM HALL DOOR CHART", titleX, 34);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(214, 232, 224);
    doc.text(`${writtenTitle} · Seating Plan & Door Notice`, titleX, 52);

    // Hall info summary card
    doc.setFillColor(246, 249, 247);
    doc.setDrawColor(203, 219, 211);
    doc.setLineWidth(0.8);
    doc.roundedRect(28, 88, pageWidth - 56, 74, 8, 8, "FD");

    doc.setFillColor(18, 61, 53);
    doc.roundedRect(40, 100, 105, 24, 5, 5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(String(hall.hall_code || "HALL").toUpperCase(), 92.5, 116, {
      align: "center",
    });

    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    doc.text(String(hall.hall_name || "Examination Hall"), 158, 118);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    const scheduleStr = [
      hall.exam_date || "Date TBD",
      hall.start_time
        ? `${String(hall.start_time).slice(0, 5)}${hall.end_time ? ` – ${String(hall.end_time).slice(0, 5)}` : ""}`
        : null,
    ]
      .filter(Boolean)
      .join("  ·  ");

    doc.text(`Schedule: ${scheduleStr}`, 40, 144);
    doc.text(
      `Invigilator: ${hall.invigilator_name || "Unassigned"}`,
      235,
      144
    );
    doc.setFont("helvetica", "bold");
    doc.setTextColor(18, 61, 53);
    doc.text(
      `Seated: ${hallStudents.length}${hall.capacity ? ` / ${hall.capacity}` : ""}`,
      pageWidth - 40,
      144,
      { align: "right" }
    );

    const seatList = hallStudents.map((s) => s.hall_seat_no).filter(Boolean);
    const seatRange =
      seatList.length > 0 ? `${seatList[0]}  to  ${seatList[seatList.length - 1]}` : "—";
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Seat Range: ${seatRange}`, pageWidth - 40, 116, { align: "right" });

    if (!hallStudents.length) {
      doc.setFontSize(11);
      doc.setTextColor(100, 116, 139);
      doc.text("No students currently assigned to this exam hall.", pageWidth / 2, 220, {
        align: "center",
      });
    } else {
      autoTable(doc, {
        startY: 176,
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
        margin: { left: 28, right: 28, bottom: 34 },
        didDrawPage: () => {
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(
            `${hall.hall_code} — ${hall.hall_name} · Generated ${new Date().toLocaleString()}`,
            28,
            pageHeight - 16
          );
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
  vivaTitle = "Final Viva Voce",
  includeRosters = true
) {
  if (!desks.length) return;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const logoUrl = await loadLogoDataUrl();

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
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(`INDUCCION 5.0 — ${vivaTitle.toUpperCase()}`, headX, y + 34);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(220, 236, 229);
    doc.text(
      `Viva Desk Signboard & Judging Panel Label${desk.room_location ? ` · ${desk.room_location}` : ""}`,
      headX,
      y + 54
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

      doc.setFillColor(18, 61, 53);
      doc.rect(0, 0, pageWidth, 66, "F");
      doc.setFillColor(184, 146, 74);
      doc.rect(0, 66, pageWidth, 3, "F");

      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.text(
        `${desk.desk_code} — ${desk.desk_name} · VIVA CANDIDATE ROSTER`,
        28,
        31
      );
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(214, 232, 224);
      doc.text(
        `Judge 1: ${desk.judge_1_name || "—"}   |   Judge 2: ${desk.judge_2_name || "—"}   |   Location: ${
          desk.room_location || "—"
        }${deskUser ? `   |   Account: ${deskUser.full_name}` : ""}`,
        28,
        50
      );

      if (!assigned.length) {
        doc.setFontSize(11);
        doc.setTextColor(100, 116, 139);
        doc.text("No students assigned to this Viva Desk.", pageWidth / 2, 130, {
          align: "center",
        });
      } else {
        autoTable(doc, {
          startY: 84,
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
          margin: { left: 28, right: 28, bottom: 32 },
          didDrawPage: () => {
            doc.setFontSize(8);
            doc.setTextColor(100, 116, 139);
            doc.text(
              `${desk.desk_code} · Generated ${new Date().toLocaleString()}`,
              28,
              pageHeight - 16
            );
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
