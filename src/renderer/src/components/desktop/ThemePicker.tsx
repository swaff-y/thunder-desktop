import { THEME_PREFERENCES, type ThemePreference } from "../../../../shared/settings";

const THEME_LABELS: Record<ThemePreference, string> = {
  system: "System",
  original: "Original",
  light: "Light",
  dark: "Dark",
};

interface ThemePickerProps {
  value: ThemePreference;
  onChange: (preference: ThemePreference) => void;
}

export default function ThemePicker({ value, onChange }: ThemePickerProps): React.JSX.Element {
  return (
    <div className="theme-picker">
      {THEME_PREFERENCES.map((preference) => (
        <label
          key={preference}
          className={`theme-segment ${value === preference ? "selected" : ""}`}
        >
          <input
            type="radio"
            name="theme"
            value={preference}
            checked={value === preference}
            onChange={() => onChange(preference)}
            className="visually-hidden"
          />
          {THEME_LABELS[preference]}
        </label>
      ))}

      <style>{`
        .theme-picker {
          display: flex;
          border: 1px solid var(--color-accent);
          border-radius: var(--radius-lg);
          overflow: hidden;
        }
        .theme-segment {
          flex: 1;
          padding: 10px 4px;
          text-align: center;
          font-size: var(--text-body-sm);
          font-weight: var(--weight-semibold);
          color: var(--color-accent);
          cursor: pointer;
          white-space: nowrap;
        }
        .theme-segment.selected {
          background: var(--color-accent);
          color: var(--color-text-on-accent);
        }
        .theme-segment:active:not(.selected) {
          opacity: 0.7;
        }
        .theme-segment:has(:focus-visible) {
          outline: 2px solid var(--color-accent-light);
          outline-offset: -2px;
        }
      `}</style>
    </div>
  );
}
