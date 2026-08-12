import { useRef, useState } from "react";
import {
  ALLOWED_ATTACHMENT_EXTENSIONS,
  MAX_ATTACHMENT_BYTES,
  isImageMime,
} from "@/lib/attachmentLimits";
import { uploadPendingAttachments } from "@/lib/attachmentsClient";
import { cn } from "@/utils/cn";

export type AttachmentView = {
  id: string;
  fileUrl: string;
  fileType: string;
  fileName: string;
  fileSizeBytes: number;
  uploadedByUserId: string;
  uploadedAt: string | Date;
  uploadedBy: { id: string; name: string } | null;
  isImage: boolean;
};

type Props = {
  testResultId: string;
  attachments: AttachmentView[];
  canUpload: boolean;
  canDelete: (attachment: AttachmentView) => boolean;
  onChanged: () => void | Promise<void>;
};

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const ACCEPT = ".jpg,.jpeg,.png,.webp,.gif,.pdf,image/jpeg,image/png,image/webp,image/gif,application/pdf";

export function AttachmentPanel({
  testResultId,
  attachments,
  canUpload,
  canDelete,
  onChanged,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function clientValidate(file: File): string | null {
    if (file.size > MAX_ATTACHMENT_BYTES) return `${file.name}: exceeds 10 MB limit`;
    const ext = `.${file.name.split(".").pop()?.toLowerCase() || ""}`;
    if (!ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
      return `${file.name}: only images and PDF are allowed`;
    }
    return null;
  }

  async function uploadFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (!files.length) return;
    setError("");
    for (const file of files) {
      const err = clientValidate(file);
      if (err) {
        setError(err);
        return;
      }
    }
    setUploading(true);
    try {
      const form = new FormData();
      for (const file of files) form.append("file", file);
      const res = await fetch(`/api/test-results/${testResultId}/attachments`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error || "Upload failed");
        setUploading(false);
        return;
      }
      await onChanged();
    } catch {
      setError("Upload failed");
    }
    setUploading(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function onDelete(attachment: AttachmentView) {
    if (!confirm(`Delete ${attachment.fileName}?`)) return;
    setDeletingId(attachment.id);
    setError("");
    const res = await fetch(`/api/attachments/${attachment.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    const body = await res.json().catch(() => null);
    setDeletingId(null);
    if (!res.ok) {
      setError(body?.error || "Delete failed");
      return;
    }
    await onChanged();
  }

  return (
    <section className="border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-primary">Photos & lab certificates</h3>
          <p className="mt-0.5 text-xs text-gray-500">Images and PDF only · max 10 MB each</p>
        </div>
        {canUpload && (
          <div>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT}
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void uploadFiles(e.target.files);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-600 disabled:opacity-60"
            >
              {uploading ? "Uploading…" : "Upload files"}
            </button>
          </div>
        )}
      </div>

      {error && (
        <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {!canUpload && (
        <p className="mt-3 text-xs text-gray-500">
          Attachments are locked for approved / locked test results.
        </p>
      )}

      {attachments.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">No attachments yet.</p>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {attachments.map((a) => {
            const image = a.isImage || isImageMime(a.fileType);
            return (
              <li
                key={a.id}
                className="flex flex-col overflow-hidden border border-gray-200 bg-gray-50"
              >
                {image ? (
                  <a href={a.fileUrl} target="_blank" rel="noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={a.fileUrl}
                      alt={a.fileName}
                      className="h-36 w-full object-cover"
                    />
                  </a>
                ) : (
                  <a
                    href={a.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-36 flex-col items-center justify-center gap-2 bg-slate-100 text-slate-600"
                  >
                    <span className="text-3xl font-semibold tracking-tight">PDF</span>
                    <span className="px-3 text-center text-xs">Open / download</span>
                  </a>
                )}
                <div className="flex flex-1 items-start justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900" title={a.fileName}>
                      {a.fileName}
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatBytes(a.fileSizeBytes)}
                      {a.uploadedBy ? ` · ${a.uploadedBy.name}` : ""}
                    </p>
                  </div>
                  {canDelete(a) && (
                    <button
                      type="button"
                      disabled={deletingId === a.id}
                      onClick={() => void onDelete(a)}
                      className={cn(
                        "shrink-0 text-xs text-red-700 hover:underline disabled:opacity-50"
                      )}
                    >
                      {deletingId === a.id ? "…" : "Delete"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Pending files selected on the entry form before the result exists. */
export function PendingAttachmentPicker({
  files,
  onChange,
}: {
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setError(`${file.name}: exceeds 10 MB limit`);
        continue;
      }
      const ext = `.${file.name.split(".").pop()?.toLowerCase() || ""}`;
      if (!ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
        setError(`${file.name}: only images and PDF are allowed`);
        continue;
      }
      next.push(file);
    }
    setError("");
    onChange(next);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-primary">Attachments (optional)</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            Photos / PDF certificates upload after the result is saved · max 10 MB
          </p>
        </div>
        <div>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50"
          >
            Add files
          </button>
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {files.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-gray-700">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2">
              <span className="truncate">
                {f.name}{" "}
                <span className="text-xs text-gray-500">({formatBytes(f.size)})</span>
              </span>
              <button
                type="button"
                className="text-xs text-red-700 hover:underline"
                onClick={() => onChange(files.filter((_, idx) => idx !== i))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export { uploadPendingAttachments } from "@/lib/attachmentsClient";
