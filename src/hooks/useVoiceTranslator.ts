const warmUpServer = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      isWarmingRef.current = false;
      setStatus("offline");
      return;
    }

    isWarmingRef.current = true;
    setStatus("warming");

    try {
      const warmupInit: RequestInit = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ warmup: true }),
        cache: "no-store",
        signal: AbortSignal.timeout(7000),
      };

      await Promise.all([
        fetch("/api/translate", warmupInit),
        fetch("/api/translate-image", warmupInit),
      ]);
    } catch {
      // Tetap buka kunci setelah timeout agar pengguna tidak terjebak jika sinyal lambat
    } finally {
      isWarmingRef.current = false;
      if (!isUnmountedRef.current) {
        setStatus((curr) =>
          navigator.onLine === false
            ? "offline"
            : curr === "warming"
              ? "ready"
              : curr,
        );
      }
    }
  }, []);
