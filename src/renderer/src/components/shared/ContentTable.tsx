import { Link } from "react-router-dom";
import type { ContentRecord, RecordRef } from "../../types";
import { catalogueRoute } from "../chat/entity-routes";
import FranchiseChip from "./FranchiseChip";

interface SourceField {
  key: "series" | "movie" | "webscene";
  label: string;
}

const SOURCE_FIELDS: SourceField[] = [
  { key: "series", label: "Series" },
  { key: "movie", label: "Movie" },
  { key: "webscene", label: "Webscene" },
];

interface ContentTableProps {
  record: ContentRecord;
}

export default function ContentTable({ record }: ContentTableProps) {
  return (
    <div className="content-table">
      <div className="content-table-row">
        <div className="content-table-col">
          {SOURCE_FIELDS.map((field) => (
            <SourceLink key={field.key} field={field} value={record[field.key]} />
          ))}
          {record.franchise && (
            <div className="content-field">
              <span className="field-label">Franchise:</span>
              <FranchiseChip franchise={record.franchise} />
            </div>
          )}
          {record.actors?.length > 0 && (
            <div className="content-field">
              <span className="field-label">Actors:</span>
              <div className="field-links">
                {record.actors.map((actor) => (
                  <Link key={actor.id} to={`/actors/${actor.id}`}>
                    {actor.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="content-table-col">
          {record.tags?.length > 0 && (
            <div className="content-field">
              <span className="field-label">Tags:</span>
              <div className="field-links">
                {record.tags.map((tag) => (
                  <Link key={tag.id} to={`/tags/${tag.id}`}>
                    {tag.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{sharedStyles}</style>
    </div>
  );
}

interface SourceLinkProps {
  field: SourceField;
  value: RecordRef | undefined;
}

function SourceLink({ field, value }: SourceLinkProps) {
  const route = value && catalogueRoute(field.key, value.id);
  if (!value || !route) return null;

  return (
    <div className="content-field">
      <span className="field-label">{field.label}:</span>
      <Link to={route}>{value.name}</Link>
    </div>
  );
}

const sharedStyles = `
  .content-table-row {
    display: flex;
    gap: var(--space-md);
  }
  .content-table-col {
    flex: 1;
  }
  .content-field {
    margin-bottom: var(--space-sm);
  }
  .field-label {
    font-size: var(--text-body-sm);
    color: var(--color-text-muted);
    display: block;
    margin-bottom: 2px;
  }
  .field-links {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .field-links a,
  .content-field a {
    font-size: var(--text-body-sm);
    color: var(--color-accent);
  }
  .field-links a:hover,
  .content-field a:hover {
    color: var(--color-accent-light);
  }
`;
