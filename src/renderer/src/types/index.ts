/** The only two values `GET /v1/actor?gender=` accepts — the stored `m`/`f` is a 400. */
export type ActorGender = "male" | "female";

export interface Nationality {
  /** An ISO 3166-1 alpha-2 region code, such as `AU`. */
  code: string;
  /** The demonym, such as `Australian`. */
  displayName: string;
}

export interface ActorTraits {
  /** Actors only; `null` is a row halo could not read a gender off. */
  gender?: ActorGender | null;
  /** Actors only; `null` is a row with no nationality, or one halo could not read. */
  nationality?: Nationality | null;
}

export interface CategoryItem extends ActorTraits {
  id: string;
  name: string;
  description: string;
  /** Every category but webscene carries its own avatar in `url` and `status`. */
  url?: string | null;
  imageKey?: string;
  imageVersion?: number | string;
  status?: "processing" | "processed";
  /** A webscene's record slots (HALO-280); `[]` when it has no record. */
  images?: ImageSlot[];
}

/** Halo's per-slot processing state — `url` is only set on `processed`. */
export type ImageSlotStatus = "awaiting" | "processing" | "processed" | "failed";

export interface ImageSlot {
  url: string | null;
  imageKey?: string;
  imageVersion?: number | string;
  status?: ImageSlotStatus;
  /** Only present on a failed slot. */
  error?: string;
}

/**
 * `GET /v1/{type}/{id}`. `franchise` answers with `status`, `url` (null
 * until processed), `imageKey` and `imageVersion` but no `clicks`, and
 * `image` answers without `clicks` either. The absence is the type saying
 * it has no such field, not a zero.
 */
export interface EntityDetail extends ActorTraits {
  id: string;
  name: string;
  status?: ImageSlotStatus;
  url?: string | null;
  imageKey?: string;
  imageVersion?: number | string;
  clicks?: number;
  /** A webscene's record slots (HALO-280); it has no avatar fields. */
  images?: ImageSlot[];
}

/** An avatar is a one-slot list, so every consumer reads slots. */
export function imageSlotsOf(entity: {
  id: string;
  url?: string | null;
  imageKey?: string;
  imageVersion?: number | string;
  status?: ImageSlotStatus;
  images?: ImageSlot[];
}): ImageSlot[] {
  return (
    entity.images ?? [
      {
        url: entity.url ?? null,
        imageKey: entity.imageKey ?? entity.id,
        imageVersion: entity.imageVersion,
        status: entity.status,
      },
    ]
  );
}

export function hasUrl(slot: ImageSlot): slot is ImageSlot & { url: string } {
  return slot.url !== null;
}

/** The url of the first slot Halo has finished processing, if any. */
export function processedImageUrl(entity: Parameters<typeof imageSlotsOf>[0]): string | undefined {
  return imageSlotsOf(entity).filter(hasUrl).find((slot) => slot.status === "processed")?.url;
}

export interface RecordRef {
  id: string;
  name: string;
}

/** A record ref with its own avatar (HALO-289). A null `url` is the placeholder, not an error. */
export interface AvatarRef extends RecordRef {
  url: string | null;
  imageKey: string;
  imageVersion: number;
}

export interface ActorRef extends AvatarRef, Required<ActorTraits> {}

export interface ContentRecord {
  id: string;
  name: string;
  /**
   * HALO-278: a record holds exactly one of `series`, `movie` or `webscene`,
   * never two. `webscene` is the one the migration gave to ~48% of the
   * catalogue, so a record this client did not know how to read is common.
   */
  series?: AvatarRef;
  movie?: AvatarRef;
  webscene?: RecordRef;
  /**
   * Halo writes this on every record, `null` when unset. Unlike the three
   * sources above it is not exclusive: a record can have a franchise and a
   * series, movie or webscene. The ref carries its own avatar, so the chip
   * needs no entity read.
   */
  franchise?: AvatarRef | null;
  actors: ActorRef[];
  tags: AvatarRef[];
  images: ImageSlot[];
  likes?: number | null;
  views?: number | null;
}

