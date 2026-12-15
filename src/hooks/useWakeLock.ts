import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Keeps the smartphone screen awake using the Screen Wake Lock API,
 * automatically re-acquiring the lock if the user switches back to the tab.
 */
export function useWakeLock() {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const desiredRef = useRef(false);
  const [isActive, setIsActive] = useState(false);

  const acquire = useCallback(async () => {
    desiredRef.current = true;
    if (typeof navigator === "undefined" || !("wakeLock" in navigator) || !navigator.wakeLock?.request) {
      return;
    }
    if (sentinelRef.current && !sentinelRef.current.released) return;

    try {
      const sentinel = await navigator.wakeLock.request("screen");
      sentinelRef.current = sentinel;
      setIsActive(true);
      sentinel.addEventListener("release", () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
        }
        setIsActive(false);
      });
    } catch {
      // Silently ignore when battery saver or browser policy blocks wake lock
      setIsActive(false);
    }
  }, []);

  const release = useCallback(async () => {
    desiredRef.current = false;
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // ignore
      }
    }
    setIsActive(false);
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && desiredRef.current) {
        void acquire();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void release();
    };
  }, [acquire, release]);

  return {
    isWakeLockActive: isActive,
    requestWakeLock: acquire,
    releaseWakeLock: release,
  };
}
