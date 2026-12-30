import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CategoryItem, PaginatedResponse } from "../../types";
import CategoryList from "../CategoryList";

const fetchCategoryItems = vi.fn();
const trackEntityClick = vi.fn();
const fetchNationalities = vi.fn();

vi.mock("../../api/halo", () => ({
  fetchCategoryItems: (...args: unknown[]) => fetchCategoryItems(...args),
  trackEntityClick: (...args: unknown[]) => trackEntityClick(...args),
  fetchNationalities: () => fetchNationalities(),
}));

vi.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

// The list only needs the sentinel to exist; nothing here scrolls, so the
// observer never has to fire.
class NoopObserver {
  observe = vi.fn();
  disconnect = vi.fn();
}
vi.stubGlobal("IntersectionObserver", NoopObserver);

function page(
  data: CategoryItem[],
  lastEvaluatedKey?: { id: string }
): PaginatedResponse<CategoryItem> {
  return { data, meta: { last_evaluated_key: lastEvaluatedKey } } as PaginatedResponse<CategoryItem>;
}

const AUSTRALIAN = { code: "AU", displayName: "Australian" };
const BRITISH = { code: "GB", displayName: "British" };

const ANNA: CategoryItem = {
  id: "1",
  name: "Anna",
  description: "",
  url: "https://halo.test/anna.jpg",
  status: "processed",
  gender: "female",
};

function Search() {
  return <output data-testid="search">{useLocation().search}</output>;
}

