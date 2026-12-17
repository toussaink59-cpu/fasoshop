"use client";

import { useEffect, useState } from "react";

const POLL_INTERVAL_MS = 60_000;

/**
 * Keeps the unread-message badge fresh without polling in background tabs.
 * The interval is shared by buyer navigation and vendor pages.
 */
export default function useUnreadMessages(enabled = true) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setUnread(0);
      return;
    }

    let active = true;
    let inFlight = false;

    async function load() {
      if (!active || document.visibilityState !== "visible" || inFlight) return;
      inFlight = true;

      try {
        const response = await fetch("/api/conversations/unread-count", {
          cache: "no-store",
        });
        if (!response.ok) return;

        const data = await response.json();
        const count = Number(data.unread);
        if (active) setUnread(Number.isFinite(count) ? Math.max(0, count) : 0);
      } catch {
        // A transient network error should not break navigation.
      } finally {
        inFlight = false;
      }
    }

    function refreshWhenVisible() {
      if (document.visibilityState === "visible") void load();
    }

    void load();
    const timer = window.setInterval(refreshWhenVisible, POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [enabled]);

  return unread;
}
