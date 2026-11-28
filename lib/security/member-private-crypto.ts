import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const PURPOSE = "metatya:sports-member-private:v1";

export type MemberPrivatePayload = {
  phone: string | null;
  birth_date: string | null;
};

export type EncryptedMemberPrivate = {
  encrypted_payload: string;
  nonce: string;
  auth_tag: string;
  key_version: number;
  encryption_algorithm: "AES-256-GCM";
};

function readKey(version: number): Buffer {
  if (!Number.isSafeInteger(version) || version < 1 || version > 32767) {
    throw new Error("Member-private encryption key version is invalid.");
  }
  const encoded = process.env[`SPORTS_MEMBER_PRIVATE_KEY_V${version}`]?.trim();
  if (!encoded) throw new Error("Member-private encryption key is not configured.");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== KEY_BYTES || key.toString("base64") !== encoded) {
    throw new Error("Member-private encryption key configuration is invalid.");
  }
  return key;
}

function associatedData(tenantId: string, memberId: string): Buffer {
  if (!tenantId || !memberId) throw new Error("Tenant and member identifiers are required.");
  return Buffer.from(`${PURPOSE}:${tenantId.toLowerCase()}:${memberId.toLowerCase()}`, "utf8");
}

function validatePayload(value: unknown): asserts value is MemberPrivatePayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Member-private payload is invalid.");
  }
  const candidate = value as Record<string, unknown>;
  if (
    !(candidate.phone === null || typeof candidate.phone === "string") ||
    !(candidate.birth_date === null || typeof candidate.birth_date === "string") ||
    Object.keys(candidate).some((key) => key !== "phone" && key !== "birth_date")
  ) throw new Error("Member-private payload is invalid.");
}

function activeKeyVersion(): number {
  const raw = process.env.SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION?.trim();
  const version = raw ? Number(raw) : NaN;
  if (!Number.isSafeInteger(version) || version < 1 || version > 32767) {
    throw new Error("Active member-private encryption key version is not configured.");
  }
  return version;
}

export function encryptMemberPrivate(
  payload: MemberPrivatePayload,
  tenantId: string,
  memberId: string,
): EncryptedMemberPrivate {
  validatePayload(payload);
  const keyVersion = activeKeyVersion();
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, readKey(keyVersion), nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(associatedData(tenantId, memberId));
  const plaintext = Buffer.from(JSON.stringify({
    phone: payload.phone,
    birth_date: payload.birth_date,
  }), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    encrypted_payload: encrypted.toString("base64"),
    nonce: nonce.toString("base64"),
    auth_tag: cipher.getAuthTag().toString("base64"),
    key_version: keyVersion,
    encryption_algorithm: "AES-256-GCM",
  };
}

export function decryptMemberPrivate(
  envelope: EncryptedMemberPrivate,
  tenantId: string,
  memberId: string,
): MemberPrivatePayload {
  if (!envelope || envelope.encryption_algorithm !== "AES-256-GCM") {
    throw new Error("Member-private encrypted envelope is invalid.");
  }
  try {
    const key = readKey(envelope.key_version);
    const nonce = Buffer.from(envelope.nonce, "base64");
    const authTag = Buffer.from(envelope.auth_tag, "base64");
    const ciphertext = Buffer.from(envelope.encrypted_payload, "base64");
    if (
      nonce.length !== NONCE_BYTES || authTag.length !== TAG_BYTES ||
      nonce.toString("base64") !== envelope.nonce ||
      authTag.toString("base64") !== envelope.auth_tag ||
      ciphertext.toString("base64") !== envelope.encrypted_payload
    ) throw new Error("Invalid encrypted envelope encoding.");

    const decipher = createDecipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES });
    decipher.setAAD(associatedData(tenantId, memberId));
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const parsed: unknown = JSON.parse(plaintext);
    validatePayload(parsed);
    return { phone: parsed.phone, birth_date: parsed.birth_date };
  } catch {
    throw new Error("Member-private data could not be authenticated or decrypted.");
  }
}
