import { describe, expect, it } from "vitest";
import {
  age,
  buildOpenWork,
  dedupe,
  detailResponseSchema,
  normalise,
  normaliseAll,
  repoName,
  repoOf,
  searchResponseSchema,
  sweepQueries,
  withDetails,
} from "./openWork";
import type { SearchItem, WorkItem } from "./openWork";

function raw(overrides: Partial<SearchItem> = {}): SearchItem {
  return {
    id: 1,
    number: 7,
    title: "Fix the importer",
    html_url: "https://github.com/me/app/issues/7",
    repository_url: "https://api.github.com/repos/me/app",
    user: { login: "someone" },
    created_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-05T00:00:00Z",
    labels: [{ name: "bug", color: "d73a4a" }],
    assignees: [],
    ...overrides,
  };
}
function item(overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    id: 1,
    kind: "issue",
    repo: "me/app",
    number: 7,
    title: "Fix the importer",
    url: "https://github.com/me/app/issues/7",
    author: "someone",
    createdAt: "2026-09-01T00:00:00Z",
    updatedAt: "2026-09-05T00:00:00Z",
    labels: [],
    draft: false,
    unassigned: true,
    reasons: [],
    ...overrides,
  };
}

describe("normalise", () => {
  it("reads the repository out of the API url", () => {
    expect(repoOf("https://api.github.com/repos/acme/widget")).toBe("acme/widget");
  });
  it("shortens a repository to its name, keeping a bare name as it is", () => {
    expect(repoName("getpelican/pelican-plugins")).toBe("pelican-plugins");
    expect(repoName("widget")).toBe("widget");
  });
  it("calls a result with a pull_request a pull request", () => {
    expect(normalise(raw({ pull_request: { url: "x" }, draft: true })).kind).toBe("pr");
    expect(normalise(raw()).kind).toBe("issue");
    expect(normalise(raw({ pull_request: { url: "x" }, draft: true })).draft).toBe(true);
  });
  it("marks a row with nobody on it unassigned", () => {
    expect(normalise(raw({ assignees: [] })).unassigned).toBe(true);
    expect(normalise(raw({ assignees: [{ login: "me" }] })).unassigned).toBe(false);
    expect(normalise(raw({ assignees: [], assignee: { login: "them" } })).unassigned).toBe(false);
  });
  it("keeps labels with their colour and survives a missing author", () => {
    const row = normalise(raw({ user: null }));
    expect(row.author).toBe("unknown");
    expect(row.labels).toEqual([{ name: "bug", color: "d73a4a" }]);
  });
  it("parses a search response", () => {
    const parsed = searchResponseSchema.parse({ total_count: 1, items: [raw()] });
    expect(normaliseAll(parsed.items)).toHaveLength(1);
  });
});

describe("dedupe", () => {
  it("keeps one row per id however many searches found it", () => {
    const rows = dedupe([
      item({ id: 1, title: "first" }),
      item({ id: 1, title: "again" }),
      item({ id: 2 }),
    ]);
    expect(rows.map((row) => row.id)).toEqual([1, 2]);
    expect(rows[0]?.title).toBe("first");
  });
});

describe("buildOpenWork", () => {
  const work = buildOpenWork(
    {
      assigned: [item({ id: 1, unassigned: false, createdAt: "2026-09-03T00:00:00Z" })],
      reviewRequested: [
        item({ id: 2, kind: "pr", unassigned: false, createdAt: "2026-09-01T00:00:00Z" }),
      ],
      authored: [
        item({ id: 1, unassigned: false, createdAt: "2026-09-03T00:00:00Z" }),
        item({ id: 3, kind: "pr", createdAt: "2026-09-02T00:00:00Z" }),
      ],
      everything: [
        item({ id: 3, kind: "pr", createdAt: "2026-09-02T00:00:00Z" }),
        item({ id: 4, createdAt: "2026-09-04T00:00:00Z" }),
        item({ id: 5, unassigned: false, createdAt: "2026-09-05T00:00:00Z" }),
        item({ id: 4, createdAt: "2026-09-04T00:00:00Z" }),
      ],
    },
    "2026-09-10T00:00:00Z",
  );
  it("unions the three personal searches into one list, oldest first", () => {
    expect(work.mine.map((row) => row.id)).toEqual([2, 3, 1]);
  });
  it("leaves the assigned rows out of triage and keeps the rest once", () => {
    expect(work.triage.map((row) => row.id)).toEqual([3, 4]);
  });
  it("lets a row of mine that nobody was given stand in both lists", () => {
    expect(work.mine.some((row) => row.id === 3)).toBe(true);
    expect(work.triage.some((row) => row.id === 3)).toBe(true);
    expect(work.connected).toBe(true);
    expect(work.error).toBeUndefined();
  });
  it("remembers every search that found a row, in search order", () => {
    const byId = new Map(work.mine.map((row) => [row.id, row]));
    expect(byId.get(1)?.reasons).toEqual(["assigned", "authored"]);
    expect(byId.get(2)?.reasons).toEqual(["review"]);
    expect(byId.get(3)?.reasons).toEqual(["authored"]);
  });
  it("carries the signed-in login when one is given", () => {
    const named = buildOpenWork(
      { assigned: [], reviewRequested: [], authored: [], everything: [] },
      "2026-09-10T00:00:00Z",
      undefined,
      "me",
    );
    expect(named.login).toBe("me");
  });
  it("keeps an error string when one is given", () => {
    const failed = buildOpenWork(
      { assigned: [], reviewRequested: [], authored: [], everything: [] },
      "2026-09-10T00:00:00Z",
      "GitHub request limit reached.",
    );
    expect(failed.error).toBe("GitHub request limit reached.");
    expect(failed.mine).toEqual([]);
    expect(failed.triage).toEqual([]);
  });
});

