import {DEFAULT_MAX_UPLOAD_MB} from '@liugong/shared';

/** The largest file one upload may be, in bytes: MAX_UPLOAD_FILE_MB (or MAX_DOCUMENT_FILE_SIZE_MB) of apps/backend/.env (default 20 MB). Read once at start. */
const configuredMb = Number(process.env.MAX_UPLOAD_FILE_MB ?? process.env.MAX_DOCUMENT_FILE_SIZE_MB);
export const MAX_UPLOAD_BYTES = Math.round((Number.isFinite(configuredMb) && configuredMb > 0 ? configuredMb : DEFAULT_MAX_UPLOAD_MB) * 1024 * 1024);
