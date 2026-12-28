import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { processedImageUrl, type ContentRecord } from "../../types";
import SignedImage from "../shared/SignedImage";

interface HeroCarouselProps {
  records: ContentRecord[];
}

export default function HeroCarousel({ records }: HeroCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const navigate = useNavigate();
  const featured = records.slice(0, 5);

  const next = useCallback(() => {
    if (featured.length > 1) {
      setCurrentIndex((prev) => (prev + 1) % featured.length);
    }
  }, [featured.length]);

  useEffect(() => {
    if (featured.length <= 1) return;
    const timer = setInterval(next, 5000);
    return () => clearInterval(timer);
  }, [next, featured.length]);

  if (!featured.length) return null;

  const current = featured[currentIndex];
  const imageUrl = processedImageUrl(current);

  return (
    <div className="hero-carousel">
      {/* An <img> and not a CSS background, which fires no error event when its
          signed url has expired (TD-140). The carousel's own colour shows instead.
          Keyed by url so each slide remounts and fades in, as the background did. */}
      <SignedImage key={imageUrl} src={imageUrl} alt="" className="hero-backdrop" fallback={null} />
      <div className="hero-content">
        <h1 className="hero-title">{current.name}</h1>
        <div className="hero-meta">
          {current.series && (
            <span className="hero-tag">{current.series.name}</span>
          )}
        </div>
        <button
          className="hero-play-btn"
          onClick={() => navigate(`/watch/${current.id}`)}
        >
          &#9654; Play
        </button>
      </div>

      <div className="hero-dots">
        {featured.map((_, i) => (
          <button
            key={i}
            className={`hero-dot ${i === currentIndex ? "active" : ""}`}
            onClick={() => setCurrentIndex(i)}
          />
        ))}
      </div>

      <style>{`
        .hero-carousel {
          position: relative;
          height: 400px;
          border-radius: var(--radius-lg);
          overflow: hidden;
          margin-bottom: var(--space-xl);
          background-color: var(--color-media);
        }
        .hero-backdrop {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
          filter: brightness(0.4);
          animation: hero-backdrop-in 0.5s;
        }
        @keyframes hero-backdrop-in {
          from { opacity: 0; }
        }
        .hero-content {
          position: relative;
          z-index: 1;
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
          height: 100%;
          padding: var(--space-xl);
          /* TD-148: the dimmed backdrop alone leaves the tag and Play under
             4.5:1 over a white image; the scrim under the bottom half lifts
             them past it. */
          background: linear-gradient(transparent, var(--color-scrim) 50%);
        }
        .hero-title {
          font-size: var(--text-hero);
          font-weight: var(--weight-extrabold);
          color: var(--color-on-media);
          letter-spacing: var(--tracking-tight);
          margin-bottom: var(--space-sm);
        }
        .hero-play-btn {
          margin-top: var(--space-md);
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: rgba(255, 255, 255, 0.12);
          backdrop-filter: blur(8px);
          border: 1px solid rgba(255, 255, 255, 0.2);
          color: var(--color-on-media);
          font-size: var(--text-body-sm);
          font-weight: var(--weight-medium);
          padding: 6px 16px;
          border-radius: var(--radius-full);
          cursor: pointer;
          transition: background 0.2s;
          width: fit-content;
        }
        .hero-play-btn:hover {
          background: rgba(255, 255, 255, 0.22);
        }
        .hero-meta {
          display: flex;
          gap: var(--space-sm);
        }
        .hero-tag {
          font-size: var(--text-body-sm);
          color: color-mix(in srgb, var(--color-on-media) 70%, transparent);
          background: rgba(255, 255, 255, 0.1);
          padding: 2px var(--space-sm);
          border-radius: var(--radius-sm);
        }
        .hero-dots {
          position: absolute;
          bottom: var(--space-md);
          right: var(--space-xl);
          display: flex;
          gap: var(--space-sm);
          z-index: 2;
        }
        .hero-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          border: none;
          background: rgba(255, 255, 255, 0.3);
          cursor: pointer;
          transition: background 0.2s;
          padding: 0;
        }
        .hero-dot.active {
          background: var(--color-accent);
        }
      `}</style>
    </div>
  );
}
