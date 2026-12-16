import { describe, expect, it } from "vitest";
import {
  canDropOnColumn,
  contentSearchSchema,
  contentStatus,
  contentSummary,
  DEFAULT_PAGE_TITLE,
  displayPageTitle,
  editorPageTitle,
  filterPageSearchResults,
  filterPages,
  groupPages,
  hasFilters,
  isQuiet,
  quietFor,
  visibleBoardBuckets,
  pageTreeIds,
  pageTypeIcons,
  persistedPageTitle,
  subpageTypeIcons,
  relativeTime,
  compareIndexPages,
  sortPages,
  type ContentPage,
  type ContentProperties,
  type Property,
} from "./content";

const page = (
  title: string,
  overrides: Partial<ContentPage> = {},
): ContentPage => ({
  id: title.toLowerCase(),
  title,
  parentId: null,
  order: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  deletedAt: null,
  revision: 0,
  preview: "",
  statusId: "idea",
  typeIds: [],
  tagIds: [],
  subpageTypeIds: [],
  position: 0,
  pinned: false,
  ...overrides,
});

const properties: ContentProperties = {
  statuses: [
    { id: "idea", name: "Idea", color: "slate", position: 0 },
    { id: "published", name: "Published", color: "green", position: 1 },
  ],
  types: [
    { id: "video", name: "YouTube video", color: "red", position: 0 },
    { id: "post", name: "Blog post", color: "blue", position: 1 },
  ],
  tags: [{ id: "sqlite", name: "sqlite", color: "blue", position: 0 }],
  subpageTypes: [
    { id: "website", name: "Website", color: "blue", position: 0 },
    { id: "video", name: "Video", color: "red", position: 1 },
  ],
};

describe("filterPages", () => {
  const pages = [
    page("Stream plan", { typeIds: ["video"], tagIds: ["sqlite"] }),
    page("Blog draft", { statusId: "published" }),
  ];

  it("matches titles case-insensitively", () => {
    expect(filterPages(pages, { q: "STREAM" }).map((item) => item.title)).toEqual([
      "Stream plan",
    ]);
  });

  it("treats each list as any-of and the lists as all-of", () => {
    expect(filterPages(pages, { status: ["published"] }).map((item) => item.title)).toEqual([
      "Blog draft",
    ]);
    expect(
      filterPages(pages, { status: ["idea", "published"] }).map((item) => item.title),
    ).toEqual(["Stream plan", "Blog draft"]);
    expect(filterPages(pages, { status: ["idea"], type: ["video"] })).toHaveLength(1);
    expect(filterPages(pages, { status: ["published"], type: ["video"] })).toHaveLength(0);
    expect(filterPages(pages, { tag: ["sqlite"] }).map((item) => item.title)).toEqual([
      "Stream plan",
    ]);
  });

  it("matches a page carrying any of the selected types", () => {
    const crossover = page("Crossover", { typeIds: ["video", "post"] });
    expect(filterPages([crossover], { type: ["video"] })).toHaveLength(1);
    expect(filterPages([crossover], { type: ["post"] })).toHaveLength(1);
    expect(filterPages([crossover], { type: ["video", "post"] })).toHaveLength(1);
    expect(filterPages([crossover], { type: ["sqlite"] })).toHaveLength(0);
  });

  it("returns everything when nothing is selected", () => {
    expect(filterPages(pages, {})).toHaveLength(2);
    expect(hasFilters({})).toBe(false);
    expect(hasFilters({ tag: ["sqlite"] })).toBe(true);
    expect(hasFilters({ tree: "root" })).toBe(true);
    expect(hasFilters({ q: "  " })).toBe(false);
  });

  it("keeps a selected page and all of its descendants", () => {
    const pages = [
      page("Root", { id: "root" }),
      page("Child", { id: "child", parentId: "root" }),
      page("Grandchild", { id: "grandchild", parentId: "child" }),
      page("Other", { id: "other" }),
    ];

    expect(filterPages(pages, { tree: "root" }).map((item) => item.id)).toEqual([
      "root",
      "child",
      "grandchild",
    ]);
    expect([...pageTreeIds(pages, "missing")]).toEqual([]);
  });

  it("stops when malformed parent links form a cycle", () => {
    const pages = [
      page("Root", { id: "root", parentId: "child" }),
      page("Child", { id: "child", parentId: "root" }),
    ];

    expect([...pageTreeIds(pages, "root")].sort()).toEqual(["child", "root"]);
  });

  it("keeps a body-search match inside the selected tree when its parent did not match", () => {
    const root = page("Root", { id: "root" });
    const child = page("Different title", { id: "child", parentId: "root" });
    const outside = page("Outside match", { id: "outside" });

    expect(
      filterPageSearchResults([child, outside], [root, child, outside], {
        q: "body phrase",
        tree: "root",
      }, properties).map((item) => item.id),
    ).toEqual(["child"]);
  });

  it("treats a blank stored title as Untitled when searching", () => {
    const untitled = page("", { id: "blank" });
    expect(filterPages([untitled], { q: "untitled" }).map((item) => item.id)).toEqual([
      "blank",
    ]);
  });
});

