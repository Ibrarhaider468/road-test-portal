import type { SessionUser } from "@/lib/auth";
import { isRecordLocked } from "@/lib/review";

export function canUploadAttachment(
  user: SessionUser,
  result: { locked: boolean; status: string; enteredByUserId: string }
): boolean {
  if (isRecordLocked(result.status, result.locked)) return false;
  return (
    user.role === "ADMIN" ||
    user.role === "SITE_ENGINEER" ||
    user.role === "LAB_TECHNICIAN" ||
    user.role === "PROJECT_MANAGER"
  );
}

/** Uploader, Admin, or Site Engineer — and only while unlocked. */
export function canDeleteAttachment(
  user: SessionUser,
  attachment: { uploadedByUserId: string },
  result: { locked: boolean; status: string }
): { ok: true } | { ok: false; error: string } {
  if (isRecordLocked(result.status, result.locked) || result.status === "APPROVED") {
    return {
      ok: false,
      error: "Attachments cannot be deleted after the test result is approved or locked",
    };
  }
  const allowed =
    user.id === attachment.uploadedByUserId ||
    user.role === "ADMIN" ||
    user.role === "SITE_ENGINEER";
  if (!allowed) {
    return { ok: false, error: "Only the uploader, an Admin, or a Site Engineer can delete attachments" };
  }
  return { ok: true };
}

export function serializeAttachment(a: {
  id: string;
  fileUrl: string;
  fileType: string;
  fileName: string;
  fileSizeBytes: number;
  uploadedByUserId: string;
  uploadedAt: Date;
  uploadedBy?: { id: string; name: string } | null;
}) {
  return {
    id: a.id,
    fileUrl: a.fileUrl,
    fileType: a.fileType,
    fileName: a.fileName,
    fileSizeBytes: a.fileSizeBytes,
    uploadedByUserId: a.uploadedByUserId,
    uploadedAt: a.uploadedAt,
    uploadedBy: a.uploadedBy ?? null,
    isImage: a.fileType.startsWith("image/"),
  };
}
