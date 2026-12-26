import axios from "axios";
import client, { getAuthHeaders } from "./client";
import type {
  ActorGender,
  PaginatedResponse,
  CategoryItem,
  ContentRecord,
  ActorRef,
  AvatarRef,
  EntityDetail,
  LoginResponse,
  Nationality,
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
import type { MediaUrlResponse } from "@swaff-y/thunder-core/headless";
import { API_URL } from "../config/env";
import { HALO_APP } from "../../../shared/halo-app";

interface PaginationParams {
  lastEvaluatedKey?: string | null;
  limit?: number;
  filter?: string;
  gender?: ActorGender | null;
  /** An ISO 3166-1 alpha-2 code; the caller gates it on `config.nationalityFilterable`. */
  nationality?: string | null;
}

type HaloRecord = Omit<ContentRecord, "actors" | "tags"> & {
  actors: ActorRef[] | null;
  tags: AvatarRef[] | null;
};

function parseRecord(raw: HaloRecord): ContentRecord {
  return { ...raw, actors: raw.actors ?? [], tags: raw.tags ?? [] };
}

function parseRecordPage(page: PaginatedResponse<HaloRecord>): PaginatedResponse<ContentRecord> {
  return { ...page, data: page.data.map(parseRecord) };
}

export function buildListUrl(
  basePath: string,
  { lastEvaluatedKey, limit = 50, filter, gender, nationality }: PaginationParams
): string {
  const params = new URLSearchParams({ limit: String(limit) });
  if (lastEvaluatedKey) params.set("start_key", lastEvaluatedKey);
  const trimmed = filter?.trim();
  if (trimmed) params.set("filter", trimmed);
  // Only `/v1/actor` takes `gender`; this helper cannot tell which path it is
  // building, so the caller gates it on `config.genderFilterable`.
  if (gender === "male" || gender === "female") params.set("gender", gender);
  if (nationality) params.set("nationality", nationality);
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
    .get<PaginatedResponse<HaloRecord>>(
      buildListUrl(`v1/actor/${actorId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => parseRecordPage(r.data));
}

export function fetchSeriesRecords(
  seriesId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<HaloRecord>>(
      buildListUrl(`v1/series/${seriesId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => parseRecordPage(r.data));
}

export function fetchMovieRecords(
  movieId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<HaloRecord>>(
      buildListUrl(`v1/movie/${movieId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => parseRecordPage(r.data));
}

export function fetchWebsceneRecords(
  websceneId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<HaloRecord>>(
      buildListUrl(`v1/webscene/${encodeURIComponent(websceneId)}/records`, {
        ...params,
        limit: params.limit ?? 50,
      })
    )
    .then((r) => parseRecordPage(r.data));
}

export function fetchFranchiseRecords(
  franchiseId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<HaloRecord>>(
      buildListUrl(`v1/franchise/${franchiseId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => parseRecordPage(r.data));
}

export function fetchTagRecords(
  tagId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<HaloRecord>>(
      buildListUrl(`v1/tag/${tagId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => parseRecordPage(r.data));
}

export function fetchUserRecords(
  userId: string,
  params: PaginationParams
) {
  return client
    .get<PaginatedResponse<HaloRecord>>(
      buildListUrl(`v1/user/${userId}/records`, { ...params, limit: params.limit ?? 50 })
    )
    .then((r) => parseRecordPage(r.data));
}

export function fetchRandomRecords() {
  return client
    .get<PaginatedResponse<HaloRecord>>("v1/record/random")
    .then((r) => parseRecordPage(r.data));
}

// Single record
export function fetchRecord(recordId: string) {
  return client.get<{ data: HaloRecord }>(`v1/record/${recordId}`).then((r) => parseRecord(r.data.data));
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
    .then(() => undefined);
}

export async function fetchMediaUrl(recordId: string): Promise<MediaUrlResponse> {
  const r = await client.get(`v1/media/${recordId}`);
  return { data: r.data.data, date: r.headers.date ?? null };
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

/** Halo's whole permitted set (HALO-268): never paged, never filtered. */
export function fetchNationalities() {
  return client.get<{ data: Nationality[] }>("v1/nationality").then((r) => r.data.data);
}

// Record actions
export function watchRecord(recordId: string) {
  return client.put<{ data: HaloRecord }>(`v1/record/${recordId}/watch`).then((r) => parseRecord(r.data.data));
}

export function likeRecord(recordId: string) {
  return client.put<{ data: HaloRecord }>(`v1/record/${recordId}/like`).then((r) => parseRecord(r.data.data));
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
