export function base64ToPostgresBytea(value: string): string {
  const bytes = Buffer.from(value, "base64");
  if (bytes.length === 0 || bytes.toString("base64") !== value) {
    throw new Error("Invalid base64 bytea input.");
  }
  return `\\x${bytes.toString("hex")}`;
}

export function postgresByteaToBase64(value: unknown): string {
  if (typeof value !== "string" || !/^\\\\x(?:[0-9a-f]{2})+$/.test(value)) {
    throw new Error("Invalid PostgreSQL bytea output.");
  }
  return Buffer.from(value.slice(2), "hex").toString("base64");
}
