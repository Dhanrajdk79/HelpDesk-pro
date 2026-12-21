import { memoryStorage } from 'multer';
import { MAX_FILE_BYTES, MAX_FILES_PER_UPLOAD } from './file-validation';

/**
 * Multer settings shared by every upload endpoint. Files are kept in memory (max 5 x 5 MB),
 * validated, and only then written to storage under a random name.
 * Multer stops reading and answers 413 as soon as a file passes 5 MB.
 */
export const uploadOptions = {
  storage: memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES_PER_UPLOAD, fields: 20, fieldSize: 64 * 1024 },
};
