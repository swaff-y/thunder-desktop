import { useQuery } from "@tanstack/react-query";
import { fetchNationalities } from "../api/halo";
import { useAuth } from "./useAuth";

/** The ISO 3166 set changes about never. */
const A_DAY = 24 * 60 * 60 * 1000;

/** TD-128: the options behind the nationality picker, as web-thunder's hook. */
export function useNationalities(enabled = true) {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: ["nationalities"],
    queryFn: fetchNationalities,
    staleTime: A_DAY,
    gcTime: A_DAY,
    enabled: enabled && isAuthenticated,
  });
}
