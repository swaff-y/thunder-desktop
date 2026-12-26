import { useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent } from "react";
import { IoChevronDown } from "react-icons/io5";
import type { Nationality } from "../../types";

interface NationalityFilterProps {
  value: Nationality | null;
  onChange: (value: Nationality | null) => void;
  options: Nationality[];
  unavailable: boolean;
  /** Lower-case plural noun the control filters, named in its accessible label. */
  label: string;
}

const ALL_NATIONALITIES = "All nationalities";
const NATIONALITIES_UNAVAILABLE = "Nationalities unavailable";

interface NationalityOptionProps {
  text: string;
  selected: boolean;
  onSelect: () => void;
}

function NationalityOption({ text, selected, onSelect }: NationalityOptionProps) {
  return (
    <button type="button" className="nationality-option" aria-pressed={selected} onClick={onSelect}>
      {text}
    </button>
  );
}

/**
 * TD-128: web-thunder's NationalityFilter (WT-013). A searchable dialog rather
 * than a segmented bar, because there are some 250 options. Only codes Halo
 * sent are offered, which keeps an invented code off the wire.
 */
export default function NationalityFilter({
  value,
  onChange,
  options,
  unavailable,
  label,
}: NationalityFilterProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");

  const hasOptions = options.length > 0;
  // Disabled rather than hidden without options, so the row does not appear
  // late and move the list. A selection keeps it usable: clearing needs none.
  const isUsable = hasOptions || value !== null;

  const term = search.trim().toLowerCase();
  const matches = term
    ? options.filter((option) => option.displayName.toLowerCase().includes(term))
    : options;
  const emptyMessage = term
    ? `No nationalities match "${search.trim()}"`
    : unavailable
      ? NATIONALITIES_UNAVAILABLE
      : null;

  const triggerLabel =
    value?.displayName ??
    (unavailable && !hasOptions ? NATIONALITIES_UNAVAILABLE : ALL_NATIONALITIES);

  function close() {
    dialogRef.current?.close();
  }

  function select(choice: Nationality | null) {
    onChange(choice);
    close();
  }

  function handleOpen() {
    dialogRef.current?.showModal();
  }

  // The search goes with the dialog, so the next open starts on the full list,
  // and focus goes back to the trigger however the dialog was closed.
  function handleClose() {
    setSearch("");
    triggerRef.current?.focus();
  }

  // Handled here rather than left to the dialog's own cancel, which Chromium
  // can swallow without a fresh user activation, so Escape always closes it.
  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    close();
  }

  // A click on the dialog itself, not its panel, is a click on the backdrop.
  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) close();
  }

  function handleSearchChange(event: ChangeEvent<HTMLInputElement>) {
    setSearch(event.target.value);
  }

  return (
    <div className="nationality-filter">
      <button
        ref={triggerRef}
        type="button"
        className="nationality-trigger"
        disabled={!isUsable}
        aria-haspopup="dialog"
        aria-label={`Filter ${label} by nationality: ${triggerLabel}`}
        onClick={handleOpen}
      >
        <span>{triggerLabel}</span>
        <IoChevronDown size={16} aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        className="nationality-dialog"
        aria-label={`Filter ${label} by nationality`}
        onClose={handleClose}
        onKeyDown={handleKeyDown}
        onClick={handleBackdropClick}
      >
        <div className="nationality-panel">
          {hasOptions && (
            <div className="nationality-search">
              <input
                type="search"
                className="nationality-search-input"
                placeholder="Search nationalities..."
                aria-label="Search nationalities"
                maxLength={30}
                value={search}
                onChange={handleSearchChange}
              />
            </div>
          )}
          <div className="nationality-options">
            <NationalityOption
              text={ALL_NATIONALITIES}
              selected={value === null}
              onSelect={() => select(null)}
            />
            {matches.map((nationality) => (
              <NationalityOption
                key={nationality.code}
                text={nationality.displayName}
                selected={nationality.code === value?.code}
                onSelect={() => select(nationality)}
              />
            ))}
            {matches.length === 0 && emptyMessage && (
              <p className="nationality-empty">{emptyMessage}</p>
            )}
          </div>
        </div>
      </dialog>

      <style>{`
        .nationality-trigger {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-sm);
          width: 100%;
          min-height: 38px;
          padding: 0 var(--space-md);
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-md);
          color: var(--color-text);
          font-size: var(--text-body-sm);
          cursor: pointer;
        }
        .nationality-trigger span {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .nationality-trigger:hover:not(:disabled) {
          background: var(--color-surface-light);
        }
        .nationality-trigger:disabled {
          opacity: 0.5;
          cursor: default;
        }
        .nationality-trigger:focus-visible {
          outline: 2px solid var(--color-accent-light);
          outline-offset: 2px;
        }
        .nationality-dialog {
          width: min(100% - 2 * var(--space-lg), 28rem);
          max-width: none;
          max-height: 70%;
          padding: 0;
          border: 1px solid var(--color-border);
          border-radius: var(--radius-md);
          background: var(--color-surface);
          color: var(--color-text);
          overflow: hidden;
        }
        .nationality-dialog[open] {
          display: flex;
        }
        .nationality-dialog::backdrop {
          background: var(--color-overlay);
        }
        .nationality-panel {
          display: flex;
          flex-direction: column;
          width: 100%;
          min-height: 0;
        }
        .nationality-search {
          padding: var(--space-sm) var(--space-md);
          border-bottom: 1px solid var(--color-border);
        }
        .nationality-search-input {
          width: 100%;
          height: 40px;
          padding: 0 var(--space-sm);
          background: var(--color-surface);
          color: var(--color-text);
          font-size: var(--text-body);
          border: none;
          border-bottom: 2px solid var(--color-accent);
          border-radius: var(--radius-sm);
          outline: none;
        }
        .nationality-search-input::placeholder {
          color: var(--color-text-muted);
        }
        .nationality-search-input:focus-visible {
          border-bottom-color: var(--color-accent-light);
        }
        .nationality-options {
          overflow-y: auto;
        }
        .nationality-option {
          display: flex;
          align-items: center;
          width: 100%;
          min-height: 40px;
          padding: 0 var(--space-md);
          border: none;
          background: transparent;
          color: var(--color-text);
          font-size: var(--text-body);
          text-align: left;
          cursor: pointer;
        }
        .nationality-option:hover {
          background: var(--color-surface-light);
        }
        .nationality-option[aria-pressed="true"] {
          background: var(--color-accent);
          color: var(--color-text-on-accent);
        }
        .nationality-option:focus-visible {
          outline: 2px solid var(--color-accent-light);
          outline-offset: -2px;
        }
        .nationality-empty {
          margin: 0;
          padding: var(--space-md);
          text-align: center;
          color: var(--color-text-muted);
        }
      `}</style>
    </div>
  );
}