describe("Pages archive filtering", () => {
  const archiveProperties: ContentProperties = {
    ...properties,
    statuses: [...properties.statuses, {
      id: "archive", name: " Archived ", color: "slate", position: 2,
    }],
  };
  const active = page("Active", { typeIds: ["video"], tagIds: ["sqlite"] });
  const archived = page("Archived", {
    statusId: "archive", typeIds: ["video"], tagIds: ["sqlite"],
  });
  const child = page("Child", { parentId: archived.id, statusId: null });
  const pages = [active, archived, child];
  const filter = (search = {}) =>
    filterPageSearchResults(pages, pages, search, archiveProperties);

  it("hides archived notes by default and restores hiding after toggling off", () => {
    expect(filter().map((item) => item.id)).toEqual([active.id]);
    expect(filter({ archived: "show" }).map((item) => item.id)).toEqual(pages.map((item) => item.id));
    expect(filter({ archived: undefined }).map((item) => item.id)).toEqual([active.id]);
  });

  it("reveals an explicitly selected Archived status, like Board", () => {
    expect(filter({ status: ["archive"] })).toEqual([archived]);
    expect(filter({ status: ["idea", "archive"] })).toEqual([active, archived]);
    expect(filter({ archived: "show", status: ["idea"] })).toEqual([active]);
  });

  it("combines archive visibility with types, tags, tree and sorting", () => {
    const search = { archived: "show" as const, type: ["video"], tag: ["sqlite"], tree: archived.id };
    expect(filter(search)).toEqual([archived]);
    expect(filter({ ...search, archived: undefined })).toEqual([]);
    expect(filter({ ...search, tag: ["missing"] })).toEqual([]);
    expect(sortPages(filter({ archived: "show" }), "title").map((item) => item.id))
      .toEqual([active.id, archived.id, child.id]);
  });

  it("filters body-search matches without applying title search again", () => {
    expect(filter({ q: "body-only phrase" })).toEqual([active]);
    expect(filter({ q: "body-only phrase", archived: "show" })).toEqual(pages);
  });

  it("uses status names rather than assuming a fixed Archived id", () => {
    expect(filterPageSearchResults(pages, pages, {}, properties)).toEqual(pages);
  });

  it("hides a matched grandchild when its archived ancestor did not match the search", () => {
    const grandchild = page("Grandchild", { parentId: child.id, statusId: null });
    const hierarchy = [...pages, grandchild];
    expect(filterPageSearchResults([grandchild], hierarchy, { q: "body phrase" }, archiveProperties))
      .toEqual([]);
    expect(filterPageSearchResults([grandchild], hierarchy, { q: "body phrase", archived: "show" }, archiveProperties))
      .toEqual([grandchild]);
    expect(filterPageSearchResults([grandchild], hierarchy, { tree: child.id }, archiveProperties))
      .toEqual([]);
  });

  it("uses newer search statuses while the hierarchy is still refreshing", () => {
    const oldParent = { ...archived, statusId: "idea" };
    const freshParent = { ...archived, updatedAt: "2026-01-02T00:00:00.000Z" };
    expect(filterPageSearchResults([freshParent, child], [oldParent, child], {}, archiveProperties))
      .toEqual([]);
    const unarchived = { ...freshParent, statusId: "idea" };
    expect(filterPageSearchResults([unarchived, child], [archived, child], {}, archiveProperties))
      .toEqual([unarchived, child]);
  });

  it("does not let older search statuses override a newer hierarchy", () => {
    const oldParent = { ...archived, statusId: "idea" };
    const freshParent = { ...archived, updatedAt: "2026-01-02T00:00:00.000Z" };
    expect(filterPageSearchResults([oldParent, child], [freshParent, child], {}, archiveProperties))
      .toEqual([]);
    const unarchived = { ...freshParent, statusId: "idea" };
    expect(filterPageSearchResults([archived, child], [unarchived, child], {}, archiveProperties))
      .toEqual([archived, child].map((item) => item.id === archived.id ? { ...item, statusId: "idea" } : item));
  });
});

