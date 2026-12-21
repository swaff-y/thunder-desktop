import { useQuery } from "@tanstack/react-query";
import {
  type MediaLease,
  mediaLeaseRefetchMs,
  mediaLeaseRefreshMs,
  resolveMediaLease,
  shouldRetryMediaLease,
} from "@swaff-y/thunder-core/headless";
import { fetchMediaUrl } from "../api/halo";
import { useAuth } from "./useAuth";

// Mirrors thunder-core's refresh lead, which it does not export: a lease
// shorter than this is shorter than the window thunder-core refreshes in.
const SHORT_LEASE_MS = 60_000;

async function resolveLease(recordId: string): Promise<MediaLease> {
  const lease = await resolveMediaLease(fetchMediaUrl, recordId);
  const lifetimeMs = lease.expiresAt - lease.issuedAt;
  if (lifetimeMs < SHORT_LEASE_MS) {
    console.warn(
      `Media lease for ${recordId} lasts ${Math.round(lifetimeMs / 1000)} s, under the ${SHORT_LEASE_MS / 1000} s refresh lead`
    );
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
