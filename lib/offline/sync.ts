import { uploadPendingAttachments } from "@/lib/attachmentsClient";
import {
  deleteSubmission,
  getNextPendingSubmission,
  listSubmissions,
  updateSubmission,
  type QueuedTestSubmission,
} from "@/lib/offline/db";

export type SyncProgress = {
  syncing: boolean;
  lastResult: "ok" | "error" | "idle" | "conflict";
  message: string | null;
};

function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

function conflictMessage(status: number, serverError: string | null, item: QueuedTestSubmission) {
  if (status === 404) {
    if (/project/i.test(serverError || "")) {
      return `Project no longer available (“${item.projectLabel}”). Remove this queued entry or pick another project after reconnecting.`;
    }
    if (/test type/i.test(serverError || "")) {
      return `Test type “${item.clientPreview.testTypeName}” was deleted or changed while you were offline. Update the form online and resubmit.`;
    }
    return serverError || "This submission conflicts with server data (not found).";
  }
  if (status === 400 && /supersedes|rejected/i.test(serverError || "")) {
    return serverError || "Resubmission target is no longer valid.";
  }
  return serverError || `Server rejected the submission (${status}).`;
}

async function syncOne(item: QueuedTestSubmission): Promise<{
  ok: boolean;
  conflict?: boolean;
  error?: string;
}> {
  await updateSubmission(item.id, { status: "syncing", lastError: null });

  try {
    let serverResultId = item.serverResultId;

    if (!serverResultId) {
      const res = await fetch(`/api/projects/${item.projectId}/test-results`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
      });
      const body = await res.json().catch(() => null);
      const createdId = body?.data?.result?.id as string | undefined;
      if (!res.ok || !createdId) {
        const msg = conflictMessage(
          res.status,
          body?.error || (!createdId ? "Unexpected server response while syncing" : null),
          item
        );
        const conflict = res.status === 404 || res.status === 409;
        await updateSubmission(item.id, {
          status: conflict ? "conflict" : "failed",
          lastError: msg,
          attempts: item.attempts + 1,
        });
        return { ok: false, conflict, error: msg };
      }
      serverResultId = createdId;
      await updateSubmission(item.id, { serverResultId, attempts: item.attempts + 1 });
    }

    if (item.attachments.length > 0 && serverResultId) {
      const files = item.attachments.map(
        (a) => new File([a.blob], a.name, { type: a.type || "application/octet-stream" })
      );
      const uploaded = await uploadPendingAttachments(serverResultId, files);
      if (!uploaded.ok) {
        const msg = `Result synced, but attachments failed: ${uploaded.error}. Open the result online to retry uploads.`;
        // Keep as failed so we can retry attachments; serverResultId preserved
        await updateSubmission(item.id, {
          status: "failed",
          lastError: msg,
          serverResultId,
          attempts: item.attempts + 1,
        });
        return { ok: false, error: msg };
      }
    }

    await deleteSubmission(item.id);
    return { ok: true };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Network error while syncing. Will retry when connectivity improves.";
    await updateSubmission(item.id, {
      status: "failed",
      lastError: msg,
      attempts: item.attempts + 1,
    });
    return { ok: false, error: msg };
  }
}

let syncLock: Promise<SyncProgress> | null = null;

/** Drain the offline queue FIFO. Safe to call often — serialized. */
export async function processOfflineQueue(
  onItem?: (item: QueuedTestSubmission) => void
): Promise<SyncProgress> {
  if (!isOnline()) {
    return { syncing: false, lastResult: "idle", message: "Offline — queue paused" };
  }
  if (syncLock) return syncLock;

  syncLock = (async () => {
    let lastConflict: string | null = null;
    let synced = 0;
    try {
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const next = await getNextPendingSubmission();
        if (!next) break;
        if (!isOnline()) {
          return {
            syncing: false,
            lastResult: "error",
            message: "Went offline during sync",
          };
        }
        onItem?.(next);
        const result = await syncOne(next);
        if (result.ok) {
          synced += 1;
          continue;
        }
        if (result.conflict) {
          lastConflict = result.error || "Conflict";
          // Skip conflict item and continue with others
          continue;
        }
        // Transient failure — stop to avoid tight loop; leave item as failed for retry
        return {
          syncing: false,
          lastResult: "error",
          message: result.error || "Sync failed",
        };
      }

      const remaining = await listSubmissions();
      const conflicts = remaining.filter((s) => s.status === "conflict");
      if (conflicts.length > 0) {
        return {
          syncing: false,
          lastResult: "conflict",
          message: lastConflict || `${conflicts.length} item(s) need attention`,
        };
      }
      return {
        syncing: false,
        lastResult: "ok",
        message: synced > 0 ? `Synced ${synced} queued submission(s)` : null,
      };
    } finally {
      syncLock = null;
    }
  })();

  return syncLock;
}

export async function filesToQueuedAttachments(files: File[]) {
  return files.map((f) => ({
    name: f.name,
    type: f.type,
    size: f.size,
    blob: f,
  }));
}
