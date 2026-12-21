import { BadRequestException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as path from 'path';

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_FILES_PER_UPLOAD = 5;

type Kind = 'pdf' | 'jpg' | 'png';

const EXTENSIONS: Record<string, Kind> = { '.pdf': 'pdf', '.jpg': 'jpg', '.jpeg': 'jpg', '.png': 'png' };
const MIME_BY_KIND: Record<Kind, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };
const ACCEPTED_CLIENT_MIME: Record<Kind, string[]> = {
  pdf: ['application/pdf', 'application/x-pdf'],
  jpg: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  png: ['image/png'],
};

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface ValidatedFile {
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  buffer: Buffer;
}

/** Reads the first bytes of the file ("magic numbers") to learn its real type. */
export function detectKind(buffer: Buffer): Kind | null {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  return null;
}

/** Keeps a display-only name: no folders, no control characters, max 150 characters. */
export function sanitizeFilename(name: string): string {
  const base = path.basename(String(name).replace(/\\/g, '/'));
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '_').replace(/^\.+/, '').trim();
  return (cleaned || 'file').slice(-150);
}

/**
 * Server-side validation (BR-20): extension allow-list, declared MIME type, real content type,
 * size limit, then a random server-generated stored name. The client filename is never used on disk.
 */
export function validateFile(file: UploadedFileLike, maxBytes = MAX_FILE_BYTES): ValidatedFile {
  const originalName = sanitizeFilename(file.originalname);
  const ext = path.extname(originalName).toLowerCase();
  const kind = EXTENSIONS[ext];
  if (!kind) throw new UnsupportedMediaTypeException(`"${originalName}" is not allowed. Allowed types: PDF, JPG, JPEG, PNG.`);
  if (!file.size || file.size <= 0 || !file.buffer?.length) throw new BadRequestException(`"${originalName}" is empty`);
  if (file.size > maxBytes || file.buffer.length > maxBytes) throw new PayloadTooLargeException(`"${originalName}" is larger than 5 MB`);
  if (!ACCEPTED_CLIENT_MIME[kind].includes(String(file.mimetype).toLowerCase())) {
    throw new UnsupportedMediaTypeException(`"${originalName}" has an unexpected content type`);
  }
  const actual = detectKind(file.buffer);
  if (actual !== kind) {
    throw new UnsupportedMediaTypeException(`"${originalName}" content does not match its extension`);
  }
  return {
    originalName,
    storedName: `${randomUUID()}.${kind}`,
    mimeType: MIME_BY_KIND[kind],
    sizeBytes: file.buffer.length,
    buffer: file.buffer,
  };
}

export function validateFiles(files: UploadedFileLike[] | undefined): ValidatedFile[] {
  const list = files ?? [];
  if (list.length > MAX_FILES_PER_UPLOAD) throw new BadRequestException(`You can attach at most ${MAX_FILES_PER_UPLOAD} files at once`);
  return list.map((f) => validateFile(f));
}
