import { detectKind, sanitizeFilename, validateFile } from './file-validation';

const pdf = Buffer.from('%PDF-1.4\n%test\n');
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const exe = Buffer.from('MZ\x90\x00 this is a windows program');

const file = (originalname: string, mimetype: string, buffer: Buffer) => ({ originalname, mimetype, buffer, size: buffer.length });

describe('file validation', () => {
  it('detects real file types from magic bytes', () => {
    expect(detectKind(pdf)).toBe('pdf');
    expect(detectKind(png)).toBe('png');
    expect(detectKind(jpg)).toBe('jpg');
    expect(detectKind(exe)).toBeNull();
  });

  it('accepts a valid PDF and generates a random stored name', () => {
    const v = validateFile(file('invoice.pdf', 'application/pdf', pdf));
    expect(v.mimeType).toBe('application/pdf');
    expect(v.storedName).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(v.originalName).toBe('invoice.pdf');
  });

  it('accepts JPEG files with .jpeg extension', () => {
    expect(validateFile(file('photo.JPEG', 'image/jpeg', jpg)).storedName).toMatch(/\.jpg$/);
  });

  it('rejects a disallowed extension', () => {
    expect(() => validateFile(file('virus.exe', 'application/octet-stream', exe))).toThrow(/not allowed/);
  });

  it('rejects an executable renamed to .pdf', () => {
    expect(() => validateFile(file('fake.pdf', 'application/pdf', exe))).toThrow(/does not match/);
  });

  it('rejects a file over the size limit', () => {
    expect(() => validateFile(file('big.pdf', 'application/pdf', pdf), 4)).toThrow(/larger than 5 MB/);
  });

  it('strips directory traversal from names', () => {
    expect(sanitizeFilename('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeFilename('..\\..\\windows\\win.ini')).toBe('win.ini');
  });
});
