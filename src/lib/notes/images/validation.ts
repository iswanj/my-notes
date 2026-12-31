export const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function getMaxImageBytes(): number {
  const raw = process.env.NOTES_MAX_IMAGE_BYTES;
  if (!raw) {
    return 5_242_880;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5_242_880;
}

export type ImageValidationResult =
  | { ok: true; mime: string }
  | { ok: false; error: string };

export function validateImageUpload(
  file: { type: string; size: number },
): ImageValidationResult {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(mime)) {
    return {
      ok: false,
      error: "Unsupported image type. Use JPEG, PNG, WebP, or GIF.",
    };
  }
  const maxBytes = getMaxImageBytes();
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `Image exceeds maximum size of ${maxBytes} bytes.`,
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: "Empty file." };
  }
  return { ok: true, mime };
}