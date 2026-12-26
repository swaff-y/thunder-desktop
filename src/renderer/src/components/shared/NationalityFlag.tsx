import type { MouseEvent } from "react";
import { Link } from "react-router-dom";
import type { Nationality } from "../../types";
import { flagEmojiOf } from "../../utils/flagEmoji";

interface NationalityFlagProps {
  nationality: Nationality;
  className?: string;
  label?: string;
}

export default function NationalityFlag({
  nationality,
  className,
  label = nationality.displayName,
}: NationalityFlagProps) {
  return (
    <>
      <Link
        to={`/actors?nationality=${nationality.code}`}
        className={className ? `nationality-flag-link ${className}` : "nationality-flag-link"}
        onClick={stopCardClick}
      >
        <span role="img" title={label} aria-label={label} className="nationality-flag">
          {flagEmojiOf(nationality.code)}
        </span>
      </Link>
      <style>{`
        .nationality-flag-link {
          display: inline-flex;
          border-radius: 50%;
          text-decoration: none;
        }
        .nationality-flag-link:focus-visible {
          outline: 2px solid var(--color-accent-light);
          outline-offset: 2px;
        }
        .nationality-flag {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          box-sizing: border-box;
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: var(--color-surface);
          border: 1px solid var(--color-text-muted);
          font-size: 18px;
          line-height: 1;
          user-select: none;
        }
      `}</style>
    </>
  );
}

/** TD-128: every flag sits on a clickable card, which must not open as well. */
function stopCardClick(event: MouseEvent<HTMLAnchorElement>) {
  event.stopPropagation();
}
