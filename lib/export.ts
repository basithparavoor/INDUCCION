import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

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

export function exportRowsToPdf(
  rows: any[],
  columns: ExportColumn[],
  options: {
    title: string;
    subtitle?: string;
    filename: string;
  }
) {
  if (!rows.length || !columns.length) return;
  const landscape = columns.length > 5;
  const doc = new jsPDF({
    orientation: landscape ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(18, 61, 53);
  doc.rect(0, 0, pageWidth, 64, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(`INDUCCION 5.0 — ${options.title}`, 32, 29);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(220, 235, 229);
  const sub =
    options.subtitle ||
    "Thaiba Garden College of Integrated Studies · 21–24 Dec 2026";
  doc.text(`${sub}  |  Records: ${rows.length}`, 32, 47);

  autoTable(doc, {
    startY: 80,
    head: [columns.map((c) => c.label)],
    body: rows.map((row) =>
      columns.map((c) => formatCell(c, row) || "—")
    ),
    styles: {
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [18, 61, 53],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [246, 249, 247],
    },
    margin: { left: 32, right: 32, bottom: 36 },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Generated ${new Date().toLocaleString()}`,
        32,
        doc.internal.pageSize.getHeight() - 16
      );
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - 32,
        doc.internal.pageSize.getHeight() - 16,
        { align: "right" }
      );
    },
  });

  const outName = options.filename.endsWith(".pdf")
    ? options.filename
    : `${options.filename}.pdf`;
  doc.save(outName);
}
