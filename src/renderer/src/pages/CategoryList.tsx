// Desktop-only port — web-thunder's mobile branch is intentionally dropped (TD-012).
import { useEffect, useRef, useCallback, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { Row, Col } from "react-bootstrap";
import { useCategoryList } from "../hooks/useCategories";
import { useListFilter } from "../hooks/useListFilter";
import { useNationalities } from "../hooks/useNationalities";
import { getCategoryConfig, processedImageUrl } from "../types";
import type { ActorGender, Nationality } from "../types";
import { regionCodeOf } from "../utils/flagEmoji";
import { trackEntityClick } from "../api/halo";
import FilterBar from "../components/shared/FilterBar";
import GenderFilter from "../components/shared/GenderFilter";
import NationalityFilter from "../components/shared/NationalityFilter";
import NationalityFlag from "../components/shared/NationalityFlag";
import SignedImage from "../components/shared/SignedImage";
import LoadMore from "../components/shared/LoadMore";
import LoadingSpinner from "../components/shared/LoadingSpinner";
import ErrorState from "../components/shared/ErrorState";

export default function CategoryList() {
  const { category } = useParams<{ category: string }>();
  const navigate = useNavigate();
  const config = getCategoryConfig(category);

  const { filterValue, setFilterValue, debouncedFilter } = useListFilter();
  const [gender, setGender] = useState<ActorGender | null>(null);

  // Each category owns its selection, and the route reuses this component, so
  // the control has to fall back to "All" when the category underneath changes.
  const [renderedCategory, setRenderedCategory] = useState(category);
  if (category !== renderedCategory) {
    setRenderedCategory(category);
    setGender(null);
  }

  // Gender only exists on actors, so nothing else can ever put it on the wire.
  const activeGender = config?.genderFilterable ? gender : null;

  // TD-128: the URL is the selection, so a flag's `/actors?nationality=GB`
  // link opens the list filtered, and leaving for another category drops it.
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCode = config?.nationalityFilterable
    ? regionCodeOf(searchParams.get("nationality"))
    : null;
  const nationalities = useNationalities(!!config?.nationalityFilterable);
  // Until the options arrive the code stands in for the name, so the control
  // never reads "All nationalities" over a filtered list. Once they arrive, a
  // well-formed code Halo does not list is ignored like a malformed one.
  const nationality: Nationality | null = !urlCode
    ? null
    : nationalities.data
      ? (nationalities.data.find((option) => option.code === urlCode) ?? null)
      : { code: urlCode, displayName: urlCode };
  const nationalityCode = nationality?.code ?? null;

  function handleNationalityChange(choice: Nationality | null) {
    setSearchParams(
      (params) => {
        if (choice) params.set("nationality", choice.code);
        else params.delete("nationality");
        return params;
      },
      { replace: true }
    );
  }

  const {
    data,
    isLoading,
    isError,
    error,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useCategoryList(
    config?.apiPath ?? "",
    !!config,
    debouncedFilter,
    activeGender,
    nationalityCode
  );

  const items = data?.pages.flatMap((page) => page.data) ?? [];

  const sentinelRef = useRef<HTMLDivElement>(null);

  const handleIntersection = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
        fetchNextPage();
      }
    },
    [hasNextPage, isFetchingNextPage, fetchNextPage]
  );

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(handleIntersection, {
      threshold: 0,
      rootMargin: "0px 0px 50% 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [handleIntersection]);

  if (!config) return <ErrorState message={`Unknown category: ${category}`} />;
  const listLabel = config.label.toLowerCase();

  // A gender-filtered page can come back shorter than `limit` with a cursor
  // still set, so an empty run of pages is only the end once `hasNextPage` is
  // false.
  const emptyState = items.length === 0 && !hasNextPage && (
    <div
      role="status"
      style={{
        textAlign: "center",
        padding: "var(--space-xl)",
        color: "var(--color-text-muted)",
      }}
    >
      {emptyMessage(listLabel, filterValue, activeGender, nationality)}
    </div>
  );

  return (
    <div>
      <h1 className="page-title">{config.label}</h1>
      {(config.filterable || config.genderFilterable || config.nationalityFilterable) && (
        <div className="category-controls">
          {config.filterable && (
            <FilterBar
              value={filterValue}
              onChange={setFilterValue}
              placeholder={`Find ${listLabel} — starts with...`}
            />
          )}
          {config.genderFilterable && (
            <GenderFilter
              value={gender}
              onChange={setGender}
              label={listLabel}
            />
          )}
          {config.nationalityFilterable && (
            <NationalityFilter
              value={nationality}
              onChange={handleNationalityChange}
              options={nationalities.data ?? []}
              unavailable={nationalities.isError}
              label={listLabel}
            />
          )}
        </div>
      )}
      {isLoading && <LoadingSpinner />}
      {isError && (
        <ErrorState
          message={error?.message || "Failed to load"}
          onRetry={() => refetch()}
        />
      )}
      {!isLoading && !isError && (
        <>
          <Row xs={2} md={3} lg={4} className="g-3">
            {items.map((item, i) => {
              const thumbnail = processedImageUrl(item);
              return (
                <Col key={item.id ?? i}>
                  <div
                    className="desktop-list-card"
                    onClick={() => {
                      // Halo has no `PUT /v1/franchise/{id}/click`, so the only
                      // thing the call could do there is 404.
                      if (config.clickTrackable) trackEntityClick(config.apiPath, item.id);
                      navigate(`/${category}/${item.id}`);
                    }}
                  >
                    <div className="dlc-image">
                      {/* No processed slot says Processing; a processed one whose
                          signed url has expired says No Image (TD-151). */}
                      {thumbnail ? (
                        <SignedImage
                          src={thumbnail}
                          alt={item.name}
                          fallback={<div className="dlc-placeholder">No Image</div>}
                        />
                      ) : (
                        <div className="dlc-placeholder">Processing...</div>
                      )}
                      <div className="dlc-overlay">
                        <h3 className="dlc-title">{item.name}</h3>
                        {item.description && (
                          <p className="dlc-desc">{item.description}</p>
                        )}
                      </div>
                      {config.showsNationality && item.nationality && (
                        <NationalityFlag
                          nationality={item.nationality}
                          className="dlc-flag"
                        />
                      )}
                    </div>
                  </div>
                </Col>
              );
            })}
          </Row>
          {emptyState}
          <LoadMore
            hasNextPage={!!hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            fetchNextPage={fetchNextPage}
            hasItems={items.length > 0}
          />
        </>
      )}
      <div ref={sentinelRef} />

      <style>{`
        .page-title {
          font-size: var(--text-h1);
          font-weight: var(--weight-bold);
          color: var(--color-text);
          margin-bottom: var(--space-md);
        }
        .category-controls {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          gap: var(--space-md);
          margin-bottom: var(--space-md);
        }
        .category-controls .filter-bar {
          flex: 1 1 260px;
          margin-bottom: 0;
        }
        .category-controls .nationality-filter {
          flex: 0 1 14rem;
          min-width: 0;
        }
        .desktop-list-card {
          cursor: pointer;
          border-radius: var(--radius-lg);
          overflow: hidden;
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          transition: transform 0.2s, box-shadow 0.2s;
          height: 100%;
        }
        .desktop-list-card:hover {
          transform: translateY(-4px);
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
        }
        .dlc-image {
          position: relative;
          height: 220px;
          overflow: hidden;
          background: var(--color-bg-alt);
        }
        .dlc-image img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          transition: transform 0.3s;
        }
        .desktop-list-card:hover .dlc-image img {
          transform: scale(1.05);
        }
        .dlc-image-loading {
          width: 100%;
          height: 100%;
          background: var(--color-bg-alt);
        }
        .dlc-overlay {
          position: absolute;
          bottom: 0;
          left: 0;
          right: 0;
          /* TD-132, TD-147: the scrim is at full strength where the text
             starts, so the text reads at 4.5:1 over any image or the
             placeholder in every theme. */
          --dlc-text-top: var(--space-xl);
          background: linear-gradient(transparent, var(--color-scrim-strong) var(--dlc-text-top));
          padding: var(--dlc-text-top) var(--space-md) var(--space-md);
        }
        .dlc-flag {
          position: absolute;
          top: var(--space-sm);
          right: var(--space-sm);
        }
        .dlc-title {
          font-size: var(--text-body);
          font-weight: var(--weight-semibold);
          color: var(--color-on-media);
          margin: 0;
        }
        .dlc-desc {
          font-size: var(--text-caption);
          color: var(--color-on-media-muted);
          margin: var(--space-xs) 0 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .dlc-placeholder {
          display: flex;
          align-items: center;
          justify-content: center;
          height: 100%;
          color: var(--color-text-faint);
        }
      `}</style>
    </div>
  );
}

/**
 * Names whichever filters emptied the list, and never `starting with ""`.
 * "British female actors" reads as one description of who was looked for.
 */
function emptyMessage(
  label: string,
  filter: string,
  gender: ActorGender | null,
  nationality: Nationality | null
): string {
  const who = [nationality?.displayName, gender].filter(Boolean).join(" ");
  const noun = who ? `${who} ${label}` : label;
  if (filter) return `No ${noun} starting with "${filter}"`;
  return who ? `No ${noun}` : "No items";
}