describe("compareIndexPages", () => {
  it("keeps pinned pages above unpinned siblings without rewriting their order", () => {
    const laterPinned = page("Later", { order: 2, pinned: true });
    const earlier = page("Earlier", { order: 0 });
    const middle = page("Middle", { order: 1 });
    expect(
      [laterPinned, earlier, middle].sort(compareIndexPages).map((item) => item.title),
    ).toEqual(["Later", "Earlier", "Middle"]);
  });

  it("orders pinned pages among themselves by display order", () => {
    const second = page("Second", { order: 2, pinned: true });
    const first = page("First", { order: 0, pinned: true });
    expect([second, first].sort(compareIndexPages).map((item) => item.title)).toEqual([
      "First",
      "Second",
    ]);
  });
});

describe("sortPages", () => {
  const pages = [
    page("Beta", { position: 2, updatedAt: "2026-03-01T00:00:00.000Z", createdAt: "2026-01-03T00:00:00.000Z" }),
    page("Alpha", { position: 1, updatedAt: "2026-02-01T00:00:00.000Z", createdAt: "2026-01-05T00:00:00.000Z" }),
  ];

  it("orders manually, then by recency, then by title", () => {
    expect(sortPages(pages, "manual").map((item) => item.title)).toEqual(["Alpha", "Beta"]);
    expect(sortPages(pages, "updated").map((item) => item.title)).toEqual(["Beta", "Alpha"]);
    expect(sortPages(pages, "created").map((item) => item.title)).toEqual(["Alpha", "Beta"]);
    expect(sortPages(pages, "title").map((item) => item.title)).toEqual(["Alpha", "Beta"]);
  });

  it("does not modify the given list", () => {
    const original = [...pages];
    sortPages(pages, "title");
    expect(pages).toEqual(original);
  });
});

describe("groupPages", () => {
  const pages = [
    page("Stream plan", { typeIds: ["video"], tagIds: ["sqlite"] }),
    page("Blog draft", { statusId: "published" }),
  ];

  it("keeps every status column, in the configured order", () => {
    expect(
      groupPages(pages, "status", properties).map((bucket) => [
        bucket.label,
        bucket.pages.length,
      ]),
    ).toEqual([
      ["Idea", 1],
      ["Published", 1],
    ]);
  });

  it("adds a trailing bucket for pages without a type or tag", () => {
    expect(groupPages(pages, "type", properties).map((bucket) => bucket.label)).toEqual([
      "YouTube video",
      "Blog post",
      "No type",
    ]);
    expect(groupPages(pages, "tag", properties).map((bucket) => bucket.label)).toEqual([
      "sqlite",
      "Untagged",
    ]);
    expect(
      groupPages([pages[0]!], "tag", properties).map((bucket) => bucket.label),
    ).toEqual(["sqlite"]);
  });

  it("shows a page with two types in both type columns", () => {
    const crossover = page("Crossover", { typeIds: ["video", "post"] });
    const buckets = groupPages([crossover], "type", properties);
    expect(buckets[0]!.pages.map((item) => item.title)).toEqual(["Crossover"]);
    expect(buckets[1]!.pages.map((item) => item.title)).toEqual(["Crossover"]);
    expect(buckets.map((bucket) => bucket.label)).toEqual([
      "YouTube video",
      "Blog post",
    ]);
  });

  it("hides empty columns on request", () => {
    const empty = groupPages([pages[0]!], "status", properties, { hideEmpty: true });
    expect(empty.map((bucket) => bucket.label)).toEqual(["Idea"]);
  });
});

