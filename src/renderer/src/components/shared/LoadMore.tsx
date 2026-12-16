import { Button, Spinner } from "react-bootstrap";

interface LoadMoreProps {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  hasItems: boolean;
}

export default function LoadMore({
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  hasItems,
}: LoadMoreProps) {
  // An empty list has not "ended"; the page's empty state speaks for it.
  const hasEnded = !hasNextPage && hasItems;

  return (
    <>
      {isFetchingNextPage ? (
        <div className="text-center py-3">
          <Spinner animation="border" size="sm" role="status" aria-label="Loading more" />
        </div>
      ) : hasNextPage ? (
        <div className="text-center py-3">
          <Button variant="primary" onClick={fetchNextPage}>
            Load More
          </Button>
        </div>
      ) : (
        hasEnded && <p className="load-more-end">End of results</p>
      )}

      <style>{`
        .load-more-end {
          text-align: center;
          color: var(--color-text-muted);
          font-size: var(--text-caption);
          padding: var(--space-md);
          margin: 0;
        }
      `}</style>
    </>
  );
}
