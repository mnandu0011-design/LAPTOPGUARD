// Test fixtures: structurally valid files (the server checks structure, not authenticity).
export const png = (w = 400, h = 300) => {
  const b = Buffer.alloc(2048, 7);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
};
export const jpeg = (w = 640, h = 480, salt = 1) => {
  const b = Buffer.alloc(2048, salt);
  b.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08], 0); b.writeUInt16BE(h, 7); b.writeUInt16BE(w, 9);
  return b;
};
export const pdf = (salt = 'a') => Buffer.from(`%PDF-1.4\n${salt.repeat(1500)}\n%%EOF\n`);
