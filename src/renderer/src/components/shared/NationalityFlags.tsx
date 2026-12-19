import type { ActorRef, Nationality } from "../../types";
import NationalityFlag from "./NationalityFlag";

interface NationalityFlagsProps {
  actors: ActorRef[];
  className?: string;
}

interface FlagGroup {
  nationality: Nationality;
  actorNames: string[];
}

function femaleNationalityGroups(actors: ActorRef[]): FlagGroup[] {
  const groups = new Map<string, FlagGroup>();
  const seen = new Set<string>();
  for (const actor of actors) {
    if (seen.has(actor.id)) continue;
    seen.add(actor.id);
    if (actor.gender !== "female" || !actor.nationality) continue;
    const { code } = actor.nationality;
    const group = groups.get(code) ?? { nationality: actor.nationality, actorNames: [] };
    group.actorNames.push(actor.name);
    groups.set(code, group);
  }
  return [...groups.values()];
}

export default function NationalityFlags({ actors, className }: NationalityFlagsProps) {
  const groups = femaleNationalityGroups(actors);

  if (groups.length === 0) return null;

  return (
    <>
      <ul className={className ? `nationality-flags ${className}` : "nationality-flags"}>
        {groups.map(({ nationality, actorNames }) => (
          <li key={nationality.code}>
            <NationalityFlag
              nationality={nationality}
              label={`${nationality.displayName}: ${actorNames.join(", ")}`}
            />
          </li>
        ))}
      </ul>
      <style>{`
        .nationality-flags {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: var(--space-xs);
        }
        .nationality-flags li {
          display: flex;
        }
      `}</style>
    </>
  );
}
