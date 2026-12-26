import { actionOf, stepOf } from "./nextStep";
import type { Step } from "./nextStep";
import type { OpenWork, WorkItem } from "./openWork";

/**
 * The Work view's shape: one project per repository, and in it the open rows
 * under the parent issue each belongs to. Rows nobody is assigned to are not
 * here; Overview counts them. Pure, so the view only renders it.
 */
export type WorkRow = { item: WorkItem; step: Step };
export type WorkGroup = {
  key: string;
  title: string;
  /** The parent's number; the newest goes first when groups are level. */
  number: number;
  /** The parent on GitHub; the group of rows without one has none. */
  url?: string;
  /** The parent's own parent, which is not a group here and has no other link. */
  partOf?: { number: number; title: string; url: string };
  /** Sub-issues closed and in all, whoever has them. */
  progress?: { completed: number; total: number };
  rows: WorkRow[];
};
export type Project = {
  repo: string;
  /** Every open row, parents included. */
  count: number;
  closed: number;
  total: number;
  counts: { ready: number; decide: number; blocked: number };
  groups: WorkGroup[];
};

/** What can be done now comes first; what waits on someone comes last. */
const ORDER: Step[] = ["finish", "decide", "start", "blocked", "others"];
const ACTIONABLE: Step[] = ["finish", "decide", "start"];

const issueUrl = (of: { repo: string; number: number }) =>
  `https://github.com/${of.repo}/issues/${of.number}`;
const parentKey = (repo: string, number: number) => `${repo}#${number}`;

function byStep(a: WorkRow, b: WorkRow) {
  return (
    ORDER.indexOf(a.step) - ORDER.indexOf(b.step) ||
    (b.item.links?.unblocks ?? 0) - (a.item.links?.unblocks ?? 0) ||
    a.item.updatedAt.localeCompare(b.item.updatedAt) ||
    a.item.number - b.item.number
  );
}

/** How much of a group can be picked up now. */
const ready = (group: WorkGroup) =>
  group.rows.filter((row) => ACTIONABLE.includes(row.step)).length;

function project(repo: string, items: WorkItem[], login?: string): Project {
  const groups = new Map<string, WorkGroup>();
  const loose: WorkRow[] = [];
  /** Parents of parents: their sub-issues are already counted one level down. */
  const nested = new Set<string>();
  const group = (
    key: string,
    of: { repo: string; number: number; title: string },
    sub: { completed: number; total: number },
  ) => {
    const found = groups.get(key);
    if (found) return found;
    const made: WorkGroup = {
      key,
      title: of.title,
      number: of.number,
      url: issueUrl(of),
      progress: { completed: sub.completed, total: sub.total },
      rows: [],
    };
    groups.set(key, made);
    return made;
  };

  for (const item of items) {
    // A parent in another repository is that repository's progress, not this one's.
    const of = item.links?.parent;
    const parent = of?.repo === repo ? of : null;
    const above = parent ? parentKey(parent.repo, parent.number) : null;
    if (item.links?.sub.total) {
      const made = group(parentKey(item.repo, item.number), item, item.links.sub);
      if (of) made.partOf = { number: of.number, title: of.title, url: issueUrl(of) };
      if (above) nested.add(above);
      continue;
    }
    const row = { item, step: stepOf(item, login) ?? "start" };
    if (parent && above) group(above, parent, parent.sub).rows.push(row);
    else loose.push(row);
  }

  // A parent of parents is not a group: what it holds directly has no closer
  // parent on this page, so it goes with the rest.
  const shown: WorkGroup[] = [];
  for (const entry of groups.values())
    if (nested.has(entry.key)) loose.push(...entry.rows);
    else shown.push(entry);
  shown.sort((a, b) => ready(b) - ready(a) || b.number - a.number);
  if (loose.length)
    shown.push({ key: "other", title: "Other issues", number: 0, rows: loose });
  for (const entry of shown) entry.rows.sort(byStep);

  const rows = shown.flatMap((entry) => entry.rows);
  const count = (step: Step) => rows.filter((row) => row.step === step).length;
  return {
    repo,
    count: items.length,
    closed: shown.reduce((sum, { progress }) => sum + (progress?.completed ?? 0), 0),
    total: shown.reduce((sum, { progress }) => sum + (progress?.total ?? 0), 0),
    counts: {
      ready: count("start"),
      decide: count("decide"),
      blocked: count("blocked"),
    },
    groups: shown,
  };
}

/** Every repository with open work in it, the fullest first. */
export function projects(work: OpenWork | undefined): Project[] {
  if (!work) return [];
  const repos = new Map<string, WorkItem[]>();
  for (const item of work.mine) {
    if (stepOf(item, work.login) === "triage") continue;
    const list = repos.get(item.repo);
    if (list) list.push(item);
    else repos.set(item.repo, [item]);
  }
  return [...repos]
    .map(([repo, items]) => project(repo, items, work.login))
    .sort((a, b) => b.count - a.count || a.repo.localeCompare(b.repo));
}

/** One word for a row's state, narrow enough to line up in a column. */
export function badgeOf({ item, step }: WorkRow): string {
  if (step === "finish") {
    if (item.draft) return "Draft";
    const { tone } = actionOf(item, step);
    return tone === "go" ? "Merge" : tone === "hold" ? "Fix" : "Waiting";
  }
  if (step === "decide") {
    if (item.kind === "pr") return "Review";
    return actionOf(item, step).label === "Make the decision" ? "Decide" : "Yours";
  }
  if (step === "start") return "Ready";
  return step === "blocked" ? "Blocked" : "Theirs";
}