describe("visibleBoardBuckets", () => {
  const boardProperties: ContentProperties = {
    ...properties,
    statuses: [
      ...properties.statuses,
      { id: "archive", name: "Archived", color: "slate", position: 2 },
    ],
  };
  const pages = [
    page("Draft"),
    page("Old post", { statusId: "archive" }),
  ];
  const buckets = groupPages(pages, "status", boardProperties);

  it("hides Archived by default and keeps other columns", () => {
    expect(
      visibleBoardBuckets(buckets, boardProperties, {}).map((bucket) => bucket.label),
    ).toEqual(["Idea", "Published"]);
  });

  it("shows Archived when requested or selected by a status filter", () => {
    expect(visibleBoardBuckets(buckets, boardProperties, { archived: "show" })).toEqual(
      buckets,
    );
    expect(visibleBoardBuckets(buckets, boardProperties, { status: ["archive"] })).toEqual(
      buckets,
    );
  });

  it("keeps an explicitly requested Archived column when it is empty and filled-only columns apply", () => {
    // Mirrors the board composition: group without hideEmpty, reveal
    // Archived, then drop empty columns except a requested Archived one.
    const onlyDraft = [page("Draft")];
    const grouped = groupPages(onlyDraft, "status", boardProperties);
    const visible = visibleBoardBuckets(
      grouped,
      boardProperties,
      { archived: "show" },
    );
    const filled = visible.filter(
      (bucket) => bucket.pages.length > 0 || bucket.id === "archive",
    );
    expect(filled.map((bucket) => bucket.label)).toContain("Archived");
  });

  it("does not hide a renamed status", () => {
    const renamed = {
      ...boardProperties,
      statuses: boardProperties.statuses.map((status) =>
        status.id === "archive" ? { ...status, name: "Past work" } : status,
      ),
    };
    expect(
      visibleBoardBuckets(groupPages(pages, "status", renamed), renamed, {}).map(
        (bucket) => bucket.label,
      ),
    ).toContain("Past work");
  });
});

describe("page title placeholder", () => {
  it("stores a blank editor title as empty rather than the default label", () => {
    expect(persistedPageTitle("")).toBe("");
    expect(persistedPageTitle("  ")).toBe("");
    expect(persistedPageTitle("Stream plan")).toBe("Stream plan");
    expect(persistedPageTitle("  Stream plan  ")).toBe("Stream plan");
    expect(persistedPageTitle(DEFAULT_PAGE_TITLE)).toBe(DEFAULT_PAGE_TITLE);
  });

  it("uses the default only as a list label and editor placeholder", () => {
    expect(displayPageTitle("")).toBe(DEFAULT_PAGE_TITLE);
    expect(displayPageTitle("  ")).toBe(DEFAULT_PAGE_TITLE);
    expect(displayPageTitle("Stream plan")).toBe("Stream plan");
    expect(displayPageTitle(DEFAULT_PAGE_TITLE)).toBe(DEFAULT_PAGE_TITLE);
  });

  it("keeps typed spaces in the editor until the stored title actually changes", () => {
    expect(editorPageTitle("Stream plan ", "Stream plan")).toBe("Stream plan ");
    expect(editorPageTitle("  Stream plan", "Stream plan")).toBe("  Stream plan");
    expect(editorPageTitle("Stream plan", "Stream plan")).toBe("Stream plan");
    expect(editorPageTitle("Other name", "Stream plan")).toBe("Stream plan");
    expect(editorPageTitle("   ", "")).toBe("   ");
  });
});

describe("contentSearchSchema", () => {
  it("keeps a bookmarked board and drops anything unusable", () => {
    expect(
      contentSearchSchema.parse({
        q: " stream ",
        tree: "4f1b0a2e-1c4d-4b8e-9f6a-2d5c7e8f9a0b",
        status: ["3f1b0a2e-1c4d-4b8e-9f6a-2d5c7e8f9a0b"],
        group: "type",
        sort: "updated",
        columns: "filled",
        archived: "show",
      }),
    ).toMatchObject({
      q: "stream",
      tree: "4f1b0a2e-1c4d-4b8e-9f6a-2d5c7e8f9a0b",
      status: ["3f1b0a2e-1c4d-4b8e-9f6a-2d5c7e8f9a0b"],
      group: "type",
      sort: "updated",
      columns: "filled",
      archived: "show",
    });
    expect(
      contentSearchSchema.parse({ group: "nonsense", sort: "nonsense", tag: ["nope"] }),
    ).toEqual({ group: undefined, sort: undefined, tag: undefined });
  });
});

