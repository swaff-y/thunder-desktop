import type { ReactNode } from "react";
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
  let body: ReactNode = null;
  if (isFetchingNextPage) {
    body = (
      <div className="text-center py-3" role="status">
        <Spinner animation="border" size="sm" aria-hidden="true" />
        <span className="visually-hidden">Loading more</span>
      </div>
    );
  } else if (hasNextPage) {
    body = (
      <div className="text-center py-3">
        <Button variant="primary" onClick={fetchNextPage}>
          Load More
        </Button>
      </div>
    );
  } else if (hasItems) {
    body = <p className="load-more-end">End of results</p>;
  }

  return (
    <>
      {body}

      {/* At the root so every branch is styled (WT-014). */}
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
