import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  formatIstTimestamp,
  getCachedLogoDataUrl,
  getCampBrand,
  loadCampLogoDataUrl,
} from "@/lib/pdfBranding";

export type ExportColumn = {
  key: string;
  label: string;
  format?: (val: any, row: any) => string;
};

function formatCell(col: ExportColumn, row: any): string {
  const raw = row?.[col.key];
  if (col.format) return col.format(raw, row);
  if (raw === null || raw === undefined) return "";
  return String(raw);
}

export function exportRowsToCsv(
  rows: any[],
  columns: ExportColumn[],
  filename: string
) {
  if (!rows.length || !columns.length) return;
  const esc = (v: string) => `"${v.replaceAll('"', '""')}"`;
  const header = columns.map((c) => esc(c.label)).join(",");
  const body = rows.map((row) =>
    columns.map((c) => esc(formatCell(c, row))).join(",")
  );
  const csv = [header, ...body].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export async function exportRowsToPdf(
  rows: any[],
  columns: ExportColumn[],
  options: {
    title: string;
    subtitle?: string;
    filename: string;
  }
) {
  if (!rows.length || !columns.length) return;

  const brand = getCampBrand();
  const logoUrl = getCachedLogoDataUrl() || (await loadCampLogoDataUrl());
  const generatedIst = formatIstTimestamp();

  const landscape = columns.length > 5;
  const doc = new jsPDF({
    orientation: landscape ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 28;
  const contentW = pageWidth - marginX * 2;

  const drawFrameAndRunningHeader = (pageNumber: number) => {
    // Subtle outer institutional border frame
    doc.setDrawColor(210, 222, 216);
    doc.setLineWidth(0.75);
    doc.rect(14, 14, pageWidth - 28, pageHeight - 28);

    if (pageNumber === 1) {
      // Full Premium Letterhead Banner on Page 1
      doc.setFillColor(18, 61, 53); // #123D35
      doc.rect(14, 14, pageWidth - 28, 72, "F");

      // Warm Gold bottom accent bar
      doc.setFillColor(184, 146, 74); // #B8924A
      doc.rect(14, 86, pageWidth - 28, 2.5, "F");

      // Logo Crest Box
      if (logoUrl) {
        try {
          doc.setFillColor(255, 255, 255);
          doc.setDrawColor(184, 146, 74);
          doc.setLineWidth(0.8);
          doc.roundedRect(marginX, 27, 46, 46, 6, 6, "FD");
          doc.addImage(logoUrl, "JPEG", marginX + 3, 30, 40, 40);
        } catch {
          // Ignore image errors
        }
      }

      const textX = logoUrl ? marginX + 58 : marginX;

      // Institution eyebrow
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(235, 206, 142);
      doc.text(brand.institution.toUpperCase(), textX, 37);

      // Main Camp + Document Title
      doc.setFont("helvetica", "bold");
      doc.setFontSize(15.5);
      doc.setTextColor(255, 255, 255);
      const maxTitleW = pageWidth - textX - 156;
      const titleLine =
        doc.splitTextToSize(`${brand.name} — ${options.title}`, maxTitleW)[0] ||
        `${brand.name} — ${options.title}`;
      doc.text(titleLine, textX, 55);

      // Camp tagline / subtitle
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(214, 232, 224);
      doc.text(brand.tagline, textX, 70);

      // Right-aligned Camp Code & Date Pill
      const badgeW = 128;
      const badgeX = pageWidth - marginX - badgeW;
      doc.setFillColor(11, 41, 35);
      doc.setDrawColor(184, 146, 74);
      doc.setLineWidth(0.75);
      doc.roundedRect(badgeX, 27, badgeW, 46, 5, 5, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(235, 206, 142);
      doc.text(brand.code, badgeX + badgeW / 2, 41, { align: "center" });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text(brand.dateRange, badgeX + badgeW / 2, 54, { align: "center" });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(167, 243, 208);
      doc.text(`${rows.length} Record${rows.length === 1 ? "" : "s"}`, badgeX + badgeW / 2, 66, {
        align: "center",
      });

      // Structured Camp & Report Metadata Strip (below banner)
      const metaY = 97;
      const metaH = 42;
      doc.setFillColor(246, 249, 247);
      doc.setDrawColor(214, 226, 220);
      doc.setLineWidth(0.6);
      doc.roundedRect(marginX, metaY, contentW, metaH, 5, 5, "FD");

      const colW = contentW / 4;
      const metaCols = [
        { label: "DOCUMENT TITLE", value: options.title },
        {
          label: "REPORT SCOPE",
          value: options.subtitle || "Official Camp Management Export",
        },
        { label: "CAMP DATES & INSTITUTION", value: `${brand.dateRange} · ${brand.institution}` },
        { label: "GENERATED (IST)", value: `${generatedIst} · ${rows.length} rows` },
      ];

      metaCols.forEach((item, idx) => {
        const cx = marginX + idx * colW;
        if (idx > 0) {
          doc.setDrawColor(224, 233, 228);
          doc.setLineWidth(0.5);
          doc.line(cx, metaY + 8, cx, metaY + metaH - 8);
        }
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(item.label, cx + 10, metaY + 15);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        const clipped = doc.splitTextToSize(String(item.value), colW - 18)[0] || "—";
        doc.text(clipped, cx + 10, metaY + 29);
      });
    } else {
      // Compact Running Header on Pages 2+
      doc.setFillColor(18, 61, 53);
      doc.rect(14, 14, pageWidth - 28, 30, "F");
      doc.setFillColor(184, 146, 74);
      doc.rect(14, 44, pageWidth - 28, 1.5, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(255, 255, 255);
      doc.text(`${brand.name} — ${options.title}`, marginX, 33);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(220, 235, 229);
      doc.text(
        `${brand.institution} · ${brand.dateRange}`,
        pageWidth - marginX,
        33,
        { align: "right" }
      );
    }
  };

  autoTable(doc, {
    startY: 150,
    head: [columns.map((c) => c.label.toUpperCase())],
    body: rows.map((row) => columns.map((c) => formatCell(c, row) || "—")),
    styles: {
      fontSize: columns.length > 8 ? 7.5 : 8.3,
      cellPadding: { top: 5.5, right: 6, bottom: 5.5, left: 6 },
      textColor: [24, 34, 48],
      lineColor: [222, 231, 226],
      lineWidth: 0.45,
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: [18, 61, 53],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: columns.length > 8 ? 7.3 : 8,
      cellPadding: { top: 6.5, right: 6, bottom: 6.5, left: 6 },
    },
    alternateRowStyles: {
      fillColor: [247, 250, 248],
    },
    margin: { top: 56, left: marginX, right: marginX, bottom: 40 },
    didDrawPage: (data) => {
      drawFrameAndRunningHeader(data.pageNumber);

      // Institutional Footer Line
      const footerLineY = pageHeight - 30;
      doc.setDrawColor(214, 226, 220);
      doc.setLineWidth(0.5);
      doc.line(marginX, footerLineY, pageWidth - marginX, footerLineY);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${brand.name} (${brand.code}) · ${brand.institution} · ${brand.portalUrl}`,
        marginX,
        pageHeight - 18
      );
      doc.setFont("helvetica", "bold");
      doc.setTextColor(18, 61, 53);
      doc.text(`Page ${data.pageNumber}`, pageWidth - marginX, pageHeight - 18, {
        align: "right",
      });
    },
  });

  // Update footer page numbers cleanly with total pages ("Page X of Y")
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFillColor(255, 255, 255);
    doc.rect(pageWidth - marginX - 75, pageHeight - 28, 75, 13, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(18, 61, 53);
    doc.text(
      `Page ${p} of ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 18,
      { align: "right" }
    );
  }

  const outName = options.filename.endsWith(".pdf")
    ? options.filename
    : `${options.filename}.pdf`;
  doc.save(outName);
}
