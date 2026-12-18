// Smallest possible .zip writer (files stored, not compressed: PNG is already compressed).
// build([{ name, data: Uint8Array }]) -> Uint8Array. Names are UTF-8.
(function () {
  const TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(data) {
    let c = 0xffffffff;
    for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function build(entries) {
    const enc = new TextEncoder();
    const files = entries.map((e) => ({ name: enc.encode(e.name), data: e.data, crc: crc32(e.data) }));
    const size = files.reduce((n, f) => n + 30 + f.name.length + f.data.length + 46 + f.name.length, 22);
    const out = new Uint8Array(size);
    const dv = new DataView(out.buffer);
    let at = 0;
    const offsets = [];
    files.forEach((f) => {
      offsets.push(at);
      dv.setUint32(at, 0x04034b50, true); dv.setUint16(at + 4, 20, true); dv.setUint16(at + 6, 0x0800, true); // UTF-8 names
      dv.setUint16(at + 8, 0, true); dv.setUint16(at + 10, 0, true); dv.setUint16(at + 12, 0x21, true);
      dv.setUint32(at + 14, f.crc, true); dv.setUint32(at + 18, f.data.length, true); dv.setUint32(at + 22, f.data.length, true);
      dv.setUint16(at + 26, f.name.length, true); dv.setUint16(at + 28, 0, true);
      out.set(f.name, at + 30); out.set(f.data, at + 30 + f.name.length);
      at += 30 + f.name.length + f.data.length;
    });
    const dirStart = at;
    files.forEach((f, i) => {
      dv.setUint32(at, 0x02014b50, true); dv.setUint16(at + 4, 20, true); dv.setUint16(at + 6, 20, true); dv.setUint16(at + 8, 0x0800, true);
      dv.setUint16(at + 10, 0, true); dv.setUint16(at + 12, 0, true); dv.setUint16(at + 14, 0x21, true);
      dv.setUint32(at + 16, f.crc, true); dv.setUint32(at + 20, f.data.length, true); dv.setUint32(at + 24, f.data.length, true);
      dv.setUint16(at + 28, f.name.length, true); dv.setUint32(at + 42, offsets[i], true);
      out.set(f.name, at + 46);
      at += 46 + f.name.length;
    });
    dv.setUint32(at, 0x06054b50, true); dv.setUint16(at + 8, files.length, true); dv.setUint16(at + 10, files.length, true);
    dv.setUint32(at + 12, at - dirStart, true); dv.setUint32(at + 16, dirStart, true);
    return out;
  }
  const api = { build, crc32 };
  globalThis.HTZip = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