function renderCategory(category: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/${category}`]}>
        <Search />
        <Routes>
          <Route path="/:category" element={<CategoryList />} />
          <Route path="/:category/:id" element={<div>detail page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function genderParams(): Array<string | null | undefined> {
  return fetchCategoryItems.mock.calls.map((call) => call[1].gender);
}

beforeEach(() => {
  fetchCategoryItems.mockReset();
  trackEntityClick.mockReset();
  fetchCategoryItems.mockResolvedValue(page([ANNA]));
  fetchNationalities.mockReset();
  fetchNationalities.mockResolvedValue([AUSTRALIAN, BRITISH]);
  // jsdom has no modal dialogs; open, close and the close event are all these need.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});

describe("CategoryList gender filter", () => {
  it("mounts on All and sends no gender", async () => {
    renderCategory("actors");

    await screen.findByText("Anna");
    expect(screen.getByRole("radio", { name: "All" })).toBeChecked();
    expect(fetchCategoryItems).toHaveBeenCalledTimes(1);
    expect(fetchCategoryItems.mock.calls[0][1].gender).toBeNull();
  });

  it("sends the literal once when a segment is picked, and drops it again on All", async () => {
    renderCategory("actors");
    await screen.findByText("Anna");

    await userEvent.click(screen.getByRole("radio", { name: "Female" }));
    await waitFor(() => expect(fetchCategoryItems).toHaveBeenCalledTimes(2));
    expect(genderParams()).toEqual([null, "female"]);

    await userEvent.click(screen.getByRole("radio", { name: "All" }));
    await waitFor(() => expect(fetchCategoryItems).toHaveBeenCalledTimes(3));
    expect(genderParams()).toEqual([null, "female", null]);
  });

  it("keeps the controls mounted while the new selection is in flight", async () => {
    renderCategory("actors");
    await screen.findByText("Anna");

    let release: (value: PaginatedResponse<CategoryItem>) => void = () => {};
    fetchCategoryItems.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );

    await userEvent.click(screen.getByRole("radio", { name: "Male" }));

    expect(screen.getByRole("radiogroup", { name: /gender/i })).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();

    release(page([]));
    await screen.findByText("No male actors");
  });

  it("holds back the empty state while a short page still has a cursor", async () => {
    fetchCategoryItems.mockResolvedValue(page([], { id: "next" }));
    renderCategory("actors");

    await waitFor(() => expect(fetchCategoryItems).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText(/^No /)).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Load More" })).toBeInTheDocument();
  });

  it("names both filters in the empty state", async () => {
    fetchCategoryItems.mockResolvedValue(page([]));
    renderCategory("actors");
    await screen.findByText("No items");

    await userEvent.type(screen.getByRole("textbox"), "anna");
    await userEvent.click(screen.getByRole("radio", { name: "Female" }));

    await screen.findByText('No female actors starting with "anna"');
    await waitFor(() => {
      const last = fetchCategoryItems.mock.calls.at(-1)?.[1];
      expect(last).toMatchObject({ filter: "anna", gender: "female" });
    });
  });

  it("renders no gender control for tags and leaves the request unchanged", async () => {
    renderCategory("tags");
    await screen.findByText("Anna");

    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(fetchCategoryItems.mock.calls[0][1].gender).toBeNull();
  });
});

/**
 * TD-096: halo defines `PUT /v1/{type}/{id}/click` for every category but
 * franchise, so the one card tap that must send nothing is the franchise one.
 */
describe("CategoryList franchises", () => {
  const TIDEWATER: CategoryItem = {
    id: "f-1",
    name: "Tidewater",
    description: "",
    url: "https://halo.test/tidewater.jpg",
    status: "processed",
  };

  beforeEach(() => {
    fetchCategoryItems.mockResolvedValue(page([TIDEWATER]));
  });

  it("lists franchises off halo's singular path, with no gender control", async () => {
    renderCategory("franchises");
    await screen.findByText("Tidewater");

    expect(fetchCategoryItems.mock.calls[0][0]).toBe("franchise");
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(fetchCategoryItems.mock.calls[0][1].gender).toBeNull();
  });

  it("names the category in the filter-matched-nothing message", async () => {
    fetchCategoryItems.mockResolvedValue(page([]));
    renderCategory("franchises");
    await screen.findByText("No items");

    await userEvent.type(screen.getByRole("textbox"), "zzz");

    await screen.findByText('No franchises starting with "zzz"');
  });

  it("tracks no click when a franchise card is tapped", async () => {
    renderCategory("franchises");

    await userEvent.click(await screen.findByText("Tidewater"));

    expect(trackEntityClick).not.toHaveBeenCalled();
  });

  it("still tracks the click on a category halo has a /click for", async () => {
    fetchCategoryItems.mockResolvedValue(page([ANNA]));
    renderCategory("actors");

    await userEvent.click(await screen.findByText("Anna"));

    expect(trackEntityClick).toHaveBeenCalledWith("actor", "1");
  });
});

describe("CategoryList webscenes", () => {
  function webscene(images: CategoryItem["images"]): CategoryItem {
    return { id: "w-1", name: "Harbour Chase", description: "", images };
  }

  it("draws the first processed slot, skipping an awaiting one ahead of it", async () => {
    fetchCategoryItems.mockResolvedValue(
      page([
        webscene([
          { url: null, status: "awaiting" },
          { url: "https://halo.test/chase.jpg", status: "processed" },
        ]),
      ])
    );
    renderCategory("webscenes");

    const image = await screen.findByRole("img", { name: "Harbour Chase" });
    expect(image).toHaveAttribute("src", "https://halo.test/chase.jpg");
  });

  it("shows a placeholder in place of a thumbnail whose url has expired", async () => {
    fetchCategoryItems.mockResolvedValue(
      page([webscene([{ url: "https://halo.test/chase.jpg", status: "processed" }])])
    );
    renderCategory("webscenes");

    fireEvent.error(await screen.findByRole("img", { name: "Harbour Chase" }));

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("No Image")).toBeInTheDocument();
  });

  it("shows the placeholder when no slot is processed", async () => {
    fetchCategoryItems.mockResolvedValue(
      page([
        webscene([
          { url: null, status: "awaiting" },
          { url: null, status: "processing" },
          { url: null, status: "failed" },
        ]),
      ])
    );
    renderCategory("webscenes");

    await screen.findByText("Harbour Chase");
    expect(screen.getByText("Processing...")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("renders a webscene with no record and no slots", async () => {
    fetchCategoryItems.mockResolvedValue(page([webscene([])]));
    renderCategory("webscenes");

    await screen.findByText("Harbour Chase");
    expect(screen.getByText("Processing...")).toBeInTheDocument();
  });

  it("still draws an actor's avatar", async () => {
    renderCategory("actors");

    const image = await screen.findByRole("img", { name: "Anna" });
    expect(image).toHaveAttribute("src", "https://halo.test/anna.jpg");
  });
});

describe("CategoryList actor nationality", () => {
  const AUSTRALIAN = { code: "AU", displayName: "Australian" };
  const AU_FLAG = "\u{1F1E6}\u{1F1FA}";

  it("shows the flag with the demonym as its name and title", async () => {
    fetchCategoryItems.mockResolvedValue(page([{ ...ANNA, nationality: AUSTRALIAN }]));
    renderCategory("actors");

    const flag = await screen.findByRole("img", { name: "Australian" });

    expect(flag).toHaveTextContent(AU_FLAG);
    expect(flag).toHaveAttribute("title", "Australian");
    expect(fetchCategoryItems).toHaveBeenCalledTimes(1);
  });

  it("shows no flag for a null or absent nationality", async () => {
    fetchCategoryItems.mockResolvedValue(
      page([
        { ...ANNA, nationality: null },
        { ...ANNA, id: "2", name: "Bea" },
      ])
    );
    renderCategory("actors");

    await screen.findByText("Bea");

    const imageNames = screen.getAllByRole("img").map((image) => image.getAttribute("alt"));
    expect(imageNames).toEqual(["Anna", "Bea"]);
  });

  it("shows no flag on a movie that carries a nationality", async () => {
    fetchCategoryItems.mockResolvedValue(page([{ ...ANNA, nationality: AUSTRALIAN }]));
    renderCategory("movies");

    await screen.findByText("Anna");

    expect(screen.queryByRole("img", { name: "Australian" })).not.toBeInTheDocument();
  });

});

/** TD-128: the URL is the selection, so a flag's `/actors?nationality=GB` opens the list filtered. */
describe("CategoryList nationality filter", () => {
  function nationalityParams(): Array<string | null | undefined> {
    return fetchCategoryItems.mock.calls.map((call) => call[1].nationality);
  }

  it("sends no nationality without the parameter", async () => {
    renderCategory("actors");
    await screen.findByText("Anna");

    expect(nationalityParams()).toEqual([null]);
    expect(
      await screen.findByRole("button", { name: "Filter actors by nationality: All nationalities" })
    ).toBeInTheDocument();
  });

  it("opens filtered from the URL, naming the nationality once the options arrive", async () => {
    renderCategory("actors?nationality=gb");
    await screen.findByText("Anna");

    expect(nationalityParams()).toEqual(["GB"]);
    expect(
      await screen.findByRole("button", { name: "Filter actors by nationality: British" })
    ).toBeInTheDocument();
  });

  it("ignores a parameter that is not a region code", async () => {
    renderCategory("actors?nationality=britain");
    await screen.findByText("Anna");

    expect(nationalityParams()).toEqual([null]);
  });

  it("drops a well-formed code Halo does not list once the options arrive", async () => {
    renderCategory("actors?nationality=ZZ");

    expect(
      await screen.findByRole("button", { name: "Filter actors by nationality: All nationalities" })
    ).toBeInTheDocument();
    await waitFor(() => expect(nationalityParams().at(-1)).toBeNull());
  });

  it("never sends a nationality for a category without the picker", async () => {
    renderCategory("movies?nationality=GB");
    await screen.findByText("Anna");

    expect(nationalityParams()).toEqual([null]);
    expect(screen.queryByRole("button", { name: /nationality/ })).not.toBeInTheDocument();
  });

  it("puts a choice in the URL and the query, and All clears both", async () => {
    const user = userEvent.setup();
    renderCategory("actors");
    await screen.findByText("Anna");

    await user.click(await screen.findByRole("button", { name: /nationality: All/ }));
    await user.click(screen.getByRole("button", { name: "Australian" }));
    expect(screen.getByTestId("search")).toHaveTextContent("?nationality=AU");
    await waitFor(() => expect(nationalityParams().at(-1)).toBe("AU"));

    await user.click(screen.getByRole("button", { name: /nationality: Australian/ }));
    await user.click(screen.getByRole("button", { name: "All nationalities" }));
    expect(screen.getByTestId("search")).toBeEmptyDOMElement();
    await waitFor(() => expect(nationalityParams().at(-1)).toBeNull());
  });

  it("narrows the options to the search, and empties the search on close", async () => {
    const user = userEvent.setup();
    renderCategory("actors");
    await screen.findByText("Anna");

    await user.click(await screen.findByRole("button", { name: /nationality: All/ }));
    await user.type(screen.getByRole("searchbox", { name: "Search nationalities" }), "brit");
    expect(screen.getByRole("button", { name: "British" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Australian" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "British" }));
    await user.click(screen.getByRole("button", { name: /nationality: British/ }));
    expect(screen.getByRole("searchbox", { name: "Search nationalities" })).toHaveValue("");
  });

  it("closes on Escape and hands focus back to the opener", async () => {
    const user = userEvent.setup();
    renderCategory("actors");
    await screen.findByText("Anna");

    const trigger = await screen.findByRole("button", { name: /nationality: All/ });
    trigger.focus();
    await user.keyboard("{Enter}");
    const dialog = screen.getByRole("dialog", { name: "Filter actors by nationality" });
    expect(dialog).toHaveAttribute("open");

    await user.click(screen.getByRole("searchbox", { name: "Search nationalities" }));
    await user.keyboard("{Escape}");

    expect(dialog).not.toHaveAttribute("open");
    expect(trigger).toHaveFocus();
    expect(screen.getByTestId("search")).toBeEmptyDOMElement();
  });

  it("names the nationality in the empty state", async () => {
    fetchCategoryItems.mockResolvedValue(page([]));
    renderCategory("actors?nationality=GB");

    await screen.findByText("No British actors");
  });

  it("names nationality and gender together", async () => {
    fetchCategoryItems.mockResolvedValue(page([]));
    renderCategory("actors?nationality=GB");
    await screen.findByText("No British actors");

    await userEvent.click(screen.getByRole("radio", { name: "Female" }));

    await screen.findByText("No British female actors");
  });

  it("opens Actors filtered from a tile's flag without opening the actor", async () => {
    fetchCategoryItems.mockResolvedValue(page([{ ...ANNA, nationality: BRITISH }]));
    renderCategory("actors");

    await userEvent.click(await screen.findByRole("link", { name: "British" }));

    expect(screen.getByTestId("search")).toHaveTextContent("?nationality=GB");
    expect(screen.queryByText("detail page")).not.toBeInTheDocument();
    expect(trackEntityClick).not.toHaveBeenCalled();
  });
});
