import { randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Readable } from "stream";
import { validateAttachmentMeta } from "@/lib/attachmentLimits";

export {
  MAX_ATTACHMENT_BYTES,
  ALLOWED_ATTACHMENT_MIME,
  ALLOWED_ATTACHMENT_EXTENSIONS,
  isImageMime,
  validateAttachmentMeta as validateAttachmentFile,
} from "@/lib/attachmentLimits";

export type StoredObject = {
  storageKey: string;
  /** App-relative or absolute URL used by clients */
  fileUrl: string;
  fileType: string;
  fileName: string;
  fileSizeBytes: number;
};

function requiredEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing required storage env: ${name}`);
  return v;
}

function storageDriver(): "s3" | "local" {
  const explicit = process.env.STORAGE_DRIVER?.trim().toLowerCase();
  if (explicit === "local") return "local";
  if (explicit === "s3" || explicit === "r2") return "s3";
  if (
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY &&
    process.env.S3_BUCKET &&
    process.env.S3_ENDPOINT
  ) {
    return "s3";
  }
  return "local";
}

function localRoot(): string {
  return path.join(process.cwd(), "uploads");
}

function getS3Client(): S3Client {
  return new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: requiredEnv("S3_ENDPOINT"),
    credentials: {
      accessKeyId: requiredEnv("S3_ACCESS_KEY_ID"),
      secretAccessKey: requiredEnv("S3_SECRET_ACCESS_KEY"),
    },
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
  });
}

export function buildStorageKey(params: {
  companyId: string;
  projectId: string;
  testResultId: string;
  fileName: string;
}): string {
  const safe = validateAttachmentMeta({
    fileName: params.fileName,
    mimeType: "application/octet-stream",
    size: 1,
  });
  const fileName = safe.ok ? safe.fileName : "upload.bin";
  return `${params.companyId}/${params.projectId}/${params.testResultId}/${randomUUID()}-${fileName}`;
}

function publicUrlForKey(storageKey: string): string {
  if (storageDriver() === "local") {
    return `/api/files/${storageKey.split("/").map(encodeURIComponent).join("/")}`;
  }
  const base = process.env.S3_PUBLIC_URL?.replace(/\/$/, "");
  if (base) return `${base}/${storageKey}`;
  return `/api/files/${storageKey.split("/").map(encodeURIComponent).join("/")}`;
}

const LOGO_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const LOGO_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export async function uploadBrandingLogoObject(params: {
  companyId: string;
  fileName: string;
  mimeType: string;
  body: Buffer;
}): Promise<StoredObject> {
  const ext = path.extname(params.fileName).toLowerCase();
  if (!LOGO_MIME.has(params.mimeType) || !LOGO_EXT.has(ext)) {
    throw new Error("Logo must be JPEG, PNG, or WebP");
  }
  if (!params.body.length || params.body.length > MAX_LOGO_BYTES) {
    throw new Error("Logo must be between 1 byte and 2 MB");
  }
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
  const storageKey = `${params.companyId}/branding/${randomUUID()}-${safeName}`;

  if (storageDriver() === "local") {
    const fullPath = path.join(localRoot(), storageKey);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, params.body);
  } else {
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: storageKey,
        Body: params.body,
        ContentType: params.mimeType,
      })
    );
  }

  return {
    storageKey,
    fileUrl: publicUrlForKey(storageKey),
    fileType: params.mimeType,
    fileName: safeName,
    fileSizeBytes: params.body.length,
  };
}

export async function uploadAttachmentObject(params: {
  companyId: string;
  projectId: string;
  testResultId: string;
  fileName: string;
  mimeType: string;
  body: Buffer;
}): Promise<StoredObject> {
  const validated = validateAttachmentMeta({
    fileName: params.fileName,
    mimeType: params.mimeType,
    size: params.body.length,
  });
  if (!validated.ok) throw new Error(validated.error);

  const storageKey = `${params.companyId}/${params.projectId}/${params.testResultId}/${randomUUID()}-${validated.fileName}`;

  if (storageDriver() === "local") {
    const fullPath = path.join(localRoot(), storageKey);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, params.body);
  } else {
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: storageKey,
        Body: params.body,
        ContentType: validated.mimeType,
      })
    );
  }

  return {
    storageKey,
    fileUrl: publicUrlForKey(storageKey),
    fileType: validated.mimeType,
    fileName: validated.fileName,
    fileSizeBytes: params.body.length,
  };
}

export async function deleteAttachmentObject(storageKey: string): Promise<void> {
  if (!storageKey) return;
  if (storageDriver() === "local") {
    const fullPath = path.join(localRoot(), storageKey);
    try {
      await fs.unlink(fullPath);
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "ENOENT") throw err;
    }
    return;
  }
  const client = getS3Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: requiredEnv("S3_BUCKET"),
      Key: storageKey,
    })
  );
}

export async function readAttachmentObject(storageKey: string): Promise<Buffer | null> {
  const normalized = path.normalize(storageKey).replace(/^([/\\])+/, "").replace(/\\/g, "/");
  if (!normalized || normalized.includes("..")) return null;

  if (storageDriver() === "local") {
    const fullPath = path.join(localRoot(), normalized);
    if (!fullPath.startsWith(localRoot())) return null;
    try {
      return await fs.readFile(fullPath);
    } catch {
      return null;
    }
  }

  const client = getS3Client();
  try {
    const out = await client.send(
      new GetObjectCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: normalized,
      })
    );
    if (!out.Body) return null;
    const stream = out.Body as Readable;
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  } catch {
    return null;
  }
}