describe("sweepQueries", () => {
  it("ORs the owners into one query rather than repeating a qualifier", () => {
    const { queries, skipped } = sweepQueries("me", ["acme", "widgets"], []);
    expect(queries).toEqual(["is:open archived:false no:assignee (user:me OR org:acme OR org:widgets)"]);
    expect(skipped).toBe(0);
  });
  it("splits a long list of owners across queries", () => {
    const orgs = ["a", "b", "c", "d", "e", "f"];
    expect(sweepQueries("me", orgs, []).queries).toHaveLength(2);
  });
  it("names collaborator repositories and says what it left out", () => {
    const repos = Array.from({ length: 27 }, (_, n) => `them/r${n}`);
    const { queries, skipped } = sweepQueries("me", [], repos);
    expect(queries).toHaveLength(5);
    expect(queries[1]).toContain("repo:them/r0 OR repo:them/r1");
    expect(skipped).toBe(3);
  });
});

describe("age", () => {
  const now = Date.parse("2026-09-10T00:00:00Z");
  it("counts up through the units", () => {
    expect(age("2026-09-09T23:59:48Z", now)).toBe("12s");
    expect(age("2026-09-09T23:30:00Z", now)).toBe("30m");
    expect(age("2026-09-09T01:00:00Z", now)).toBe("23h");
    expect(age("2026-09-07T00:00:00Z", now)).toBe("3d");
    expect(age("2026-06-10T00:00:00Z", now)).toBe("13w");
    expect(age("2024-09-10T00:00:00Z", now)).toBe("2y");
  });
  it("says nothing about an unparsable date", () => {
    expect(age("not a date", now)).toBe("");
  });
});

describe("withDetails", () => {
  type Blocker = { number: number; title: string; state: string };
  const issue = (over: { own?: Blocker[]; parent?: Blocker[]; above?: unknown }) => ({
    __typename: "Issue",
    id: "I_1",
    parent: over.parent
      ? {
          number: 4,
          title: "Release",
          repository: { nameWithOwner: "me/app" },
          subIssuesSummary: { total: 9, completed: 2 },
          blockedBy: { nodes: over.parent },
          parent: over.above,
        }
      : null,
    subIssuesSummary: { total: 0, completed: 0 },
    issueDependenciesSummary: { blocking: 3 },
    blockedBy: { nodes: over.own ?? [] },
  });
  const read = (nodes: unknown[], row = item({ nodeId: "I_1" })) => {
    const { data } = detailResponseSchema.parse({ data: { nodes } });
    const details = new Map(
      data.nodes.flatMap((node) => (node ? [[node.id, node] as const] : [])),
    );
    return withDetails([row], details)[0]!;
  };

  it("names the first open blocker and counts only the open ones", () => {
    const row = read([
      issue({
        own: [
          { number: 1, title: "Done", state: "CLOSED" },
          { number: 2, title: "Webhook", state: "OPEN" },
          { number: 3, title: "Keys", state: "OPEN" },
        ],
      }),
    ]);
    expect(row.links?.blocker).toEqual({
      number: 2,
      title: "Webhook",
      count: 2,
      viaParent: false,
    });
    expect(row.links?.unblocks).toBe(3);
  });
  it("holds a child back when only its parent is blocked", () => {
    const row = read([
      issue({ parent: [{ number: 17, title: "Payments", state: "OPEN" }] }),
    ]);
    expect(row.links?.parent).toEqual({
      repo: "me/app",
      number: 4,
      title: "Release",
      sub: { total: 9, completed: 2 },
    });
    expect(row.links?.blocker).toMatchObject({ number: 17, viaParent: true });
  });
  it("holds a row back for a blocker set further up its tree", () => {
    const open = [{ number: 17, title: "Payments", state: "OPEN" }];
    const top = { blockedBy: { nodes: open }, parent: null };
    const above = { blockedBy: { nodes: [] }, parent: top };
    expect(read([issue({ parent: [], above })]).links?.blocker).toMatchObject({
      number: 17,
      viaParent: true,
    });
  });
  it("frees a row whose blockers have all closed", () => {
    const closed = [{ number: 1, title: "Done", state: "CLOSED" }];
    expect(read([issue({ own: closed, parent: closed })]).links?.blocker).toBeNull();
  });
  it("reads a pull request, with no checks as null", () => {
    const row = read(
      [
        {
          __typename: "PullRequest",
          id: "PR_1",
          additions: 401,
          deletions: 10,
          mergeable: "MERGEABLE",
          mergeStateStatus: "CLEAN",
          reviewDecision: null,
          commits: { nodes: [{ commit: { statusCheckRollup: null } }] },
        },
      ],
      item({ kind: "pr", nodeId: "PR_1" }),
    );
    expect(row.pull).toEqual({
      additions: 401,
      deletions: 10,
      mergeable: "MERGEABLE",
      mergeState: "CLEAN",
      checks: null,
      review: null,
    });
  });
  it("leaves a row GitHub would not describe as it was, without the node id", () => {
    expect(read([null])).toEqual(item());
  });
});