describe("relativeTime", () => {
  const now = Date.parse("2026-03-10T12:00:00.000Z");
  it("shortens recent timestamps and falls back to a date", () => {
    expect(relativeTime("2026-03-10T11:59:50.000Z", now)).toBe("just now");
    expect(relativeTime("2026-03-10T11:30:00.000Z", now)).toBe("30m ago");
    expect(relativeTime("2026-03-10T06:00:00.000Z", now)).toBe("6h ago");
    expect(relativeTime("2026-03-08T12:00:00.000Z", now)).toBe("2d ago");
    expect(relativeTime("2026-02-24T12:00:00.000Z", now)).toBe("2w ago");
    expect(relativeTime("2025-11-01T12:00:00.000Z", now)).toBe("2025-11-01");
    expect(relativeTime("not a date", now)).toBe("");
  });
});

describe("contentSummary", () => {
  const pages = [
    page("Stream plan", {
      id: "a",
      typeIds: ["video"],
      updatedAt: "2026-09-10T09:00:00.000Z",
    }),
    page("Blog draft", {
      id: "b",
      statusId: "published",
      updatedAt: "2026-09-12T09:00:00.000Z",
    }),
    page("Loose page", {
      id: "c",
      statusId: null,
      updatedAt: "2026-09-11T09:00:00.000Z",
    }),
  ];

  it("counts every status in the order Settings gives them", () => {
    const summary = contentSummary(pages, properties);
    expect(summary.total).toBe(3);
    expect(summary.counts.map((entry) => [entry.name, entry.count])).toEqual([
      ["Idea", 1],
      ["Published", 1],
      ["No status", 1],
    ]);
  });

  it("leaves out the no-status bucket when every page has one", () => {
    const summary = contentSummary(pages.slice(0, 2), properties);
    expect(summary.counts.map((entry) => entry.name)).toEqual([
      "Idea",
      "Published",
    ]);
  });

  it("lists the most recently touched pages first, with their properties", () => {
    const summary = contentSummary(pages, properties, 2);
    expect(summary.recent.map((entry) => entry.title)).toEqual([
      "Blog draft",
      "Loose page",
    ]);
    expect(summary.recent[0]).toMatchObject({
      status: "Published",
      statusColor: "green",
      type: null,
    });
    expect(contentSummary(pages, properties).recent[2]).toMatchObject({
      title: "Stream plan",
      type: "YouTube video",
      status: "Idea",
    });
  });

  it("joins more than one type in the recent list", () => {
    const crossover = page("Crossover", {
      id: "d",
      typeIds: ["video", "post"],
      updatedAt: "2026-09-13T09:00:00.000Z",
    });
    const summary = contentSummary([crossover], properties, 1);
    expect(summary.recent[0]).toMatchObject({
      title: "Crossover",
      type: "YouTube video, Blog post",
      icons: [
        { kind: "youtube", color: "red" },
        { kind: "note", color: "blue" },
      ],
    });
  });

  it("leaves archived pages and subpages out of the list, total and counts", () => {
    const withArchive: ContentProperties = {
      ...properties,
      statuses: [
        ...properties.statuses,
        { id: "archived", name: "Archived", color: "slate", position: 2 },
      ],
    };
    const summary = contentSummary(
      [
        ...pages,
        page("Old talk", {
          id: "e",
          statusId: "archived",
          updatedAt: "2026-09-14T09:00:00.000Z",
        }),
        page("Clip", {
          id: "f",
          parentId: "a",
          statusId: null,
          updatedAt: "2026-09-15T09:00:00.000Z",
        }),
        page("Published child", {
          id: "g",
          parentId: "b",
          statusId: "published",
          updatedAt: "2026-09-16T09:00:00.000Z",
        }),
      ],
      withArchive,
    );
    expect(summary.total).toBe(3);
    expect(summary.recent.map((entry) => entry.title)).toEqual([
      "Blog draft",
      "Loose page",
      "Stream plan",
    ]);
    expect(summary.counts.map((entry) => [entry.name, entry.count])).toEqual([
      ["Idea", 1],
      ["Published", 1],
      ["Archived", 0],
      ["No status", 1],
    ]);
  });

  it("matches the Archived status by name, whatever its case", () => {
    const shouting: ContentProperties = {
      ...properties,
      statuses: [{ id: "x", name: " ARCHIVED ", color: "slate", position: 0 }],
    };
    const summary = contentSummary(
      [page("Gone", { statusId: "x" })],
      shouting,
    );
    expect(summary.total).toBe(0);
    expect(summary.recent).toEqual([]);
  });

  it("summarises an empty pipeline without inventing rows", () => {
    const summary = contentSummary([], properties);
    expect(summary.total).toBe(0);
    expect(summary.recent).toEqual([]);
    expect(summary.counts.every((entry) => entry.count === 0)).toBe(true);
    expect(summary.lastEditedAt).toBeNull();
  });

  it("lists pinned pages first, each group by its last edit", () => {
    const summary = contentSummary(
      [
        ...pages,
        page("Old pin", {
          id: "p1",
          pinned: true,
          updatedAt: "2026-08-01T09:00:00.000Z",
        }),
        page("New pin", {
          id: "p2",
          pinned: true,
          updatedAt: "2026-09-05T09:00:00.000Z",
        }),
      ],
      properties,
    );
    expect(summary.recent.map((entry) => [entry.title, entry.pinned])).toEqual([
      ["New pin", true],
      ["Old pin", true],
      ["Blog draft", false],
      ["Loose page", false],
    ]);
  });

  it("dates the last edit over every page in flight, listed or not", () => {
    // Four pins fill the list, so the page edited last is not on it.
    const pins = ["w", "x", "y", "z"].map((id) =>
      page(`Pin ${id}`, {
        id,
        pinned: true,
        updatedAt: "2026-08-01T09:00:00.000Z",
      }),
    );
    const summary = contentSummary([...pins, ...pages], properties);
    expect(summary.recent.every((entry) => entry.pinned)).toBe(true);
    expect(summary.lastEditedAt).toBe("2026-09-12T09:00:00.000Z");
  });

  it("leaves archived pages and subpages out of the last edit", () => {
    const withArchive: ContentProperties = {
      ...properties,
      statuses: [
        ...properties.statuses,
        { id: "archived", name: "Archived", color: "slate", position: 2 },
      ],
    };
    const summary = contentSummary(
      [
        ...pages,
        page("Old talk", {
          id: "e",
          statusId: "archived",
          updatedAt: "2026-09-14T09:00:00.000Z",
        }),
        page("Clip", {
          id: "f",
          parentId: "a",
          statusId: null,
          updatedAt: "2026-09-15T09:00:00.000Z",
        }),
      ],
      withArchive,
    );
    expect(summary.lastEditedAt).toBe("2026-09-12T09:00:00.000Z");
  });
});

