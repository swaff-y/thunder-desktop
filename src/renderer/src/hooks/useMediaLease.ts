import { useQuery } from "@tanstack/react-query";
import {
  type MediaLease,
  isShortMediaLease,
  mediaLeaseRefetchMs,
  mediaLeaseRefreshMs,
  resolveMediaLease,
  shouldRetryMediaLease,
} from "@swaff-y/thunder-core/headless";
import { fetchMediaUrl } from "../api/halo";
import { useAuth } from "./useAuth";

async function resolveLease(recordId: string): Promise<MediaLease> {
  const lease = await resolveMediaLease(fetchMediaUrl, recordId);
  if (isShortMediaLease(lease)) {
    const lifetimeS = Math.round((lease.expiresAt - lease.issuedAt) / 1000);
    console.warn(`Media lease for ${recordId} lasts ${lifetimeS} s, under the refresh lead`);
  }
  return lease;
}

export function useMediaLease(recordId: string) {
  const { isAuthenticated } = useAuth();

  return useQuery({
    queryKey: ["media", recordId],
    queryFn: () => resolveLease(recordId),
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
