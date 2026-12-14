import { type Bucket, Storage } from "@google-cloud/storage";
import { Inject, Injectable } from "@nestjs/common";
import { APP_CONFIG, type AppConfig } from "../../config/env.js";

const DEFAULT_EXPIRY_SECONDS = 15 * 60;
// V4 signed URLs are valid for at most 7 days.
const MAX_EXPIRY_SECONDS = 7 * 24 * 60 * 60;

/**
 * Signed URLs for FIREBASE_STORAGE_BUCKET. Clients never touch the bucket directly
 * (infra/storage.rules denies all); they upload and download through these short-lived
 * URLs. Signing needs a service account identity: see docs/architecture/google-cloud.md.
 */
@Injectable()
export class CloudStorageService {
  private readonly bucket: Bucket;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.bucket = new Storage({ projectId: config.GCP_PROJECT_ID }).bucket(
      config.FIREBASE_STORAGE_BUCKET,
    );
  }

  /**
   * A URL the client PUTs the file to, with exactly this Content-Type header. With
   * `maxBytes`, the client must also send `x-goog-content-length-range: 0,<maxBytes>`,
   * and Cloud Storage rejects larger uploads.
   */
  async createUploadUrl(
    path: string,
    contentType: string,
    {
      expiresInSeconds = DEFAULT_EXPIRY_SECONDS,
      maxBytes,
    }: { expiresInSeconds?: number; maxBytes?: number } = {},
  ): Promise<string> {
    const [url] = await this.bucket.file(path).getSignedUrl({
      version: "v4",
      action: "write",
      contentType,
      expires: expiresAt(expiresInSeconds),
      ...(maxBytes !== undefined && {
        extensionHeaders: {
          "x-goog-content-length-range": `0,${String(maxBytes)}`,
        },
      }),
    });
    return url;
  }

  /** Size and type of an uploaded object, or null if it doesn't exist. */
  async getMetadata(
    path: string,
  ): Promise<{ sizeBytes: number; contentType: string | null } | null> {
    const file = this.bucket.file(path);
    const [exists] = await file.exists();
    if (!exists) return null;
    const [metadata] = await file.getMetadata();
    return {
      sizeBytes: Number(metadata.size ?? 0),
      contentType: metadata.contentType ?? null,
    };
  }

  /** A URL the client GETs the file from. */
  async createDownloadUrl(
    path: string,
    expiresInSeconds = DEFAULT_EXPIRY_SECONDS,
  ): Promise<string> {
    const [url] = await this.bucket.file(path).getSignedUrl({
      version: "v4",
      action: "read",
      expires: expiresAt(expiresInSeconds),
    });
    return url;
  }
}

function expiresAt(seconds: number): number {
  if (
    !Number.isInteger(seconds) ||
    seconds < 1 ||
    seconds > MAX_EXPIRY_SECONDS
  ) {
    throw new Error(
      `Signed URL expiry must be 1 to ${String(MAX_EXPIRY_SECONDS)} seconds`,
    );
  }
  return Date.now() + seconds * 1000;
}
