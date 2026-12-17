/**
 * Armazenamento de imagens (logótipo e fotos de colaboradores).
 *
 * Com Supabase configurado, a imagem vai para o bucket `media` e o snapshot
 * guarda o URL público (sincronizado com o app do colaborador).
 *
 * Sem Supabase: no desktop os ficheiros ficam em `<app_data>/media/<pasta>/`
 * e o snapshot guarda o caminho; no browser a imagem redimensionada é
 * guardada como data URL, para não encher o localStorage com originais.
 */

import { convertFileSrc } from '@tauri-apps/api/core';
import { isDesktop } from './platform';
import {
  deleteMediaFileByUrl,
  isMediaStorageConfigured,
  isStorageMediaUrl,
  uploadMediaFile,
} from './supabase/mediaRepository';

const MAX_INPUT_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

export type MediaFolder = 'logo' | 'employees';

export interface SaveImageOptions {
  folder: MediaFolder;
  /** Maior lado da imagem final, em píxeis. */
  maxSize?: number;
  format?: 'png' | 'jpeg';
}

export class MediaError extends Error {}

const loadImage = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new MediaError('Não foi possível ler a imagem selecionada.'));
    };
    image.src = url;
  });

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new MediaError('Não foi possível processar a imagem.'));
    reader.readAsDataURL(blob);
  });

/** Redimensiona (sem ampliar) e recomprime a imagem para manter os ficheiros pequenos. */
async function prepareImage(file: File, maxSize: number, format: 'png' | 'jpeg'): Promise<Blob> {
  const image = await loadImage(file);
  const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return file;

  if (format === 'jpeg') {
    // JPEG não tem transparência: pinta fundo branco em vez de preto.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(image, 0, 0, width, height);

  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mime, format === 'png' ? undefined : 0.9)
  );

  return blob ?? file;
}

const randomSuffix = () => Math.random().toString(36).slice(2, 8);

/**
 * Prepara e guarda uma imagem. Devolve a referência a colocar no snapshot:
 * URL do Supabase Storage, caminho local no desktop ou data URL no browser.
 */
export async function saveImage(file: File, options: SaveImageOptions): Promise<string> {
  const { folder, maxSize = 512, format = 'jpeg' } = options;

  if (!ACCEPTED_TYPES.includes(file.type) && !/\.(png|jpe?g|webp|svg)$/i.test(file.name)) {
    throw new MediaError('Selecione uma imagem PNG, JPG, WEBP ou SVG.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new MediaError('A imagem não pode exceder 5 MB.');
  }

  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  const blob = isSvg ? file : await prepareImage(file, maxSize, format);
  const extension = isSvg ? 'svg' : format === 'png' ? 'png' : 'jpg';
  const fileName = `${folder}-${Date.now()}-${randomSuffix()}.${extension}`;

  // Supabase Storage primeiro: o URL fica sincronizado com o app do colaborador.
  if (isMediaStorageConfigured()) {
    try {
      const upload = new File([blob], fileName, {
        type: isSvg ? 'image/svg+xml' : format === 'png' ? 'image/png' : 'image/jpeg',
      });
      return await uploadMediaFile(upload);
    } catch (error) {
      // Sem rede ou bucket por configurar: cai para o armazenamento local,
      // mas regista — um logótipo local/data URL não aparece no portal.
      console.warn('[Kima RH] upload da imagem para o Storage falhou; guardada localmente.', error);
    }
  }

  if (isDesktop()) {
    const { invoke } = await import('@tauri-apps/api/core');
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
    return invoke<string>('save_media', { folder, fileName, data: bytes });
  }

  return blobToDataUrl(blob);
}

/**
 * URL utilizável em <img>: data/blob URLs passam tal e qual; caminhos locais
 * são servidos pelo asset protocol do Tauri.
 */
export function mediaSrc(reference?: string | null): string | undefined {
  if (!reference) return undefined;
  if (/^(data:|blob:|https?:|asset:)/i.test(reference)) return reference;
  return isDesktop() ? convertFileSrc(reference) : undefined;
}

/** Verdadeiro quando a referência é um ficheiro local (não remoto nem inline). */
export function isStoredMedia(reference?: string | null): boolean {
  return Boolean(
    reference &&
      !isStorageMediaUrl(reference) &&
      !/^(data:|blob:|https?:|asset:)/i.test(reference)
  );
}

/** Verdadeiro para imagens que controlamos (Storage ou disco), não para data URLs. */
export function isOwnedMedia(reference?: string | null): boolean {
  return Boolean(reference && (isStorageMediaUrl(reference) || isStoredMedia(reference)));
}

/** Apaga a imagem (Storage ou disco local); falhas são ignoradas. */
export async function deleteImage(reference?: string | null): Promise<void> {
  if (!reference) return;

  if (isStorageMediaUrl(reference)) {
    await deleteMediaFileByUrl(reference);
    return;
  }

  if (!isStoredMedia(reference) || !isDesktop()) return;

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('delete_media', { path: reference });
  } catch {
    // A imagem pode já não existir; não vale a pena bloquear o utilizador.
  }
}
