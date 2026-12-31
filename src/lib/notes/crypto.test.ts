import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  decryptNotePayload,
  encryptNotePayload,
} from "./crypto-core";

const TEST_KEY_V1 = Buffer.alloc(32, 7).toString("base64");

describe("note crypto", () => {
  it("round-trips envelope payload", () => {
    process.env.NOTES_ENCRYPTION_KEY_V1 = TEST_KEY_V1;
    process.env.NOTES_ENCRYPTION_ACTIVE_KEY_VERSION = "1";

    const payload = {
      markdown: "# Hello\n\nworld",
      blocksJson: '[{"type":"paragraph"}]',
      imageIds: ["img-1"],
    };
    const encrypted = encryptNotePayload(payload, 1);
    const decrypted = decryptNotePayload({
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      key_version: encrypted.keyVersion,
    });
    assert.deepEqual(decrypted, payload);
  });
});