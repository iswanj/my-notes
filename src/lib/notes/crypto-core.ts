import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** AES-256-GCM layout: ciphertext column = encrypted plaintext || 16-byte auth tag */
const GCM_IV_LENGTH = 12;
const GCM_TAG_LENGTH = 16;

export type NoteEnvelopePayload = {
  markdown: string;
  blocksJson?: string;
  imageIds?: string[];
};

export type EncryptedEnvelope = {
  ciphertext: Uint8Array;
  iv: Uint8Array;
  keyVersion: number;
};

function getEncryptionKey(version: number): Buffer {
  const envKey = process.env[`NOTES_ENCRYPTION_KEY_V${version}`];
  if (!envKey) {
    throw new Error(
      `Missing NOTES_ENCRYPTION_KEY_V${version} for key version ${version}`,
    );
  }
  const key = Buffer.from(envKey, "base64");
  if (key.length !== 32) {
    throw new Error(
      `NOTES_ENCRYPTION_KEY_V${version} must decode to 32 bytes (AES-256)`,
    );
  }
  return key;
}

export function getActiveKeyVersion(): number {
  const raw = process.env.NOTES_ENCRYPTION_ACTIVE_KEY_VERSION ?? "1";
  const version = Number.parseInt(raw, 10);
  if (!Number.isFinite(version) || version < 1) {
    throw new Error("Invalid NOTES_ENCRYPTION_ACTIVE_KEY_VERSION");
  }
  return version;
}

export function assertEncryptionConfigured(): void {
  if (!process.env.TURSO_DATABASE_URL) {
    return;
  }
  const version = getActiveKeyVersion();
  getEncryptionKey(version);
}

export function encryptNotePayload(
  payload: NoteEnvelopePayload,
  keyVersion: number = getActiveKeyVersion(),
): EncryptedEnvelope {
  const key = getEncryptionKey(keyVersion);
  const iv = randomBytes(GCM_IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const ciphertext = Buffer.concat([encrypted, tag]);
  return {
    ciphertext: new Uint8Array(ciphertext),
    iv: new Uint8Array(iv),
    keyVersion,
  };
}

export function decryptNotePayload(row: {
  ciphertext: Uint8Array | ArrayBuffer;
  iv: Uint8Array | ArrayBuffer;
  key_version: number;
}): NoteEnvelopePayload {
  const key = getEncryptionKey(row.key_version);
  const iv = Buffer.from(new Uint8Array(row.iv));
  const data = Buffer.from(new Uint8Array(row.ciphertext));
  if (data.length < GCM_TAG_LENGTH) {
    throw new Error("Invalid ciphertext: too short");
  }
  const tag = data.subarray(data.length - GCM_TAG_LENGTH);
  const encrypted = data.subarray(0, data.length - GCM_TAG_LENGTH);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8")) as NoteEnvelopePayload;
}