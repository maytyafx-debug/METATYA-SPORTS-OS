const signatures: Record<string, (bytes: Uint8Array) => boolean> = {
  "image/jpeg": (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  "image/webp": (b) => b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP",
  "image/avif": (b) => b.length >= 12 && ascii(b, 4, 4) === "ftyp" && ["avif", "avis"].includes(ascii(b, 8, 4)),
  "application/pdf": (b) => b.length >= 5 && ascii(b, 0, 5) === "%PDF-",
};

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let value = "";
  for (let i = offset; i < offset + length; i += 1) value += String.fromCharCode(bytes[i]);
  return value;
}

export function hasExpectedHallOfFameFileSignature(
  bytes: Uint8Array,
  mimeType: string,
): boolean {
  return signatures[mimeType]?.(bytes) ?? false;
}
