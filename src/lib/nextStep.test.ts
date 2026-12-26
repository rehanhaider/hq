import { describe, expect, it } from "vitest";
import { actionOf, lanes, stepOf, topPicks, whyOf } from "./nextStep";
import type { OpenWork, WorkItem, WorkLinks, WorkPull } from "./openWork";

const links = (overrides: Partial<WorkLinks> = {}): WorkLinks => ({
  parent: null,
  sub: { total: 0, completed: 0 },
  blocker: null,
  unblocks: 0,
  ...overrides,
});
const pull = (overrides: Partial<WorkPull> = {}): WorkPull => ({
  additions: 1,
  deletions: 1,
  mergeable: "MERGEABLE",
  mergeState: "CLEAN",
  checks: null,
  review: null,
  ...overrides,
});
function item(overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    id: 1,
    kind: "issue",
    repo: "me/app",
    number: 7,
    title: "Fix the importer",
    url: "https://github.com/me/app/issues/7",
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
const pr = (overrides: Partial<WorkItem> = {}) =>
  item({ kind: "pr", reasons: ["authored"], links: undefined, pull: pull(), ...overrides });
const label = (name: string) => [{ name, color: "" }];
const blocker = { number: 17, title: "Payments", count: 1, viaParent: false };
const work = (mine: WorkItem[], triage: WorkItem[] = []): OpenWork => ({
  connected: true,
  login: "me",
  mine,
  triage,
  fetchedAt: "2026-09-10T00:00:00Z",
});

describe("stepOf", () => {
  it("sorts an issue by what it needs next", () => {
    expect(stepOf(item(), "me")).toBe("start");
    expect(stepOf(item({ links: links({ blocker }) }), "me")).toBe("blocked");
    expect(stepOf(item({ labels: label("needs-decision") }), "me")).toBe("decide");
    expect(stepOf(item({ labels: label("owner-action") }), "me")).toBe("decide");
    expect(stepOf(item({ unassigned: true, reasons: ["authored"] }), "me")).toBe("triage");
    expect(stepOf(item({ reasons: ["authored"] }), "me")).toBe("others");
  });
  it("puts a blocker ahead of a decision: it cannot be made yet", () => {
    expect(
      stepOf(item({ labels: label("question"), links: links({ blocker }) }), "me"),
    ).toBe("blocked");
  });
  it("closes a finished parent and leaves out one with work in it", () => {
    const parent = (completed: number) =>
      item({ links: links({ sub: { total: 7, completed } }) });
    expect(stepOf(parent(7), "me")).toBe("finish");
    expect(stepOf(parent(6), "me")).toBeNull();
  });
  it("finishes my pull requests and decides on everyone else's", () => {
    expect(stepOf(pr(), "me")).toBe("finish");
    expect(stepOf(pr({ author: "Me", reasons: ["assigned"] }), "me")).toBe("finish");
    expect(stepOf(pr({ author: "them", reasons: ["review"] }), "me")).toBe("decide");
    expect(stepOf(pr({ author: "them", reasons: ["assigned"] }), "me")).toBe("decide");
  });
});

describe("lanes", () => {
  it("gives a row that is both mine and unassigned one card", () => {
    const both = item({ id: 1, unassigned: true, reasons: ["authored"] });
    const theirs = item({ id: 2, unassigned: true, reasons: [], links: undefined });
    const { triage } = lanes(work([both], [both, theirs]));
    expect(triage.map((row) => row.id)).toEqual([1, 2]);
  });
  it("puts what frees the most work first, then the quietest", () => {
    const { start } = lanes(
      work([
        item({ id: 1, updatedAt: "2026-09-09T00:00:00Z" }),
        item({ id: 2, updatedAt: "2026-09-02T00:00:00Z" }),
        item({ id: 3, links: links({ unblocks: 5 }) }),
      ]),
    );
    expect(start.map((row) => row.id)).toEqual([3, 2, 1]);
  });
  it("puts a review request ahead of every decision", () => {
    const { decide } = lanes(
      work([
        item({ id: 1, labels: label("question"), links: links({ unblocks: 9 }) }),
        pr({ id: 2, author: "them", reasons: ["review"] }),
      ]),
    );
    expect(decide.map((row) => row.id)).toEqual([2, 1]);
  });
  it("narrows by repository, and treats no repositories as none", () => {
    const feed = work([
      item({ id: 1 }),
      item({ id: 2, repo: "me/hq" }),
    ]);
    expect(lanes(feed, ["me/hq"]).start.map((row) => row.id)).toEqual([2]);
    expect(lanes(feed, []).start).toEqual([]);
    expect(lanes(undefined).start).toEqual([]);
  });
});

describe("topPicks", () => {
  const rows = [
    item({ id: 1, repo: "me/big" }),
    item({ id: 2, repo: "me/big" }),
    item({ id: 3, repo: "me/big" }),
    item({ id: 4, repo: "me/small" }),
  ];
  it("keeps one repository from filling the column", () => {
    expect(topPicks(rows, 3).map((row) => row.id)).toEqual([1, 2, 4]);
  });
  it("fills the places nobody else wants, still in order", () => {
    expect(topPicks(rows.slice(0, 3), 3).map((row) => row.id)).toEqual([1, 2, 3]);
    expect(topPicks(rows, 4).map((row) => row.id)).toEqual([1, 2, 3, 4]);
  });
});

describe("actionOf", () => {
  it.each([
    [pr(), "Merge this pull request"],
    [pr({ draft: true }), "Finish this draft"],
    [pr({ pull: pull({ mergeable: "CONFLICTING" }) }), "Fix merge conflicts"],
    [pr({ pull: pull({ checks: "FAILURE" }) }), "Fix failing checks"],
    [pr({ pull: pull({ checks: "PENDING" }) }), "Wait for checks"],
    [pr({ pull: pull({ review: "CHANGES_REQUESTED" }) }), "Answer the review"],
    [pr({ pull: pull({ review: "REVIEW_REQUIRED" }) }), "Wait for review"],
    [pr({ pull: pull({ mergeState: "BEHIND" }) }), "Update this branch"],
    [pr({ pull: pull({ mergeState: "BLOCKED" }) }), "See what blocks the merge"],
    [pr({ pull: pull({ mergeState: "UNKNOWN" }) }), "Check this pull request"],
  ])("never says merge while something is in the way", (row, expected) => {
    expect(actionOf(row, "finish").label).toBe(expected);
  });
  it("does not say merge when GitHub has not answered", () => {
    const unknown = "Check this pull request";
    expect(actionOf(pr({ pull: pull({ mergeable: "UNKNOWN" }) }), "finish").label).toBe(unknown);
    expect(actionOf(pr({ pull: undefined }), "finish").label).toBe(unknown);
  });
  it("tells a decision from a job only the owner can do", () => {
    expect(actionOf(item({ labels: label("question") }), "decide").label).toBe("Make the decision");
    expect(actionOf(item({ labels: label("owner-action") }), "decide").label).toBe("Do this one yourself");
  });
});

describe("whyOf", () => {
  it("names the blocker, whose it is, and how many more there are", () => {
    expect(whyOf(item({ links: links({ blocker }) }), "blocked")).toBe("Waits on #17 Payments");
    expect(
      whyOf(item({ links: links({ blocker: { ...blocker, count: 3, viaParent: true } }) }), "blocked"),
    ).toBe("Its parent waits on #17 Payments and 2 more");
  });
  it("does not claim a row is free when its blockers were not read", () => {
    expect(whyOf(item({ links: undefined }), "start")).toBe("Its blockers could not be read.");
  });
  it("says what a pull request has against it", () => {
    expect(whyOf(pr(), "finish")).toBe("No conflicts with the base branch. No checks have run.");
    expect(whyOf(pr({ pull: pull({ checks: "SUCCESS" }) }), "finish")).toBe(
      "No conflicts with the base branch. Checks pass.",
    );
  });
});
