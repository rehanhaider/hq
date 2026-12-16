import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ContentPage, ContentProperties } from "@/lib/content";
import { PropertyPanel } from "./PropertyPanel";

const source = readFileSync(
  fileURLToPath(new URL("./PropertyPanel.tsx", import.meta.url)),
  "utf8",
);
// The subpage panel is the whole branch taken before the page panel is built.
const subpagePanel = source.slice(
  source.indexOf("if (isSubpage(page))"),
  source.indexOf('<Row icon={<CircleDashed />} label="Status">'),
);

describe("subpage properties", () => {
  it("offers the subpage type list, and only that list", () => {
    expect(subpagePanel).toMatch(/properties\.subpageTypes\.map\(\(option\) => \(/);
    expect(subpagePanel).toMatch(/selected=\{page\.subpageTypeIds\.includes\(option\.id\)\}/);
    // A subpage is not a step in the publishing pipeline, so neither the
    // statuses — where Idea lives — nor the page types are offered on it.
    expect(subpagePanel).not.toMatch(/properties\.statuses/);
    expect(subpagePanel).not.toMatch(/properties\.types/);
    expect(subpagePanel).not.toMatch(/page\.typeIds/);
  });

  it("toggles a type in and out of the list, leaving the picker open for the next", () => {
    const select = subpagePanel.slice(
      subpagePanel.indexOf("onSelect={() => {"),
      subpagePanel.indexOf("{properties.subpageTypes.length === 0"),
    );
    expect(select).toMatch(
      /subpageTypeIds: chosen\.includes\(option\.id\)\s*\? chosen\.filter\(\(id\) => id !== option\.id\)\s*: \[\.\.\.chosen, option\.id\]/,
    );
    expect(select).not.toMatch(/close\(\)/);
  });

  it("builds the next list only from types that still exist", () => {
    // A type deleted elsewhere would otherwise ride along on every toggle and
    // get the whole list refused.
    expect(source).toMatch(
      /const subpageTypes = page\.subpageTypeIds\s*\.map\(\(id\) => properties\.subpageTypes\.find\(\(entry\) => entry\.id === id\)\)\s*\.filter\(\(type\) => type !== undefined\);/,
    );
    expect(subpagePanel).toMatch(/const chosen = subpageTypes\.map\(\(type\) => type\.id\);/);
  });

  it("shows each option's glyph in the picker and beside every chosen type", () => {
    expect(subpagePanel).toMatch(/<SubpageTypeIcon\s+subpageTypeIds=\{\[option\.id\]\}/);
    expect(subpagePanel).toMatch(/subpageTypes\.map\(\(type\) =>/);
    expect(subpagePanel).toMatch(/<SubpageTypeIcon\s+subpageTypeIds=\{\[type\.id\]\}/);
  });

  it("lets a subpage go back to having no type", () => {
    expect(subpagePanel).toMatch(/onChange\(\{ subpageTypeIds: \[\] \}\)/);
  });

  it("keeps the page panel on the page lists", () => {
    const pagePanel = source.slice(
      source.indexOf('<Row icon={<CircleDashed />} label="Status">'),
    );
    expect(pagePanel).toMatch(/properties\.statuses\.map/);
    expect(pagePanel).toMatch(/properties\.types\.map/);
    expect(pagePanel).not.toMatch(/subpageTypeIds/);
  });
});

describe("property line", () => {
  const properties: ContentProperties = {
    statuses: [{ id: "s1", name: "Drafting", color: "blue", position: 0 }],
    types: [
      { id: "t1", name: "YouTube", color: "red", position: 0 },
      { id: "t2", name: "Stream", color: "violet", position: 1 },
    ],
    tags: [],
    subpageTypes: [
      { id: "m1", name: "GitHub", color: "slate", position: 0 },
      { id: "m2", name: "Video", color: "pink", position: 1 },
    ],
  };
  const page: ContentPage = {
    id: "p",
    title: "Page",
    parentId: null,
    order: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    deletedAt: null,
    revision: 0,
    preview: "",
    statusId: "s1",
    typeIds: ["t1", "t2"],
    tagIds: [],
    subpageTypeIds: [],
    position: 0,
    pinned: false,
  };
  const render = (overrides: Partial<ContentPage> = {}) =>
    renderToStaticMarkup(
      createElement(PropertyPanel, {
        page: { ...page, ...overrides },
        properties,
        onChange: () => {},
        onCreateTag: async () => null,
      }),
    );

  it("names each picker by its label and everything it holds", () => {
    const html = render();
    expect(html).toContain('aria-label="Status: Drafting"');
    expect(html).toContain('aria-label="Type: YouTube, Stream"');
    expect(html).toContain('aria-label="Tags: none"');
    expect(html).toContain("Add tags");
  });

  it("gives a subpage all its media types and no status", () => {
    const html = render({ parentId: "root", statusId: null, subpageTypeIds: ["m1", "m2"] });
    expect(html).toContain('aria-label="Type: GitHub, Video"');
    expect(html).not.toContain("Status");
  });
});
