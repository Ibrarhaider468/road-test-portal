/** Client-side helpers for uploading attachments (no React). */

export async function uploadPendingAttachments(testResultId: string, files: File[]) {
  if (!files.length) return { ok: true as const };
  const form = new FormData();
  for (const file of files) form.append("file", file);
  const res = await fetch(`/api/test-results/${testResultId}/attachments`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) return { ok: false as const, error: body?.error || "Attachment upload failed" };
  return { ok: true as const };
}
