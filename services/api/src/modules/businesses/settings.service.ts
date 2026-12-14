import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  type BusinessResource,
  type LogoUploadRequest,
  type LogoUploadResponse,
  LogoContentTypeSchema,
  MAX_LOGO_BYTES,
  paths,
} from "@stellaros/types";
import { createId } from "@stellaros/utils";
import type { Firestore } from "firebase-admin/firestore";
import type { BusinessContext } from "../../common/auth/auth-context.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";
import { CloudStorageService } from "../gcp/cloud-storage.service.js";
import { BusinessesService, toResource } from "./businesses.service.js";

const UPLOAD_EXPIRY_SECONDS = 10 * 60;
const EXTENSIONS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/svg+xml": "svg",
} as const;

const logoPrefix = (businessId: string) =>
  `${paths.business(businessId)}/logo/`;

/** Logo upload through a signed URL (docs/api/api-spec.md, Settings). */
@Injectable()
export class SettingsService {
  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(CloudStorageService) private readonly storage: CloudStorageService,
    @Inject(BusinessesService) private readonly businesses: BusinessesService,
  ) {}

  /** Step 1: a signed PUT URL for a new logo object. Nothing changes until step 2. */
  async createLogoUpload(
    context: BusinessContext,
    input: LogoUploadRequest,
  ): Promise<LogoUploadResponse> {
    if (input.sizeBytes > MAX_LOGO_BYTES) throw fileTooLarge();

    const path = `${logoPrefix(context.id)}${createId()}.${EXTENSIONS[input.contentType]}`;
    const uploadUrl = await this.storage.createUploadUrl(
      path,
      input.contentType,
      { expiresInSeconds: UPLOAD_EXPIRY_SECONDS, maxBytes: MAX_LOGO_BYTES },
    );
    return {
      uploadUrl,
      headers: {
        "Content-Type": input.contentType,
        "x-goog-content-length-range": `0,${String(MAX_LOGO_BYTES)}`,
      },
      path,
      expiresAt: new Date(
        Date.now() + UPLOAD_EXPIRY_SECONDS * 1000,
      ).toISOString(),
    };
  }

  /** Step 2, after the upload: checks the object and points the business at it. */
  async setLogo(
    context: BusinessContext,
    path: string,
  ): Promise<BusinessResource> {
    // Only objects issued by createLogoUpload for this business.
    const ownPath = new RegExp(
      `^${escapeRegExp(logoPrefix(context.id))}[A-Za-z0-9_-]{20}\\.(png|jpg|svg)$`,
    );
    if (!ownPath.test(path)) throw uploadNotFound();
    const metadata = await this.storage.getMetadata(path);
    if (metadata === null) throw uploadNotFound();
    if (metadata.sizeBytes > MAX_LOGO_BYTES) throw fileTooLarge();
    if (!LogoContentTypeSchema.safeParse(metadata.contentType).success) {
      throw new BadRequestException({
        code: "UNSUPPORTED_TYPE",
        message: "Logos must be PNG, JPEG or SVG images",
      });
    }

    const business = await this.businesses.read(context.id);
    const updatedAt = new Date();
    await this.db
      .doc(paths.business(context.id))
      .update({ logoPath: path, updatedAt });
    return toResource(context.id, { ...business, logoPath: path, updatedAt });
  }
}

function fileTooLarge(): BadRequestException {
  return new BadRequestException({
    code: "FILE_TOO_LARGE",
    message: "Logos can be at most 1 MB",
  });
}

function uploadNotFound(): NotFoundException {
  return new NotFoundException({
    code: "UPLOAD_NOT_FOUND",
    message: "Upload the file first, then save it",
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
