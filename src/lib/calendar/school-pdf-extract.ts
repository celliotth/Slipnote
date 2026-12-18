import type { PdfBox, PdfLine, PdfPage, PdfText } from "./school-pdf";

type Matrix = [number, number, number, number, number, number];
const mul = (m: Matrix, n: number[]): Matrix => [
  m[0] * n[0]! + m[2] * n[1]!,
  m[1] * n[0]! + m[3] * n[1]!,
  m[0] * n[2]! + m[2] * n[3]!,
  m[1] * n[2]! + m[3] * n[3]!,
  m[0] * n[4]! + m[2] * n[5]! + m[4],
  m[1] * n[4]! + m[3] * n[5]! + m[5],
];
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** At most this many pages are read (a school calendar is one or two). */
const MAX_PAGES = 4;

/**
 * The words, coloured boxes and lines on each page of a PDF, in PDF points. Uses pdf.js (through
 * unpdf), which only reads the file: no scripts in it run.
 */
export async function pdfToPages(data: Uint8Array): Promise<PdfPage[]> {
  const { getDocumentProxy, getResolvedPDFJS } = await import("unpdf");
  const { OPS } = await getResolvedPDFJS();
  const pdf = await getDocumentProxy(data);
  const pages: PdfPage[] = [];
  try {
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const texts: PdfText[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        // Letters the font draws as one shape can come out as private-use characters: drop them, the
        // word repair puts the letters back.
        texts.push({ s: item.str.replace(/[\uE000-\uF8FF]/g, ""), x: item.transform[4], y: item.transform[5], w: item.width, h: item.height || Math.abs(item.transform[3]) });
      }

      const ops = await page.getOperatorList();
      const fills: PdfBox[] = [];
      const lines: PdfLine[] = [];
      let ctm: Matrix = [1, 0, 0, 1, 0, 0];
      let fill = "#000000";
      let stroke = "#000000";
      const stack: { ctm: Matrix; fill: string; stroke: string }[] = [];
      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i];
        const args = ops.argsArray[i] as unknown[];
        if (fn === OPS.save) stack.push({ ctm, fill, stroke });
        else if (fn === OPS.restore) ({ ctm, fill, stroke } = stack.pop() ?? { ctm, fill, stroke });
        else if (fn === OPS.transform) ctm = mul(ctm, args as number[]);
        else if (fn === OPS.setFillRGBColor) fill = String(args[0]).toLowerCase();
        else if (fn === OPS.setStrokeRGBColor) stroke = String(args[0]).toLowerCase();
        else if (fn === OPS.constructPath) {
          const paint = args[0];
          if (paint !== OPS.fill && paint !== OPS.eoFill && paint !== OPS.stroke && paint !== OPS.fillStroke && paint !== OPS.closeStroke && paint !== OPS.closeFillStroke && paint !== OPS.eoFillStroke && paint !== OPS.closeEOFillStroke) continue;
          // Path data: 0 moveTo x y, 1 lineTo x y, 2 curveTo 6 numbers, 3 quadraticCurveTo 4, 4 closePath.
          const raw = (args[1] as ArrayLike<number>[] | undefined)?.[0];
          if (!raw) continue;
          const d = Array.from(raw);
          const subpaths: [number, number][][] = [];
          let cur: [number, number][] = [];
          for (let k = 0; k < d.length; ) {
            const op = d[k]!;
            if (op === 0) {
              if (cur.length) subpaths.push(cur);
              cur = [apply(ctm, d[k + 1]!, d[k + 2]!)];
              k += 3;
            } else if (op === 1) {
              cur.push(apply(ctm, d[k + 1]!, d[k + 2]!));
              k += 3;
            } else if (op === 2) {
              cur.push(apply(ctm, d[k + 5]!, d[k + 6]!));
              k += 7;
            } else if (op === 3) {
              cur.push(apply(ctm, d[k + 3]!, d[k + 4]!));
              k += 5;
            } else if (op === 4) {
              if (cur.length) cur.push(cur[0]!);
              k += 1;
            } else break;
          }
          if (cur.length) subpaths.push(cur);
          const both = paint === OPS.fillStroke || paint === OPS.closeFillStroke || paint === OPS.eoFillStroke || paint === OPS.closeEOFillStroke;
          const isFill = paint === OPS.fill || paint === OPS.eoFill || both;
          const isStroke = paint === OPS.stroke || paint === OPS.closeStroke || both;
          // The "close" painters close the current (last) subpath, like "h" then the painter; earlier
          // open subpaths stay open.
          if (paint === OPS.closeStroke || paint === OPS.closeFillStroke || paint === OPS.closeEOFillStroke) {
            const sp = subpaths[subpaths.length - 1];
            const a = sp?.[0];
            const b = sp?.[sp.length - 1];
            if (sp && a && b && sp.length > 1 && (a[0] !== b[0] || a[1] !== b[1])) sp.push(a);
          }
          for (const sp of subpaths) {
            if (isFill && sp.length >= 3) {
              const xs = sp.map((p) => p[0]);
              const ys = sp.map((p) => p[1]);
              fills.push({ color: fill, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
            }
            if (isStroke) {
              for (let k = 1; k < sp.length; k++) {
                lines.push({ color: stroke, x0: sp[k - 1]![0], y0: sp[k - 1]![1], x1: sp[k]![0], y1: sp[k]![1] });
              }
            }
          }
        }
      }
      // Thin filled boxes are drawn lines too (many PDFs draw borders as hairline rectangles).
      for (const f of fills) {
        const w = f.x1 - f.x0;
        const h = f.y1 - f.y0;
        if (h < 1.6 && w > 3) lines.push({ color: f.color, x0: f.x0, x1: f.x1, y0: (f.y0 + f.y1) / 2, y1: (f.y0 + f.y1) / 2 });
        else if (w < 1.6 && h > 3) lines.push({ color: f.color, x0: (f.x0 + f.x1) / 2, x1: (f.x0 + f.x1) / 2, y0: f.y0, y1: f.y1 });
      }
      pages.push({ texts, fills, lines });
      page.cleanup();
    }
  } finally {
    // destroy() frees the document and its data; cleanup() only clears caches.
    await pdf.loadingTask.destroy().catch(() => undefined);
  }
  return pages;
}
