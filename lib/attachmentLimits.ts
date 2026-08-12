/** Shared attachment limits — safe for client and server bundles. */

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_ATTACHMENT_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
]);

export const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".pdf",
]);

export function isImageMime(mime: string): boolean {
  return mime.startsWith("image/");
}

export function extensionOf(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  if (idx < 0) return "";
  return fileName.slice(idx).toLowerCase();
}

export function validateAttachmentMeta(params: {
  fileName: string;
  mimeType: string;
  size: number;
}): { ok: true; fileName: string; mimeType: string } | { ok: false; error: string } {
  if (!params.size || params.size <= 0) {
    return { ok: false, error: "Empty file" };
  }
  if (params.size > MAX_ATTACHMENT_BYTES) {
    return { ok: false, error: "File exceeds the 10 MB limit" };
  }
  const fileName =
    params.fileName.replace(/^.*[\\/]/, "").replace(/[^\w.\-()+ ]+/g, "_").slice(0, 120) ||
    "upload.bin";
  const ext = extensionOf(fileName);
  if (!ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
    return { ok: false, error: "Only images (JPG, PNG, WebP, GIF) and PDF files are allowed" };
  }
  let resolved = (params.mimeType || "").toLowerCase();
  if (!ALLOWED_ATTACHMENT_MIME.has(resolved)) {
    if (ext === ".pdf") resolved = "application/pdf";
    else if (ext === ".png") resolved = "image/png";
    else if (ext === ".webp") resolved = "image/webp";
    else if (ext === ".gif") resolved = "image/gif";
    else if (ext === ".jpg" || ext === ".jpeg") resolved = "image/jpeg";
    else {
      return { ok: false, error: "Only images (JPG, PNG, WebP, GIF) and PDF files are allowed" };
    }
  }
  return { ok: true, fileName, mimeType: resolved };
}
