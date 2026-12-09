import { useState, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { IoHeartOutline, IoHeart, IoRefreshOutline } from "react-icons/io5";
import { useRecord } from "../hooks/useRecord";
import { useTabHistory } from "../hooks/useTabHistory";
import {
  buildAuthProxyUrl,
  watchRecord,
  likeRecord,
  updateRecord,
} from "../api/halo";
import type { RecordPatchBody } from "../types";
import VideoPlayer, { type VideoPlayerHandle } from "../components/shared/VideoPlayer";
import ContentTable from "../components/shared/ContentTable";
import LoadingSpinner from "../components/shared/LoadingSpinner";
import ErrorState from "../components/shared/ErrorState";
import BackButton from "../components/shared/BackButton";
import CopyIdButton from "../components/shared/CopyIdButton";

interface WatchProps {
  id: string;
  onBack?: () => void;
}

export default function Watch({ id, onBack }: WatchProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: record, isLoading, error, isFetching, refetch } = useRecord(id);
  const { resolveWatchBackTarget } = useTabHistory();
  const [liked, setLiked] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const watchedRef = useRef(false);
  const playerRef = useRef<VideoPlayerHandle | null>(null);

  const handleFirstPlay = useCallback(() => {
    if (watchedRef.current) return;
    watchedRef.current = true;
    watchRecord(id).catch(() => {});
  }, [id]);

  function handleBack() {
    playerRef.current?.stop();
    onBack?.();
    navigate(resolveWatchBackTarget(record));
  }

  if (isLoading) return <LoadingSpinner fullScreen message="Loading..." />;
  if (!record)
    return (
      <div>
        <BackButton onClick={handleBack} />
        <ErrorState
          message={error?.message || "Failed to load record"}
          onRetry={() => refetch()}
        />
      </div>
    );

  const authUrl = buildAuthProxyUrl(id);

  const handleReload = () => {
    refetch();
  };

  const handleLike = () => {
    if (liked) return;
    setLiked(true);
    likeRecord(id).catch(() => setLiked(false));
  };

  const handleUpdate = async (body: RecordPatchBody) => {
    await updateRecord(id, body);
    queryClient.invalidateQueries({ queryKey: ["record", id] });
  };

  return (
    <div className="watch-desktop">
      <BackButton onClick={handleBack} />
      <div className="watch-player-container">
        <VideoPlayer
          ref={playerRef}
          src={authUrl}
          title={record.name}
          className="watch-player-desktop"
          onFirstPlay={handleFirstPlay}
        />
      </div>
      <div className="watch-info-desktop">
        <div className="watch-title-row">
          <div className="watch-title-group">
            <h2 className="watch-title-desktop">{record.name}</h2>
            <CopyIdButton id={id} label="Copy record ID" className="discrete-btn" />
          </div>
          <div className="watch-title-actions">
            <button
              type="button"
              className="discrete-btn"
              onClick={handleLike}
              title={liked ? "Liked" : "Like"}
            >
              {liked ? <IoHeart size={18} /> : <IoHeartOutline size={18} />}
            </button>
            <button
              type="button"
              className="discrete-btn"
              onClick={handleReload}
              disabled={isFetching || isEditing}
              aria-busy={isFetching}
              title="Reload record"
              aria-label="Reload record"
            >
              <IoRefreshOutline
                size={18}
                className={isFetching ? "reload-icon spinning" : "reload-icon"}
                aria-hidden
              />
            </button>
          </div>
        </div>
        <ContentTable
          record={record}
          onUpdate={handleUpdate}
          onEditingChange={setIsEditing}
        />
      </div>

      <style>{`
        .watch-desktop {
          max-width: 1200px;
          margin: 0 auto;
        }
        .watch-player-container {
          margin-bottom: var(--space-lg);
        }
        .watch-player-desktop {
          height: 70vh;
          max-height: 700px;
        }
        .watch-title-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: var(--space-md);
        }
        .watch-title-desktop {
          font-size: var(--text-h1);
          font-weight: var(--weight-bold);
          color: var(--color-text);
          margin: 0;
        }
        .watch-info-desktop {
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-lg);
          padding: var(--space-lg);
        }
        .discrete-btn {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: none;
          background: color-mix(in srgb, var(--color-text) 10%, transparent);
          color: color-mix(in srgb, var(--color-text) 60%, transparent);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background 0.2s, color 0.2s;
          backdrop-filter: blur(4px);
        }
        .watch-title-group {
          display: flex;
          align-items: center;
          gap: var(--space-sm);
          min-width: 0;
        }
        .watch-title-actions {
          display: flex;
          align-items: center;
          gap: var(--space-sm);
        }
        .discrete-btn:hover:not(:disabled) {
          background: color-mix(in srgb, var(--color-text) 20%, transparent);
          color: var(--color-text);
        }
        .discrete-btn:focus-visible {
          outline: 2px solid var(--color-accent);
          outline-offset: 2px;
        }
        .discrete-btn:disabled {
          opacity: 0.4;
          cursor: not-allowed;
        }
        .reload-icon.spinning {
          animation: reload-spin 0.8s linear infinite;
        }
        @keyframes reload-spin {
          to {
            transform: rotate(360deg);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .reload-icon.spinning {
            animation: none;
          }
        }
      `}</style>
    </div>
  );
}
