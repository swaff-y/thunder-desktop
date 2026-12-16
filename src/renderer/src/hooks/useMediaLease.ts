import { useQuery } from "@tanstack/react-query";
import {
  mediaLeaseRefetchMs,
  mediaLeaseRefreshMs,
  resolveMediaLease,
  shouldRetryMediaLease,
} from "@swaff-y/thunder-core/headless";
import { fetchMediaUrl } from "../api/halo";
import { useAuth } from "./useAuth";

export function useMediaLease(recordId: string) {
  const { isAuthenticated } = useAuth();

  return useQuery({
    queryKey: ["media", recordId],
    queryFn: () => resolveMediaLease(fetchMediaUrl, recordId),
    staleTime: (query) => mediaLeaseRefreshMs(query.state.data, Date.now()),
    refetchInterval: (query) =>
      mediaLeaseRefetchMs(query.state.data, query.state.error, Date.now()),
    refetchIntervalInBackground: true,
    retry: shouldRetryMediaLease,
    enabled: isAuthenticated && !!recordId,
    // A lease nobody watches may expire before the next mount reads it.
    gcTime: 0,
    meta: { persist: false },
  });
}
