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
    }
  }

  const text = pages.join('\n\n').trim();
  return { text, pageCount: numPages, chars: text.length, ocrUsed: usedOcr };
}

export function isPdfFile(file: File): boolean {
  return /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
}