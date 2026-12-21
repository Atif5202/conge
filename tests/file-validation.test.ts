import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeFileExtension, validateUploadedFile } from '../src/server/utils/file-validation';

test('leave request attachments accept valid PDF files only', () => {
  const pdf = {
    originalname: 'justificatif.PDF',
    mimetype: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7\n'),
    size: 9,
  };

  assert.equal(isSafeFileExtension(pdf.originalname), true);
  assert.doesNotThrow(() => validateUploadedFile(pdf));
  assert.equal(isSafeFileExtension('photo.png'), false);
  assert.throws(
    () => validateUploadedFile({
      originalname: 'photo.png',
      mimetype: 'image/png',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      size: 4,
    }),
    /Seuls les fichiers \.pdf sont acceptés/,
  );
});

test('PDF extension does not allow mismatched MIME types or content', () => {
  assert.throws(
    () => validateUploadedFile({
      originalname: 'document.pdf',
      mimetype: 'image/png',
      buffer: Buffer.from('%PDF-1.7\n'),
      size: 9,
    }),
    /ne correspond pas à l'extension/,
  );
  assert.throws(
    () => validateUploadedFile({
      originalname: 'document.pdf',
      mimetype: 'application/pdf',
      buffer: Buffer.from('not a PDF'),
      size: 9,
    }),
    /ne correspond pas à son type déclaré/,
  );
});