describe("isQuiet and quietFor", () => {
  const now = Date.parse("2026-10-21T12:00:00.000Z");

  it("calls a page quiet from fourteen days without an edit", () => {
    expect(isQuiet("2026-10-07T12:00:00.000Z", now)).toBe(true);
    expect(isQuiet("2026-10-07T12:00:01.000Z", now)).toBe(false);
    expect(isQuiet("not a date", now)).toBe(false);
  });

  it("says for how long on relativeTime's scale, without ago", () => {
    expect(quietFor("2026-10-07T12:00:00.000Z", now)).toBe("2w");
    expect(quietFor("2026-09-23T12:00:00.000Z", now)).toBe("4w");
    // relativeTime turns to a date at eight weeks; quietFor keeps counting.
    expect(relativeTime("2026-08-12T12:00:00.000Z", now)).toBe("2026-08-12");
    expect(quietFor("2026-08-12T12:00:00.000Z", now)).toBe("10w");
    expect(quietFor("2025-06-01T12:00:00.000Z", now)).toBe("1y");
    expect(quietFor("not a date", now)).toBe("");
  });
});

describe("contentStatus", () => {
  const now = Date.parse("2026-10-21T12:00:00.000Z");

  it("says when a page in flight was last edited", () => {
    expect(
      contentStatus({ lastEditedAt: "2026-10-18T12:00:00.000Z" }, now),
    ).toEqual([
      { id: "content", card: "flight", text: "Content edited", tail: "3d ago" },
    ]);
  });

  it("says how long content has been quiet, from two weeks", () => {
    expect(
      contentStatus({ lastEditedAt: "2026-09-30T12:00:00.000Z" }, now),
    ).toEqual([
      { id: "content", card: "flight", text: "Content quiet for", tail: "3w" },
    ]);
  });

  it("says nothing with no pages in flight", () => {
    expect(contentStatus({ lastEditedAt: null }, now)).toEqual([]);
  });
});

