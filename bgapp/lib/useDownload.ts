"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type DownloadState = "idle" | "busy" | "error";

/** The filename a response asks for (Content-Disposition), if any. */
function filenameOf(res: Response): string | null {
  const cd = res.headers.get("Content-Disposition") ?? "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  if (encoded) return decodeURIComponent(encoded[1]);
  return /filename="?([^";]+)"?/i.exec(cd)?.[1] ?? null;
}

/**
 * Every file the app hands over goes through here (the report image, the
 * collection CSV): the request can be cancelled, and is when the page goes
 * away; a failure is reported instead of swallowed; the file keeps its name.
 *
 * A fetch, not a bare <a download>: with that the browser shows nothing while
 * the server prepares the file (seconds, for a report or an export) and has
 * nothing to cancel until it answers.
 */
export function useDownload() {
  const [state, setState] = useState<DownloadState>("idle");
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  /** `name` wins over the server's Content-Disposition, which wins over the URL. */
  const start = useCallback(async (url: string, name?: string) => {
    current.current?.abort();
    const ctrl = new AbortController();
    current.current = ctrl;
    setState("busy");
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const href = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = href;
      a.download = name ?? filenameOf(res) ?? (new URL(url, location.href).pathname.split("/").pop() || "download");
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Not revoked in the same tick: some browsers (Safari) drop a download
      // whose URL is revoked while it starts. FileSaver.js waits 40s too.
      setTimeout(() => URL.revokeObjectURL(href), 60_000);
      if (current.current === ctrl) setState("idle");
    } catch {
      // Cancelled (by the user, by leaving, by a newer download): not an error.
      if (current.current === ctrl) setState(ctrl.signal.aborted ? "idle" : "error");
    } finally {
      if (current.current === ctrl) current.current = null;
    }
  }, []);

  const cancel = useCallback(() => current.current?.abort(), []);

  return { state, start, cancel };
}
