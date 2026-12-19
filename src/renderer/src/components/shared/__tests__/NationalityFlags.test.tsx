import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import NationalityFlags from "../NationalityFlags";
import type { ActorRef, Nationality } from "../../../types";

const fetchEntity = vi.fn();

vi.mock("../../../api/halo", () => ({
  fetchEntity: (...args: unknown[]) => fetchEntity(...args),
}));

const AU: Nationality = { code: "AU", displayName: "Australian" };
const US: Nationality = { code: "US", displayName: "American" };
const AU_FLAG = "\u{1F1E6}\u{1F1FA}";

function actor(
  id: string,
  name: string,
  gender: ActorRef["gender"],
  nationality: Nationality | null
): ActorRef {
  return { id, name, url: null, imageKey: id, imageVersion: 1, gender, nationality };
}

beforeEach(() => {
  fetchEntity.mockReset();
});

describe("NationalityFlags", () => {
  it("shows one flag per nationality in actor order", () => {
    render(
      <NationalityFlags actors={[actor("a1", "Anna", "female", AU), actor("a2", "Bea", "female", US)]} />
    );

    const flags = screen.getAllByRole("img");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(flags[0]).toHaveAccessibleName("Australian: Anna");
    expect(flags[0]).toHaveTextContent(AU_FLAG);
    expect(flags[1]).toHaveAccessibleName("American: Bea");
    expect(fetchEntity).not.toHaveBeenCalled();
  });

  it("merges actors sharing a nationality into one flag", () => {
    render(
      <NationalityFlags
        actors={[
          actor("a1", "Anna", "female", AU),
          actor("a2", "Bea", "female", AU),
          actor("a3", "Cat", "female", US),
        ]}
      />
    );

    const flags = screen.getAllByRole("img");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(flags[0]).toHaveAccessibleName("Australian: Anna, Bea");
    expect(flags[1]).toHaveAccessibleName("American: Cat");
  });

  it("shows nothing for a male actor or a female with no nationality", () => {
    render(
      <NationalityFlags
        actors={[
          actor("a1", "Adam", "male", AU),
          actor("a2", "Bea", "female", null),
          actor("a3", "Cat", "female", AU),
        ]}
      />
    );

    const flags = screen.getAllByRole("img");
    expect(flags).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(flags[0]).toHaveAccessibleName("Australian: Cat");
  });

  it("names a repeated actor once", () => {
    render(<NationalityFlags actors={[actor("a1", "Anna", "female", AU), actor("a1", "Anna", "female", AU)]} />);

    const flags = screen.getAllByRole("img");
    expect(flags).toHaveLength(1);
    expect(flags[0]).toHaveAccessibleName("Australian: Anna");
  });

  it("renders nothing for actors with no female nationality", () => {
    const { container } = render(<NationalityFlags actors={[actor("a1", "Adam", "male", null)]} />);

    expect(container).toBeEmptyDOMElement();
    expect(fetchEntity).not.toHaveBeenCalled();
  });

  it("renders nothing for a record with no actors", () => {
    const { container } = render(<NationalityFlags actors={[]} />);

    expect(container.firstChild).toBeNull();
    expect(fetchEntity).not.toHaveBeenCalled();
  });
});
