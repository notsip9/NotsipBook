"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";

export function useOperationsResource<T>(
  path: string | null,
  fallbackMessage: string,
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!path) {
      setData(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      setData(await apiFetch<T>(path));
    } catch (requestError) {
      setError(getUserFacingErrorMessage(requestError, fallbackMessage));
    } finally {
      setLoading(false);
    }
  }, [fallbackMessage, path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    data,
    setData,
    loading,
    error,
    reload,
  };
}
