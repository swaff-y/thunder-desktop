import { useId } from "react";
import { hasRecordUpdate, type RecordUpdateFields } from "./record-update";

/** How tall a multiline field stands before it scrolls itself. */
const FIELD_LINES = 3;

type FormField = {
  name: keyof RecordUpdateFields;
  label: string;
  /** The actor and tag fields carry one value per line. */
  multiline: boolean;
};

const FIELDS: readonly FormField[] = [
  { name: "recordId", label: "Record ID", multiline: false },
  { name: "name", label: "Name", multiline: false },
  { name: "maleActors", label: "Male actors", multiline: true },
  { name: "femaleActors", label: "Female actors", multiline: true },
  { name: "tags", label: "Tags", multiline: true },
];

type RecordUpdateFormProps = {
  fields: RecordUpdateFields;
  onChange: (fields: RecordUpdateFields) => void;
  onSubmit: () => void;
  inert: boolean;
};

/**
 * TD-131, as web did in WT-020. Nothing here asks anything: Submit hands the
 * panel the fields, the panel makes the composed block its draft, and the
 * user reads it and presses Ask.
 */
export default function RecordUpdateForm({
  fields,
  onChange,
  onSubmit,
  inert,
}: RecordUpdateFormProps): React.JSX.Element {
  const idPrefix = useId();
  const isFilled = hasRecordUpdate(fields);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (isFilled) onSubmit();
  }

  return (
    <form
      className="record-update"
      aria-label="Record update"
      onSubmit={handleSubmit}
      inert={inert}
    >
      <div className="record-update-fields">
        {FIELDS.map((field) => {
          const id = `${idPrefix}-${field.name}`;
          const value = fields[field.name];
          function handleChange(
            event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
          ): void {
            onChange({ ...fields, [field.name]: event.target.value });
          }
          return (
            <div key={field.name} className="record-update-field">
              <label htmlFor={id} className="record-update-label">
                {field.label}
              </label>
              {field.multiline ? (
                <textarea
                  id={id}
                  className="record-update-input"
                  rows={FIELD_LINES}
                  value={value}
                  onChange={handleChange}
                />
              ) : (
                <input
                  id={id}
                  className="record-update-input"
                  type="text"
                  autoComplete="off"
                  // The composer the user was in has just gone, so the
                  // keyboard is handed the first field rather than left
                  // on the pill.
                  autoFocus={field.name === "recordId"}
                  value={value}
                  onChange={handleChange}
                />
              )}
            </div>
          );
        })}
      </div>
      <button type="submit" className="chat-submit record-update-submit" disabled={!isFilled}>
        Submit
      </button>
      <style>{`
        /* Takes the composer's place, so it caps itself and scrolls rather
           than pushing the transcript out of a short drawer. */
        .record-update {
          display: flex;
          flex: 0 1 auto;
          flex-direction: column;
          gap: var(--space-sm);
          min-height: 0;
          padding: var(--space-md);
        }
        .record-update-fields {
          display: flex;
          flex-direction: column;
          gap: var(--space-sm);
          max-height: 50vh;
          min-height: 0;
          overflow-y: auto;
        }
        .record-update-field {
          display: flex;
          flex-direction: column;
          gap: var(--space-xs);
        }
        .record-update-label {
          color: var(--color-text-muted);
          font-size: var(--text-caption);
        }
        .record-update-input {
          background: var(--color-bg-alt);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-md);
          color: var(--color-text);
          font-family: inherit;
          font-size: var(--text-body-sm);
          line-height: 1.4;
          padding: var(--space-sm) var(--space-md);
          resize: none;
        }
        .record-update-input:focus {
          border-color: var(--color-accent);
          outline: none;
        }
        .record-update-submit {
          align-self: flex-end;
        }
      `}</style>
    </form>
  );
}