export interface PaginationMeta {
  last_evaluated_key?: { id: string };
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface LoginResponse {
  statusCode: number;
  data: {
    access_token: string;
    api_key: string;
    /**
     * TD-093 (halo HALO-269): the 30-day credential this app keeps at rest
     * in place of the user's password.
     */
    refresh_token: string;
    expires_in: number;
  };
}

/**
 * TD-093: what `POST /v1/refresh` answers. Deliberately NOT carrying a
 * `refresh_token` — HALO-269 has rotation off, so the key is absent from
 * the response and the stored token keeps working for its full 30 days.
 */
export interface RefreshResponse {
  statusCode: number;
  data: {
    access_token: string;
    api_key: string;
    expires_in: number;
  };
}

export type CategoryType =
  | "actors"
  | "series"
  | "movies"
  | "webscenes"
  | "franchises"
  | "tags";

export interface CategoryConfig {
  type: CategoryType;
  label: string;
  apiPath: string;
  idParam: string;
  filterable: boolean;
  genderFilterable: boolean;
  /** TD-128: the nationality picker, on the same terms as `genderFilterable`. */
  nationalityFilterable: boolean;
  /** Only actor cards wear a nationality flag, whatever a row carries (TD-103). */
  showsNationality: boolean;
  /** Halo defines `PUT /v1/{type}/{id}/click` for every type but `franchise`. */
  clickTrackable: boolean;
}

/** TD-096: this order is the tab order — `useTabHistory` derives `TAB_KEYS` from it. */
export const CATEGORIES: CategoryConfig[] = [
  { type: "actors", label: "Actors", apiPath: "actor", idParam: "actor_id", filterable: true, genderFilterable: true, nationalityFilterable: true, showsNationality: true, clickTrackable: true },
  { type: "series", label: "Series", apiPath: "series", idParam: "series_id", filterable: true, genderFilterable: false, nationalityFilterable: false, showsNationality: false, clickTrackable: true },
  { type: "movies", label: "Movies", apiPath: "movie", idParam: "movie_id", filterable: true, genderFilterable: false, nationalityFilterable: false, showsNationality: false, clickTrackable: true },
  { type: "webscenes", label: "Webscenes", apiPath: "webscene", idParam: "webscene_id", filterable: true, genderFilterable: false, nationalityFilterable: false, showsNationality: false, clickTrackable: true },
  { type: "franchises", label: "Franchises", apiPath: "franchise", idParam: "franchise_id", filterable: true, genderFilterable: false, nationalityFilterable: false, showsNationality: false, clickTrackable: false },
  { type: "tags", label: "Tags", apiPath: "tag", idParam: "tag_id", filterable: true, genderFilterable: false, nationalityFilterable: false, showsNationality: false, clickTrackable: true },
];

export function getCategoryConfig(
  type: string | undefined
): CategoryConfig | undefined {
  return CATEGORIES.find((c) => c.type === type);
}

// Stats types
export type StatsEntityType =
  | "tag"
  | "record"
  | "actor"
  | "series"
  | "movie"
  | "webscene";
export type StatsGranularity = "day" | "week" | "month";
export type StatsEventType = "click" | "view";

export interface TopEntityItem {
  entity_id: string;
  name: string;
  count: number;
}

export interface TopEntitiesData {
  entity_type: StatsEntityType;
  event_type: StatsEventType;
  items: TopEntityItem[];
}

export interface PlatformPoint {
  date: string;
  total_clicks: number;
  total_views: number;
}

export interface PlatformData {
  granularity: StatsGranularity;
  data: PlatformPoint[];
}

export interface TrendingItem {
  entity_id: string;
  name: string;
  this_week: number;
  last_week: number;
  growth_pct: number;
}

export interface TrendingData {
  entity_type: StatsEntityType;
  event_type: StatsEventType;
  period: string;
  items: TrendingItem[];
}

export interface SummaryPoint {
  date?: string;
  period?: string;
  count: number;
}

export interface SummaryData {
  entity_type: StatsEntityType;
  event_type: StatsEventType;
  granularity: StatsGranularity;
  data: SummaryPoint[];
}

export interface TimelinePoint {
  date?: string;
  period?: string;
  count: number;
}

export interface TimelineData {
  entity_type: StatsEntityType;
  entity_id: string;
  name: string;
  event_type: StatsEventType;
  granularity: StatsGranularity;
  data: TimelinePoint[];
}

export interface CtrPoint {
  date: string;
  clicks: number;
  record_views: number;
  ctr: number;
}

export interface CtrData {
  entity_type: StatsEntityType;
  entity_id: string;
  name: string;
  period: string;
  total_clicks: number;
  total_record_views: number;
  ctr: number;
  data: CtrPoint[];
}
