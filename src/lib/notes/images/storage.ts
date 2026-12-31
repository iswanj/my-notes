import "server-only";

import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export type StoredImage = {
  storageKey: string;
};

export interface ImageStorage {
  put(
    key: string,
    body: Buffer,
    mime: string,
  ): Promise<StoredImage>;
  get(key: string): Promise<{ body: Buffer; mime: string } | null>;
  delete(key: string): Promise<void>;
}

function localUploadDir(): string {
  return process.env.NOTES_LOCAL_UPLOAD_DIR ?? ".data/uploads";
}

export class LocalImageStorage implements ImageStorage {
  async put(key: string, body: Buffer): Promise<StoredImage> {
    const path = join(
      /* turbopackIgnore: true */ process.cwd(),
      localUploadDir(),
      key,
    );
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
    return { storageKey: key };
  }

  async get(key: string): Promise<{ body: Buffer; mime: string } | null> {
    try {
      const path = join(
      /* turbopackIgnore: true */ process.cwd(),
      localUploadDir(),
      key,
    );
      const body = await readFile(path);
      return { body, mime: "application/octet-stream" };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      const path = join(
      /* turbopackIgnore: true */ process.cwd(),
      localUploadDir(),
      key,
    );
      await unlink(path);
    } catch {
      // best-effort
    }
  }
}

export class S3ImageStorage implements ImageStorage {
  private client: S3Client;
  private bucket: string;

  constructor() {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) {
      throw new Error("S3_BUCKET is required when NOTES_IMAGE_STORAGE=s3");
    }
    this.bucket = bucket;
    this.client = new S3Client({
      region: process.env.S3_REGION ?? "auto",
      endpoint: process.env.S3_ENDPOINT,
      credentials:
        process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: process.env.S3_ACCESS_KEY_ID,
              secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }

  async put(key: string, body: Buffer, mime: string): Promise<StoredImage> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: mime,
      }),
    );
    return { storageKey: key };
  }

  async get(key: string): Promise<{ body: Buffer; mime: string } | null> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      const bytes = await response.Body?.transformToByteArray();
      if (!bytes) {
        return null;
      }
      return {
        body: Buffer.from(bytes),
        mime: response.ContentType ?? "application/octet-stream",
      };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      );
    } catch {
      // best-effort
    }
  }
}

let storage: ImageStorage | null = null;

export function getImageStorage(): ImageStorage {
  if (storage) {
    return storage;
  }
  const mode = process.env.NOTES_IMAGE_STORAGE ?? "local";
  storage = mode === "s3" ? new S3ImageStorage() : new LocalImageStorage();
  return storage;
}

export function buildStorageKey(
  userId: string,
  noteId: string,
  imageId: string,
  extension: string,
): string {
  const safeExt = extension.replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
  return `${userId}/${noteId}/${imageId}.${safeExt}`;
}