describe("pageTypeIcons", () => {
  const types: Property[] = [
    { id: "stream", name: "Stream", color: "pink", position: 0 },
    { id: "video", name: "YouTube video", color: "red", position: 1 },
    { id: "post", name: "Blog post", color: "blue", position: 2 },
    { id: "article", name: "Architecture article", color: "violet", position: 3 },
    { id: "custom", name: "Newsletter", color: "teal", position: 4 },
  ];

  it("maps YouTube, stream, and writing types onto three glyphs in the type's colour", () => {
    expect(pageTypeIcons(["video"], types)).toEqual([{ kind: "youtube", color: "red" }]);
    expect(pageTypeIcons(["stream"], types)).toEqual([{ kind: "stream", color: "pink" }]);
    expect(pageTypeIcons(["post"], types)).toEqual([{ kind: "note", color: "blue" }]);
    expect(pageTypeIcons(["article"], types)).toEqual([{ kind: "note", color: "violet" }]);
  });

  it("uses a neutral note when no type is selected", () => {
    expect(pageTypeIcons([], types)).toEqual([{ kind: "note", color: "slate" }]);
  });

  it("lists the distinct glyphs rather than inventing a combination mark", () => {
    expect(pageTypeIcons(["stream", "video"], types)).toEqual([
      { kind: "youtube", color: "red" },
      { kind: "stream", color: "pink" },
    ]);
    expect(pageTypeIcons(["video", "post"], types)).toEqual([
      { kind: "youtube", color: "red" },
      { kind: "note", color: "blue" },
    ]);
    expect(pageTypeIcons(["stream", "video", "post"], types)).toEqual([
      { kind: "youtube", color: "red" },
      { kind: "stream", color: "pink" },
      { kind: "note", color: "blue" },
    ]);
  });

  it("draws one note for two article types, in the colour of the first selected", () => {
    expect(pageTypeIcons(["post", "article"], types)).toEqual([{ kind: "note", color: "blue" }]);
    expect(pageTypeIcons(["article", "post"], types)).toEqual([{ kind: "note", color: "violet" }]);
  });

  it("matches seeded names without regard to case or extra spaces", () => {
    expect(
      pageTypeIcons(["x"], [
        { id: "x", name: "  YouTube VIDEO ", color: "red", position: 0 },
      ]),
    ).toEqual([{ kind: "youtube", color: "red" }]);
  });

  it("treats an unknown type as a note in its own colour and a missing one as neutral", () => {
    expect(pageTypeIcons(["custom"], types)).toEqual([{ kind: "note", color: "teal" }]);
    expect(pageTypeIcons(["missing"], types)).toEqual([{ kind: "note", color: "slate" }]);
  });
});

