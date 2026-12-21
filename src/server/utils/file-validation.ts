import { ValidationError } from '../shared/errors';

const FILE_SIGNATURES: Record<string, Buffer[]> = {
  pdf: [Buffer.from('%PDF', 'ascii')],
};

const EXTENSION_TO_TYPE: Record<string, string> = {
  pdf: 'application/pdf',
};

const ALLOWED_EXTENSIONS = new Set(['.pdf']);

export function validateUploadedFile(file: {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
  maxSize?: number;
}): void {
  const maxSize = file.maxSize ?? 10 * 1024 * 1024;
  if (file.size > maxSize) {
    throw new ValidationError(
      `Le fichier "${file.originalname}" dépasse la taille maximale autorisée (${Math.round(maxSize / 1024 / 1024)} Mo).`,
    );
  }

  const ext = pathExt(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new ValidationError(
      `Extension de fichier non autorisée : ${ext}. Seuls les fichiers .pdf sont acceptés.`,
    );
  }

  const expectedMime = EXTENSION_TO_TYPE[ext.slice(1)];
  if (expectedMime && file.mimetype !== expectedMime) {
    throw new ValidationError(
      `Le type MIME déclaré (${file.mimetype}) ne correspond pas à l'extension du fichier (${ext}).`,
    );
  }

  // Vérification des octets signatures (magic bytes) pour s'assurer que le
  // contenu correspond bien au type déclaré.
  const buffer = file.buffer;
  if (buffer.length < 4) {
    throw new ValidationError(`Fichier "${file.originalname}" trop court ou vide.`);
  }

  const signatures = FILE_SIGNATURES[ext.slice(1)];
  if (signatures) {
    const valid = signatures.some((sig) => {
      if (buffer.length < sig.length) {
        return false;
      }
      for (let i = 0; i < sig.length; i += 1) {
        if (buffer[i] !== sig[i]) {
          return false;
        }
      }
      return true;
    });
    if (!valid) {
      throw new ValidationError(
        `Le contenu du fichier "${file.originalname}" ne correspond pas à son type déclaré.`,
      );
    }
  }
}

function pathExt(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0 || idx === filename.length - 1) {
    return '';
  }
  return filename.slice(idx);
}

export function sanitizeStoredName(originalName: string): string {
  const ext = pathExt(originalName).toLowerCase();
  const base = originalName
    .slice(0, originalName.lastIndexOf('.'))
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
  return `${base}-${uniqueSuffix}${ext}`;
}

export function isSafeFileExtension(filename: string): boolean {
  const ext = pathExt(filename).toLowerCase();
  return ALLOWED_EXTENSIONS.has(ext);
}
