import axios from "axios";
import client, { getAuthHeaders, getCachedCreds } from "./client";
import type {
  ActorGender,
  PaginatedResponse,
  CategoryItem,
  ContentRecord,
  EntityDetail,
  LoginResponse,
  RecordPatchBody,
  StatsEntityType,
  StatsGranularity,
  StatsEventType,
  TopEntitiesData,
  PlatformData,
  TrendingData,
  SummaryData,
  TimelineData,
  CtrData,
} from "../types";
import { API_URL } from "../config/env";
import { HALO_APP } from "../../../shared/halo-app";

interface PaginationParams {
  lastEvaluatedKey?: string | null;
  limit?: number;
  filter?: string;
  gender?: ActorGender | null;
}

export function buildListUrl(
  basePath: string,
  { lastEvaluatedKey, limit = 50, filter, gender }: PaginationParams
): string {
  const params = new URLSearchParams({ limit: String(limit) });
  if (lastEvaluatedKey) params.set("start_key", lastEvaluatedKey);
  const trimmed = filter?.trim();
  if (trimmed) params.set("filter", trimmed);
  // Only `/v1/actor` takes `gender`; this helper cannot tell which path it is
  // building, so the caller gates it on `config.genderFilterable`.
  if (gender === "male" || gender === "female") params.set("gender", gender);
  return `${basePath}?${params}`;
}

// Category list fetchers
export function fetchActors(params: PaginationParams) {
  return client
    .get<PaginatedResponse<CategoryItem>>(buildListUrl("v1/actor", params))
    .then((r) => r.data);
}

export function fetchSeries(params: PaginationParams) {
  return client
    .get<PaginatedResponse<CategoryItem>>(buildListUrl("v1/series", params))
    .then((r) => r.data);
}

export function fetchMovies(params: PaginationParams) {
  return client
    .get<PaginatedResponse<CategoryItem>>(buildListUrl("v1/movie", params))
    .then((r) => r.data);
}

export function fetchWebscenes(params: PaginationParams) {
  return client
    .get<PaginatedResponse<CategoryItem>>(buildListUrl("v1/webscene", params))
    .then((r) => r.data);
}

export function fetchFranchises(params: PaginationParams) {
  return client
    .get<PaginatedResponse<CategoryItem>>(buildListUrl("v1/franchise", params))
    .then((r) => r.data);
}

export function fetchTags(params: PaginationParams) {
  return client
    .get<PaginatedResponse<CategoryItem>>(buildListUrl("v1/tag", params))
    .then((r) => r.data);
}

