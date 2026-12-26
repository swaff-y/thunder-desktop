import { ToggleButton, ToggleButtonGroup } from "react-bootstrap";
import type { ActorGender } from "../../types";

interface GenderFilterProps {
  value: ActorGender | null;
  onChange: (value: ActorGender | null) => void;
  /** Lower-case plural noun the control filters, named in its accessible label. */
  label: string;
}

// Halo takes no "all" value, only the absence of the parameter. A radio group
// needs a string per segment, so "All" travels as this sentinel and maps back
// to `null` on the way out.
const ALL = "all";

type Segment = ActorGender | typeof ALL;

const OPTIONS: { value: Segment; label: string }[] = [
  { value: ALL, label: "All" },
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
];

export default function GenderFilter({ value, onChange, label }: GenderFilterProps) {
  return (
    <>
      <ToggleButtonGroup
        className="gender-filter"
        type="radio"
        role="radiogroup"
        name="gender"
        aria-label={`Filter ${label} by gender`}
        value={value ?? ALL}
        onChange={(next: Segment) => onChange(next === ALL ? null : next)}
      >
        {OPTIONS.map((option) => (
          <ToggleButton
            key={option.value}
            id={`gender-${option.value}`}
            value={option.value}
            variant="outline-light"
          >
            {option.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      <style>{`
        .gender-filter .btn {
          background: var(--color-surface);
          border-color: var(--color-border);
          color: var(--color-text-muted);
          font-size: var(--text-body-sm);
          padding: var(--space-sm) var(--space-md);
        }
        .gender-filter .btn:hover {
          background: var(--color-surface-light);
          color: var(--color-text);
        }
        .gender-filter .btn-check:checked + .btn {
          background: var(--color-accent);
          border-color: var(--color-accent);
          color: var(--color-text-on-accent);
        }
        .gender-filter .btn-check:focus-visible + .btn {
          box-shadow: none;
          outline: 2px solid var(--color-accent-light);
          outline-offset: 2px;
        }
      `}</style>
    </>
  );
}
