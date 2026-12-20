import { AttachmentKind, PreparedAttachmentDraft } from '../types';
import { generateId } from './finance';

export const ALLOWED_ATTACHMENT_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export type AllowedAttachmentMime = (typeof ALLOWED_ATTACHMENT_MIMES)[number];

export const ATTACHMENT_ACCEPT_ATTR =
  'application/pdf,image/jpeg,image/png,image/webp,image/gif,.pdf,.jpg,.jpeg,.png,.webp,.gif';

export const MAX_RAW_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB before image compression
export const MAX_STORED_BYTES = 5 * 1024 * 1024; // 5 MB after compression (stored in chunks)
export const ATTACHMENT_CHUNK_CHARS = 600_000; // ~450 KB raw per Firestore doc (well under 1 MiB limit)
export const MAX_ATTACHMENT_CHUNKS = 12;
export const ATTACHMENT_FILE_NAME_MAX = 120;

const IMAGE_MAX_DIMENSION = 1600;
const IMAGE_JPEG_QUALITY = 0.8;

export function getCardInvoiceAttachmentKey(cardId: string, year: number, month: number): string {
  return `inv_${cardId}_${year}_${String(month + 1).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function sanitizeAttachmentFileName(rawName: string): string {
  const base = String(rawName || 'anexo')
    .replace(/[\\/]+/g, '_')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  const safe = base || 'anexo';
  return safe.slice(0, ATTACHMENT_FILE_NAME_MAX);
}

function inferMimeType(file: File): AllowedAttachmentMime | null {
  const rawType = (file.type || '').toLowerCase();
  if ((ALLOWED_ATTACHMENT_MIMES as readonly string[]).includes(rawType)) {
    return rawType as AllowedAttachmentMime;
  }
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.gif')) return 'image/gif';
  return null;
}

function hasValidMagicBytes(bytes: Uint8Array, mime: AllowedAttachmentMime): boolean {
  if (bytes.length < 4) return false;
  if (mime === 'application/pdf') {
    // %PDF-
    return (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46
    );
  }
  if (mime === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  if (mime === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/gif') {
    return (
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x38
    );
  }
  if (mime === 'image/webp') {
    if (bytes.length < 12) return false;
    const riff =
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
    const webp =
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    return riff && webp;
  }
  return false;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressImageIfNeeded(
  file: File,
  mime: AllowedAttachmentMime
): Promise<{ bytes: Uint8Array; mimeType: AllowedAttachmentMime; fileName: string }> {
  const originalBuffer = await file.arrayBuffer();
  const originalBytes = new Uint8Array(originalBuffer);

  if (mime === 'application/pdf' || mime === 'image/gif') {
    return {
      bytes: originalBytes,
      mimeType: mime,
      fileName: sanitizeAttachmentFileName(file.name),
    };
  }

  // Only skip compression for small PNG/WEBP/JPEG under ~280 KB
  if (originalBytes.length <= 280 * 1024) {
    return {
      bytes: originalBytes,
      mimeType: mime,
      fileName: sanitizeAttachmentFileName(file.name),
    };
  }

  const blob = new Blob([originalBytes], { type: mime });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, IMAGE_MAX_DIMENSION / Math.max(img.width, img.height, 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        bytes: originalBytes,
        mimeType: mime,
        fileName: sanitizeAttachmentFileName(file.name),
      };
    }

    // White background so transparent PNG screenshots stay readable as JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', IMAGE_JPEG_QUALITY);
    });

    if (!compressedBlob || compressedBlob.size >= originalBytes.length) {
      return {
        bytes: originalBytes,
        mimeType: mime,
        fileName: sanitizeAttachmentFileName(file.name),
      };
    }

    const compressedBytes = new Uint8Array(await compressedBlob.arrayBuffer());
    const cleanBase = sanitizeAttachmentFileName(file.name).replace(/\.[^.]+$/, '');
    return {
      bytes: compressedBytes,
      mimeType: 'image/jpeg',
      fileName: sanitizeAttachmentFileName(`${cleanBase}.jpg`),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareAttachmentFile(
  file: File,
  kind: AttachmentKind
): Promise<PreparedAttachmentDraft> {
  if (!file) {
    throw new Error('Nenhum arquivo selecionado.');
  }

  const mime = inferMimeType(file);
  if (!mime) {
    throw new Error('Formato não suportado. Envie um arquivo PDF, PNG, JPG, WEBP ou GIF.');
  }

  if (file.size === 0) {
    throw new Error('O arquivo selecionado está vazio.');
  }

  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error('O arquivo ultrapassa o limite de 10 MB.');
  }

  const headerSlice = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!hasValidMagicBytes(headerSlice, mime)) {
    throw new Error('O conteúdo do arquivo não corresponde a um PDF ou imagem válida.');
  }

  const processed = await compressImageIfNeeded(file, mime);

  if (processed.bytes.length > MAX_STORED_BYTES) {
    throw new Error(
      'Mesmo após otimização, o arquivo excedeu o limite de 5 MB. Reduza o tamanho do PDF ou imagem.'
    );
  }

  const base64 = uint8ToBase64(processed.bytes);
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += ATTACHMENT_CHUNK_CHARS) {
    chunks.push(base64.slice(i, i + ATTACHMENT_CHUNK_CHARS));
  }

  if (chunks.length === 0 || chunks.length > MAX_ATTACHMENT_CHUNKS) {
    throw new Error('Não foi possível preparar o arquivo para envio. Tente um arquivo menor.');
  }

  return {
    tempId: generateId('draft_att'),
    kind,
    fileName: processed.fileName,
    mimeType: processed.mimeType,
    sizeBytes: processed.bytes.length,
    chunks,
  };
}

export function chunksToBlobUrl(chunks: string[], mimeType: string): string {
  const safeMime = (ALLOWED_ATTACHMENT_MIMES as readonly string[]).includes(mimeType)
    ? mimeType
    : 'application/octet-stream';
  const combinedBase64 = chunks.join('');
  const bytes = base64ToUint8(combinedBase64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: safeMime });
  return URL.createObjectURL(blob);
}

export function triggerBlobDownload(blobUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = sanitizeAttachmentFileName(fileName);
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function isImageMime(mimeType: string): boolean {
  return mimeType.startsWith('image/');
}

export function isPdfMime(mimeType: string): boolean {
  return mimeType === 'application/pdf';
}