// Category record fetchers
export function fetchActorRecords(
  actorId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<ContentRecord>>(
      buildListUrl(`v1/actor/${actorId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => r.data);
}

export function fetchSeriesRecords(
  seriesId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<ContentRecord>>(
      buildListUrl(`v1/series/${seriesId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => r.data);
}

export function fetchMovieRecords(
  movieId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<ContentRecord>>(
      buildListUrl(`v1/movie/${movieId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => r.data);
}

export function fetchWebsceneRecords(
  websceneId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<ContentRecord>>(
      buildListUrl(`v1/webscene/${encodeURIComponent(websceneId)}/records`, {
        ...params,
        limit: params.limit ?? 50,
      })
    )
    .then((r) => r.data);
}

export function fetchFranchiseRecords(
  franchiseId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<ContentRecord>>(
      buildListUrl(`v1/franchise/${franchiseId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => r.data);
}

export function fetchTagRecords(
  tagId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<ContentRecord>>(
      buildListUrl(`v1/tag/${tagId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => r.data);
}

export function fetchUserRecords(
  userId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<ContentRecord>>(
      buildListUrl(`v1/user/${userId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => r.data);
}

export function fetchRandomRecords() {
  return client
    .get<PaginatedResponse<ContentRecord>>("v1/record/random")
    .then((r) => r.data);
}

// Single record
export function fetchRecord(recordId: string) {
  return client.get<{ data: ContentRecord }>(`v1/record/${recordId}`).then((r) => r.data.data);
}

// Single entity of any halo type — `entityType` is halo's singular path
// segment ("actor", "movie", "series", "webscene", "tag", "image",
// "franchise").
export function fetchEntity(entityType: string, id: string, signal?: AbortSignal) {
  return client
    .get<{ data: EntityDetail }>(
      `v1/${encodeURIComponent(entityType)}/${encodeURIComponent(id)}`,
      { signal }
    )
    .then((r) => r.data.data);
}

/** The shape of a Halo refusal, narrowed to the two places it says why. */
interface HaloErrorBody {
  message?: unknown;
  errors?: { invalid_fields?: Record<string, unknown> }[];
}

function haloReason(data: unknown): string | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const body = data as HaloErrorBody;
  const invalid = Object.values(body.errors?.[0]?.invalid_fields ?? {}).filter(
    (value): value is string => typeof value === "string"
  );
  if (invalid.length > 0) return invalid.join(" ");
  return typeof body.message === "string" ? body.message : undefined;
}

/**
 * Halo's own words for a refusal, dug out of the body axios throws away.
 *
 * A refusal's copy is `error.message` verbatim, so an unwrapped axios error
 * reads *Request failed with status code 400* while the sentence that would
 * tell the reader what to do — *Record is not in a replaceable state
 * (current: processing)*, or TD-097's *Only one of movie, series or
 * webscene* — sits unread in `response.data`.
 *
 * Only the ports whose refusals reach a user use it. A blanket interceptor in
 * `client.ts` would rewrite the message of every failed call in the app, and
 * the 401 redirect lives there.
 */
export function haloFailure(error: unknown): Error {
  const reason = axios.isAxiosError(error) ? haloReason(error.response?.data) : undefined;
  if (reason !== undefined) return new Error(reason);
  return error instanceof Error ? error : new Error(String(error));
}

/** The `onRejected` half of every `.then` that wants halo's words, not axios's. */
function rethrowWithReason(error: unknown): never {
  throw haloFailure(error);
}

/**
 * Mints a presigned PUT URL for an entity's picture.
 *
 * **This deletes the current image.** Halo sets `url = nil`, flips `status`
 * to `processing` and bumps `image_version` the moment the URL is issued —
 * before a single byte is uploaded, and nothing undoes it. Call it only once
 * the bytes are in hand: a card that mints on mount has destroyed an avatar
 * for someone who was only reading.
 */
export function requestUploadUrl(entityType: string, id: string, signal?: AbortSignal) {
  return client
    .post<{ data: { id: string; uploadUrl: string } }>(
      `v1/${encodeURIComponent(entityType)}/${encodeURIComponent(id)}/upload`,
      undefined,
      { signal }
    )
    .then((r) => r.data.data, rethrowWithReason);
}

/**
 * Sends the bytes to S3 — deliberately bare `axios`, not `client`.
 *
 * The presigned URL *is* the authorisation, and an extra `Authorization` or
 * `x-api-key` header is a 403 rather than a stronger request. Axios reads
 * `Content-Length` off the `Blob`, which S3 also requires: it rejects
 * chunked encoding on a presigned PUT.
 */
export function putUpload(
  uploadUrl: string,
  file: Blob,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal
): Promise<void> {
  return axios
    .put(uploadUrl, file, {
      headers: { "Content-Type": "application/octet-stream" },
      signal,
      onUploadProgress: (event) => onProgress?.(event.loaded, event.total ?? file.size),
    })
    .then(() => undefined, rethrowWithReason);
}

// Video proxy URL builder
export function getProxyUrl(recordId: string): string {
  return `${API_URL}v1/proxy/${recordId}`;
}

// Authenticated video URL — appends stored tokens as query params
export function buildAuthProxyUrl(recordId: string): string {
  const base = getProxyUrl(recordId);
  const creds = getCachedCreds();
  const token = creds?.token ?? "";
  const apiKey = creds?.apiKey ?? "";
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}token=${encodeURIComponent(token)}&api_key=${encodeURIComponent(apiKey)}`;
}

// Auth
export function login(email: string, password: string) {
  return client
    .post<LoginResponse>("v1/login", { email, password, app: HALO_APP })
    .then((r) => r.data);
}

// Lookup map for generic category fetching
const categoryFetchers: Record<
  string,
  (params: PaginationParams) => Promise<PaginatedResponse<CategoryItem>>
> = {
  actor: fetchActors,
  series: fetchSeries,
  movie: fetchMovies,
  webscene: fetchWebscenes,
  franchise: fetchFranchises,
  tag: fetchTags,
};

const recordFetchers: Record<
  string,
  (id: string, params: PaginationParams) => Promise<PaginatedResponse<ContentRecord>>
> = {
  actor: fetchActorRecords,
  series: fetchSeriesRecords,
  movie: fetchMovieRecords,
  webscene: fetchWebsceneRecords,
  franchise: fetchFranchiseRecords,
  tag: fetchTagRecords,
};

export function fetchCategoryItems(
  apiPath: string,
  params: PaginationParams
) {
  return categoryFetchers[apiPath](params);
}

export function fetchCategoryRecords(
  apiPath: string,
  id: string,
  params: PaginationParams
) {
  return recordFetchers[apiPath](id, params);
}

// Record actions
export function watchRecord(recordId: string) {
  return client.put<{ data: ContentRecord }>(`v1/record/${recordId}/watch`).then((r) => r.data.data);
}

export function likeRecord(recordId: string) {
  return client.put<{ data: ContentRecord }>(`v1/record/${recordId}/like`).then((r) => r.data.data);
}

export function updateRecord(recordId: string, body: RecordPatchBody) {
  return client
    .patch<{ data: ContentRecord }>(`v1/record/${recordId}`, body)
    .then((r) => r.data.data, rethrowWithReason);
}

/**
 * TD-097: the webscene-only ports.
 *
 * The other four of halo's seven already have a generic port — `fetchEntity`,
 * `requestUploadUrl` and `trackEntityClick` take the singular path segment,
 * and the list and records fetchers reach webscene through the registries
 * above. These three have no caller for any other type yet.
 */
export function createWebscene(name: string) {
  return client
    .post<{ data: EntityDetail }>("v1/webscene", { name })
    .then((r) => r.data.data, rethrowWithReason);
}

/** Detaches every record from the webscene; halo refuses if it has none. */
export function unassociateWebscene(websceneId: string) {
  return client
    .post<{ data: EntityDetail }>(`v1/webscene/${encodeURIComponent(websceneId)}/unassociate`)
    .then((r) => r.data.data, rethrowWithReason);
}

/** Halo refuses this while records still point at the webscene. */
export function deleteWebscene(websceneId: string) {
  return client
    .delete<{ data: EntityDetail }>(`v1/webscene/${encodeURIComponent(websceneId)}`)
    .then((r) => r.data.data, rethrowWithReason);
}

// Click tracking (fire-and-forget, survives navigation)
export function trackEntityClick(entityType: string, entityId: string) {
  if (!entityId) return;
  fetch(`${API_URL}v1/${entityType}/${entityId}/click`, {
    method: "PUT",
    keepalive: true,
    headers: { "Content-Type": "application/json", ...getAuthHeaders() },
  }).catch(() => {});
}

// Stats API
export function fetchTopEntities(entityType: StatsEntityType, limit?: number) {
  return client
    .get<{ data: TopEntitiesData }>("v1/stats/top", {
      params: { entity_type: entityType, limit },
    })
    .then((r) => r.data.data);
}

export function fetchPlatformActivity(params: {
  startDate: string;
  endDate: string;
  granularity?: StatsGranularity;
}) {
  return client
    .get<{ data: PlatformData }>("v1/stats/platform", {
      params: { start_date: params.startDate, end_date: params.endDate, granularity: params.granularity },
    })
    .then((r) => r.data.data);
}

export function fetchTrending(entityType: StatsEntityType) {
  return client
    .get<{ data: TrendingData }>("v1/stats/trending", {
      params: { entity_type: entityType },
    })
    .then((r) => r.data.data);
}

export function fetchSummaryTimeline(params: {
  entityType: StatsEntityType;
  eventType: StatsEventType;
  startDate: string;
  endDate: string;
  granularity?: StatsGranularity;
}) {
  return client
    .get<{ data: SummaryData }>("v1/stats/summary", {
      params: {
        entity_type: params.entityType,
        event_type: params.eventType,
        start_date: params.startDate,
        end_date: params.endDate,
        granularity: params.granularity,
      },
    })
    .then((r) => r.data.data);
}

export function fetchEntityTimeline(params: {
  entityType: StatsEntityType;
  entityId: string;
  startDate: string;
  endDate: string;
  granularity?: StatsGranularity;
}) {
  return client
    .get<{ data: TimelineData }>("v1/stats/timeline", {
      params: {
        entity_type: params.entityType,
        entity_id: params.entityId,
        start_date: params.startDate,
        end_date: params.endDate,
        granularity: params.granularity,
      },
    })
    .then((r) => r.data.data);
}

export function fetchCtr(params: {
  entityType: StatsEntityType;
  entityId: string;
  startDate: string;
  endDate: string;
  granularity?: StatsGranularity;
}) {
  return client
    .get<{ data: CtrData }>("v1/stats/ctr", {
      params: {
        entity_type: params.entityType,
        entity_id: params.entityId,
        start_date: params.startDate,
        end_date: params.endDate,
        granularity: params.granularity,
      },
    })
    .then((r) => r.data.data);
}
