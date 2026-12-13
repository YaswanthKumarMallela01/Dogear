import { describe, expect, it } from 'vitest';
import { classifyPdfLoadError, deriveTitleFromFilename } from './pdfMetadata';

describe('pdfMetadata helpers', () => {
  it('derives readable book titles from filenames', () => {
    expect(deriveTitleFromFilename('the_pragmatic-programmer.pdf')).toBe(
      'the pragmatic programmer',
    );
    expect(deriveTitleFromFilename('  .PDF ')).toBe('Untitled Book');
  });

  it('classifies password-protected PDF errors clearly', () => {
    const err = classifyPdfLoadError({ name: 'PasswordException' });
    expect(err.code).toBe('password-protected');
    expect(err.message).toMatch(/password-protected/i);
  });

  it('classifies corrupted PDF errors clearly', () => {
    const err = classifyPdfLoadError({ name: 'InvalidPDFException' });
    expect(err.code).toBe('corrupted');
    expect(err.message).toMatch(/corrupted/i);
  });
});
