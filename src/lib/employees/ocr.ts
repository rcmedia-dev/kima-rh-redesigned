/**
 * OCR local do Bilhete de Identidade.
 *
 * - Imagens (PNG/JPG): redimensionadas num canvas e reconhecidas pelo
 *   Tesseract.js (WASM), sem sair da máquina.
 * - PDFs: primeiro tenta o texto embutido (PDFs digitais); se não houver,
 *   renderiza as páginas com pdf.js e passa-as ao Tesseract.
 *
 * Os ficheiros do motor (worker, core e traineddata português) são servidos
 * pelo próprio bundle — ver `public/tesseract` — para funcionar offline.
 */

import { createWorker, OEM, PSM } from 'tesseract.js';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import pdfWorkerPath from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { parseBiText, type BiExtractionResult } from './ocrFields';

GlobalWorkerOptions.workerSrc = pdfWorkerPath;

const LANG = 'por';
const LANG_PATH = `${import.meta.env.BASE_URL}tesseract`;
const MAX_PDF_PAGES = 4;
const MAX_PDF_TEXT_PAGES = 8;
const IMAGE_MAX_DIMENSION = 2000;
const PDF_MAX_DIMENSION = 2100;

export interface OcrProgress {
  progress: number;
  label: string;
}

const STATUS_LABELS: Record<string, string> = {
  'loading tesseract core': 'A carregar motor OCR…',
  'initializing tesseract': 'A inicializar OCR…',
  'loading language traineddata': 'A carregar língua portuguesa…',
  'initializing api': 'A preparar reconhecimento…',
  'recognizing text': 'A reconhecer texto…',
};

const isPdfFile = (file: File) =>
  file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

const isImageFile = (file: File) =>
  file.type.startsWith('image/') || /\.(png|jpe?g)$/i.test(file.name);

const loadImageElement = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível abrir a imagem selecionada.'));
    };
    image.src = url;
  });

const imageToCanvas = async (file: File): Promise<HTMLCanvasElement> => {
  const image = await loadImageElement(file);
  const largest = Math.max(image.naturalWidth, image.naturalHeight, 1);
  const scale = Math.min(3, IMAGE_MAX_DIMENSION / largest);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível preparar a imagem para OCR.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  return canvas;
};

const renderPdfPage = async (page: PDFPageProxy): Promise<HTMLCanvasElement> => {
  const base = page.getViewport({ scale: 1 });
  const largest = Math.max(base.width, base.height, 1);
  const scale = Math.min(3, PDF_MAX_DIMENSION / largest);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível preparar a página do PDF para OCR.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
};

const extractPdfText = async (
  pages: PDFPageProxy[]
): Promise<{ text: string; meaningful: number }> => {
  const parts: string[] = [];
  for (const page of pages.slice(0, MAX_PDF_TEXT_PAGES)) {
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .trim();
    if (text) parts.push(text);
  }
  const text = parts.join('\n');
  const meaningful = text.replace(/[^A-Za-zÀ-ÿ0-9]/g, '').length;
  return { text, meaningful };
};

type TesseractWorker = Awaited<ReturnType<typeof createWorker>>;

const recognizeCanvases = async (
  canvases: HTMLCanvasElement[],
  onProgress: (progress: OcrProgress) => void
): Promise<string> => {
  let report: (fraction: number, label: string) => void = (fraction, label) => {
    onProgress({ progress: 0.05 + fraction * 0.1, label });
  };

  let worker: TesseractWorker | null = null;
  try {
    worker = await createWorker(LANG, OEM.LSTM_ONLY, {
      workerPath,
      corePath,
      langPath: LANG_PATH,
      workerBlobURL: false,
      gzip: true,
      logger: (message) => {
        if (!message || typeof message.progress !== 'number') return;
        report(
          Math.max(0, Math.min(1, message.progress)),
          STATUS_LABELS[message.status] ?? 'A reconhecer documento…'
        );
      },
      errorHandler: (error) => {
        console.warn('OCR worker:', error);
      },
    });

    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
    });

    const parts: string[] = [];
    for (let index = 0; index < canvases.length; index += 1) {
      report = (fraction, label) => {
        onProgress({
          progress: 0.15 + ((index + fraction) / canvases.length) * 0.75,
          label,
        });
      };
      const result = await worker.recognize(canvases[index]);
      parts.push(result.data.text);
    }
    return parts.join('\n');
  } finally {
    if (worker) await worker.terminate().catch(() => undefined);
  }
};

export async function extractBiFromFile(
  file: File,
  onProgress: (progress: OcrProgress) => void = () => undefined
): Promise<BiExtractionResult> {
  onProgress({ progress: 0.02, label: 'A preparar documento…' });

  if (isPdfFile(file)) {
    onProgress({ progress: 0.08, label: 'A abrir PDF…' });
    const data = new Uint8Array(await file.arrayBuffer());
    const loadingTask = getDocument({ data });
    const pdf = await loadingTask.promise;
    try {
      const totalPages = Math.min(pdf.numPages, MAX_PDF_TEXT_PAGES);
      const pages: PDFPageProxy[] = [];
      for (let number = 1; number <= totalPages; number += 1) {
        pages.push(await pdf.getPage(number));
      }

      const embedded = await extractPdfText(pages);
      if (embedded.meaningful >= 80) {
        onProgress({ progress: 0.92, label: 'A organizar dados extraídos…' });
        const result = parseBiText(embedded.text, 'pdf-text');
        onProgress({ progress: 1, label: 'Concluído' });
        return result;
      }

      const ocrPages = pages.slice(0, MAX_PDF_PAGES);
      const canvases: HTMLCanvasElement[] = [];
      for (let index = 0; index < ocrPages.length; index += 1) {
        onProgress({
          progress: 0.12 + (index / ocrPages.length) * 0.12,
          label: `A preparar página ${index + 1} de ${ocrPages.length}…`,
        });
        canvases.push(await renderPdfPage(ocrPages[index]));
      }

      const text = await recognizeCanvases(canvases, onProgress);
      onProgress({ progress: 0.94, label: 'A organizar dados extraídos…' });
      const result = parseBiText(text, 'pdf-ocr');
      onProgress({ progress: 1, label: 'Concluído' });
      return result;
    } finally {
      await loadingTask.destroy().catch(() => undefined);
    }
  }

  if (!isImageFile(file)) {
    throw new Error('Formato não suportado. Carregue o BI em PDF, PNG ou JPG.');
  }

  onProgress({ progress: 0.1, label: 'A preparar imagem…' });
  const canvas = await imageToCanvas(file);
  const text = await recognizeCanvases([canvas], onProgress);
  onProgress({ progress: 0.94, label: 'A organizar dados extraídos…' });
  const result = parseBiText(text, 'image-ocr');
  onProgress({ progress: 1, label: 'Concluído' });
  return result;
}
