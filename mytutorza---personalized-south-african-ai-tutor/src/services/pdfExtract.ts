import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface ExtractedPdf {
  text: string;
  pageCount: number;
  chars: number;
  ocrUsed: boolean;
}

export async function extractPdfInBrowser(file: File): Promise<ExtractedPdf> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const numPages = pdf.numPages;

  const pages: string[] = [];
  let usedOcr = false;

  for (let i = 1; i <= numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item: any) => (typeof item.str === 'string' ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (pageText && pageText.length >= 20) {
      pages.push('[Page ' + i + ']\n' + pageText);
    } else {
      // Scanned page — render to canvas and OCR with Tesseract (client-side)
      try {
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport }).promise;
          // Dynamic import to avoid bundling tesseract.js unless needed
          const { createWorker } = await import('tesseract.js');
          const worker = await createWorker('eng');
          const { data } = await worker.recognize(canvas);
          await worker.terminate();
          const ocrText = (data?.text || '').replace(/\s+/g, ' ').trim();
          if (ocrText.length >= 20) {
            pages.push('[Page ' + i + ']\n' + ocrText);
            usedOcr = true;
          }
        }
      } catch {
        // OCR failed for this page — skip
      }
    }
  }

  const text = pages.join('\n\n').trim();
  return { text, pageCount: numPages, chars: text.length, ocrUsed: usedOcr };
}

export function isPdfFile(file: File): boolean {
  return /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
}
