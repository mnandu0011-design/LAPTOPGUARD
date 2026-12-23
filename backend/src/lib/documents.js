import crypto from 'node:crypto';

// Structural checks on uploaded evidence. These catch junk and renamed files; they cannot prove an
// invoice is authentic, which is why a human administrator must still review the evidence.
const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const MIN_SIDE = 200;
export const MIN_BYTES = 1024;

function jpegSize(b) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** Returns { mime, width, height, sha256 } or throws Error(message). */
export function inspectDocument(b) {
  if (!Buffer.isBuffer(b) || !b.length) throw new Error('Upload a PDF, PNG or JPEG file.');
  if (b.length < MIN_BYTES) throw new Error('The file is too small to be a real invoice or label photo.');
  const sha256 = crypto.createHash('sha256').update(b).digest('hex');
  if (b.subarray(0, 5).toString() === '%PDF-') {
    if (!b.subarray(Math.max(0, b.length - 1024)).toString('latin1').includes('%%EOF')) throw new Error('The PDF is incomplete or corrupted.');
    return { mime: 'application/pdf', width: null, height: null, sha256 };
  }
  if (b.subarray(0, 8).equals(PNG_SIG)) {
    if (b.length < 24 || b.subarray(12, 16).toString() !== 'IHDR') throw new Error('The PNG file is corrupted.');
    const width = b.readUInt32BE(16), height = b.readUInt32BE(20);
    if (width < MIN_SIDE || height < MIN_SIDE) throw new Error(`The image is too small (${width}x${height}). Upload a clear photo.`);
    return { mime: 'image/png', width, height, sha256 };
  }
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    const s = jpegSize(b);
    if (!s) throw new Error('The JPEG file is corrupted.');
    if (s.width < MIN_SIDE || s.height < MIN_SIDE) throw new Error(`The image is too small (${s.width}x${s.height}). Upload a clear photo.`);
    return { mime: 'image/jpeg', ...s, sha256 };
  }
  throw new Error('The file content is not a valid PDF, PNG or JPEG.');
}
