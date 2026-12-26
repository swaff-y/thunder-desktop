import { describe, expect, it } from "vitest";
import { render as renderInDom, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import NationalityFlags from "../NationalityFlags";
import type { Nationality } from "../../../types";
import { actorRef } from "../../../types/__tests__/fixtures";

const AU: Nationality = { code: "AU", displayName: "Australian" };
const US: Nationality = { code: "US", displayName: "American" };
const AU_FLAG = "\u{1F1E6}\u{1F1FA}";

function actor(id: string, name: string, gender: "female" | "male", nationality: Nationality | null) {
  return actorRef(id, name, { gender, nationality });
}

// Each flag is a router link, so it needs a router around it.
function render(ui: ReactElement) {
  return renderInDom(<MemoryRouter>{ui}</MemoryRouter>);
}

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

  it("renders nothing for a record with no actors", () => {
    const { container } = render(<NationalityFlags actors={[]} />);

    expect(container.firstChild).toBeNull();
  });

  it("links each flag to Actors filtered by its nationality", () => {
    render(<NationalityFlags actors={[actor("a1", "Anna", "female", AU), actor("a2", "Bea", "female", US)]} />);

    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAccessibleName("Australian: Anna");
    expect(links[0]).toHaveAttribute("href", "/actors?nationality=AU");
    expect(links[1]).toHaveAttribute("href", "/actors?nationality=US");
  });
});
