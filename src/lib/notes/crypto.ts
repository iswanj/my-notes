import "server-only";

export {
  assertEncryptionConfigured,
  decryptNotePayload,
  encryptNotePayload,
  getActiveKeyVersion,
  type EncryptedEnvelope,
  type NoteEnvelopePayload,
} from "./crypto-core";

// Future: Turso BYOK migration should decrypt with app keys and re-encrypt or
// store plaintext under Turso-managed keys — never nest app ciphertext inside BYOK.