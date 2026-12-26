import { describe, expect, it } from "vitest";
import { badgeOf, projects } from "./workTree";
import type { OpenWork, WorkItem, WorkLinks } from "./openWork";

const links = (overrides: Partial<WorkLinks> = {}): WorkLinks => ({
  parent: null,
  sub: { total: 0, completed: 0 },
  blocker: null,
  unblocks: 0,
  ...overrides,
});
const parent = (number: number, completed = 1, total = 3, repo = "me/app") => ({
  repo,
  number,
  title: `Parent ${number}`,
  sub: { total, completed },
});
const blocker = { number: 99, title: "First", count: 1, viaParent: false };
function item(number: number, overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    id: number,
    kind: "issue",
    repo: "me/app",
    number,
    title: `Issue ${number}`,
    url: `https://github.com/me/app/issues/${number}`,
    author: "me",
    createdAt: "2026-09-01T00:00:00Z",
    updatedAt: "2026-09-05T00:00:00Z",
    labels: [],
    draft: false,
    unassigned: false,
    reasons: ["assigned"],
    links: links(),
    ...overrides,
  };
}
const feed = (mine: WorkItem[], triage: WorkItem[] = []): OpenWork => ({
  connected: true,
  login: "me",
  mine,
  triage,
  fetchedAt: "2026-09-10T00:00:00Z",
});
const shape = (work: OpenWork) =>
  projects(work)[0]!.groups.map((group) => [
    group.title,
    group.rows.map((row) => row.item.number),
  ]);

describe("projects", () => {
  it("lists the fullest repository first, without unassigned rows", () => {
    const both = item(1, { unassigned: true, reasons: ["authored"] });
    const all = projects(
      feed(
        [both, item(4), item(2, { repo: "me/hq" }), item(3, { repo: "me/hq" })],
        [both, item(5, { repo: "me/other", unassigned: true })],
      ),
    );
    expect(all.map((entry) => [entry.repo, entry.count])).toEqual([
      ["me/hq", 2],
      ["me/app", 1],
    ]);
  });
  it("puts rows under their parent even when the parent is not mine", () => {
    const [app] = projects(feed([item(1, { links: links({ parent: parent(50) }) })]));
    expect(app?.groups[0]).toMatchObject({
      title: "Parent 50",
      url: "https://github.com/me/app/issues/50",
      progress: { completed: 1, total: 3 },
    });
    expect(app?.groups[0]?.rows).toHaveLength(1);
  });
  it("files a row whose parent is in another repository under the rest", () => {
    const here = item(1, { links: links({ parent: parent(5) }) });
    const there = item(2, { links: links({ parent: parent(5, 0, 2, "me/hq") }) });
    expect(shape(feed([here, there]))).toEqual([
      ["Parent 5", [1]],
      ["Other issues", [2]],
    ]);
  });
  it("orders parents by what can be done now, rows without one last", () => {
    const work = feed([
      item(1),
      item(2, { links: links({ parent: parent(50), blocker }) }),
      item(3, { links: links({ parent: parent(60) }) }),
      item(4, { links: links({ parent: parent(60), blocker }) }),
      item(5, { links: links({ parent: parent(60), unblocks: 4 }) }),
    ]);
    expect(shape(work)).toEqual([
      ["Parent 60", [5, 3, 4]],
      ["Parent 50", [2]],
      ["Other issues", [1]],
    ]);
  });
  it("counts nested sub-issues once and files a parent of parents under the rest", () => {
    const top = item(4, { links: links({ sub: { total: 2, completed: 0 } }) });
    const epic = item(10, {
      title: "Parent 10",
      links: links({ parent: parent(4), sub: { total: 5, completed: 2 } }),
    });
    const child = item(11, { links: links({ parent: parent(10, 2, 5) }) });
    const direct = item(12, { links: links({ parent: parent(4, 0, 2) }) });
    const [app] = projects(feed([top, epic, child, direct]));
    expect(shape(feed([top, epic, child, direct]))).toEqual([
      ["Parent 10", [11]],
      ["Other issues", [12]],
    ]);
    expect([app?.closed, app?.total, app?.count]).toEqual([2, 5, 4]);
    // The parent of parents has no group, so the one under it links to it.
    expect(app?.groups[0]?.partOf).toEqual({
      number: 4,
      title: "Parent 4",
      url: "https://github.com/me/app/issues/4",
    });
  });
  it("puts the newest parent first when two are level", () => {
    const work = feed([
      item(1, { links: links({ parent: parent(50) }) }),
      item(2, { links: links({ parent: parent(60) }) }),
    ]);
    expect(shape(work).map(([title]) => title)).toEqual(["Parent 60", "Parent 50"]);
  });
  it("keeps a finished parent, which has no rows left", () => {
    const done = item(2, { links: links({ sub: { total: 7, completed: 7 } }) });
    expect(shape(feed([done]))).toEqual([["Issue 2", []]]);
  });
  it("has nothing to say before the feed arrives", () => {
    expect(projects(undefined)).toEqual([]);
  });
});

describe("badgeOf", () => {
  const pull = (mergeable: string) =>
    item(1, {
      kind: "pr",
      reasons: ["authored"],
      links: undefined,
      pull: { additions: 1, deletions: 1, mergeable, mergeState: "CLEAN", checks: null, review: null },
    });
  it("says merge only when nothing is in the way", () => {
    expect(badgeOf({ item: pull("MERGEABLE"), step: "finish" })).toBe("Merge");
    expect(badgeOf({ item: pull("CONFLICTING"), step: "finish" })).toBe("Fix");
    expect(badgeOf({ item: pull("UNKNOWN"), step: "finish" })).toBe("Waiting");
  });
});