describe("subpageTypeIcons", () => {
  const subpageTypes: Property[] = [
    { id: "website", name: "Website", color: "blue", position: 0 },
    { id: "github", name: "GitHub", color: "violet", position: 1 },
    { id: "tweet", name: "Tweet", color: "teal", position: 2 },
    { id: "image", name: "Image", color: "amber", position: 3 },
    { id: "video", name: "Video", color: "red", position: 4 },
    { id: "podcast", name: "Podcast", color: "pink", position: 5 },
  ];

  it("gives each seeded media type its own glyph in the type's colour", () => {
    expect(subpageTypeIcons(["website"], subpageTypes)).toEqual([
      { kind: "website", color: "blue" },
    ]);
    expect(subpageTypeIcons(["github"], subpageTypes)).toEqual([
      { kind: "github", color: "violet" },
    ]);
    expect(subpageTypeIcons(["tweet"], subpageTypes)).toEqual([
      { kind: "tweet", color: "teal" },
    ]);
    expect(subpageTypeIcons(["image"], subpageTypes)).toEqual([
      { kind: "image", color: "amber" },
    ]);
    expect(subpageTypeIcons(["video"], subpageTypes)).toEqual([
      { kind: "video", color: "red" },
    ]);
  });

  it("draws one glyph per type, in a stable order whatever order they were picked", () => {
    const expected = [
      { kind: "github", color: "violet" },
      { kind: "video", color: "red" },
    ];
    expect(subpageTypeIcons(["github", "video"], subpageTypes)).toEqual(expected);
    expect(subpageTypeIcons(["video", "github"], subpageTypes)).toEqual(expected);
  });

  it("draws two types that share a glyph once, in the first one's colour", () => {
    const types: Property[] = [
      ...subpageTypes,
      { id: "clip", name: "  VIDEO ", color: "green", position: 6 },
    ];
    expect(subpageTypeIcons(["clip", "video"], types)).toEqual([
      { kind: "video", color: "green" },
    ]);
    expect(subpageTypeIcons(["podcast", "website"], subpageTypes)).toEqual([
      { kind: "website", color: "blue" },
      { kind: "file", color: "pink" },
    ]);
  });

  it("matches a seeded name without regard to case or extra spaces", () => {
    expect(
      subpageTypeIcons(["x"], [{ id: "x", name: "  GITHUB ", color: "violet", position: 0 }]),
    ).toEqual([{ kind: "github", color: "violet" }]);
    expect(
      subpageTypeIcons(["x"], [{ id: "x", name: " TWEET ", color: "teal", position: 0 }]),
    ).toEqual([{ kind: "tweet", color: "teal" }]);
  });

  it("draws a type someone added as a file, still in its own colour", () => {
    expect(subpageTypeIcons(["podcast"], subpageTypes)).toEqual([
      { kind: "file", color: "pink" },
    ]);
  });

  it("does not mistake an inherited property for a glyph", () => {
    // "constructor" finds a function on Object.prototype in a plain lookup.
    for (const name of ["constructor", "toString", "__proto__"])
      expect(
        subpageTypeIcons(["x"], [{ id: "x", name, color: "pink", position: 0 }]),
      ).toEqual([{ kind: "file", color: "pink" }]);
  });

  it("is neutral when the subpage has no type, or only types that are gone", () => {
    expect(subpageTypeIcons([], subpageTypes)).toEqual([{ kind: "file", color: "slate" }]);
    expect(subpageTypeIcons(["missing"], subpageTypes)).toEqual([
      { kind: "file", color: "slate" },
    ]);
    // A type that is gone draws nothing beside one that is still there.
    expect(subpageTypeIcons(["missing", "tweet"], subpageTypes)).toEqual([
      { kind: "tweet", color: "teal" },
    ]);
  });
});

describe("canDropOnColumn", () => {
  const parent = page("Research notes");
  const child = page("The repo", { parentId: parent.id });

  it("refuses to drag a subpage into a page type's or a status's column", () => {
    expect(canDropOnColumn(child, "type", "website", "video")).toBe(false);
    expect(canDropOnColumn(child, "type", null, "video")).toBe(false);
    expect(canDropOnColumn(child, "status", null, "published")).toBe(false);
  });

  it("lets a subpage be emptied, and reordered where it already sits", () => {
    // The trailing column — No type, No status — takes the property away
    // rather than giving one, so it is always reachable.
    expect(canDropOnColumn(child, "type", "video", null)).toBe(true);
    expect(canDropOnColumn(child, "status", "idea", null)).toBe(true);
    expect(canDropOnColumn(child, "type", "video", "video")).toBe(true);
  });

  it("refuses a top-level page dropped on the No status column", () => {
    // Every page has a status and the board cannot take it away, so the drop
    // has to be nothing at all: no commit, and no reorder of the column it
    // came from either.
    expect(canDropOnColumn(parent, "status", "idea", null)).toBe(false);
    expect(canDropOnColumn(parent, "status", null, null)).toBe(false);
    // The same page keeps every other status column.
    expect(canDropOnColumn(parent, "status", "idea", "published")).toBe(true);
  });

  it("leaves every other drag alone", () => {
    expect(canDropOnColumn(parent, "type", "video", "post")).toBe(true);
    expect(canDropOnColumn(parent, "type", "video", null)).toBe(true);
    expect(canDropOnColumn(child, "tag", "sqlite", "release")).toBe(true);
  });
});

describe("groupPages with a subpage", () => {
  const parent = page("Research notes");
  const child = page("The repo", { parentId: parent.id, statusId: null });

  it("collects the pages with no status in a column of their own", () => {
    const buckets = groupPages([parent, child], "status", properties);
    expect(buckets.map((bucket) => [bucket.label, bucket.pages.map((p) => p.id)])).toEqual([
      ["Idea", [parent.id]],
      ["Published", []],
      ["No status", [child.id]],
    ]);
  });

  it("drops that column when nothing is in it", () => {
    expect(groupPages([parent], "status", properties).map((bucket) => bucket.label)).toEqual([
      "Idea",
      "Published",
    ]);
  });
});
