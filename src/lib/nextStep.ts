import type { OpenWork, WorkItem } from "./openWork";
import type { RepoFilter } from "./attention";

/**
 * What each open row needs next, so the GitHub Overview can be laid out by
 * what to do rather than by who wrote it. Everything here is a rule over the feed:
 * no scoring, no guessing, and a row says so when its details are missing.
 */
export type Step = "finish" | "decide" | "start" | "triage" | "blocked" | "others";
export type Lanes = Record<Step, WorkItem[]>;

/** The columns in the order they are read: closest to done first. */
export const STEPS: { step: Step; title: string; hint: string }[] = [
  { step: "finish", title: "Finish", hint: "One step from done." },
  { step: "decide", title: "Decide", hint: "Only you can move these." },
  { step: "start", title: "Start next", hint: "Nothing blocks these." },
  { step: "triage", title: "Needs triage", hint: "Nobody is assigned." },
  { step: "blocked", title: "Blocked", hint: "Something else comes first." },
  { step: "others", title: "With others", hint: "You opened these; someone else has them." },
];

/** Labels that mean the row waits on an answer, not on work. */
const DECISION_LABELS = ["needs-decision", "question"];
/** Label for work only the owner of the repository can do. */
const OWNER_LABEL = "owner-action";

function labelled(item: WorkItem, names: string[]) {
  return item.labels.some((label) => names.includes(label.name.toLowerCase()));
}

function isAuthor(item: WorkItem, login?: string) {
  return Boolean(login) && item.author.toLowerCase() === login?.toLowerCase();
}

/** Every sub-issue is closed and only the parent is left. */
function isFinishedParent(item: WorkItem) {
  const sub = item.links?.sub;
  return Boolean(sub && sub.total > 0 && sub.completed >= sub.total);
}

/**
 * The column a row of mine belongs in, or `null` for a parent with work left:
 * its sub-issues are the rows, and each of those names it.
 */
export function stepOf(item: WorkItem, login?: string): Step | null {
  if (item.kind === "pr") {
    if (item.reasons.includes("review")) return "decide";
    return isAuthor(item, login) || item.reasons.includes("authored")
      ? "finish"
      : "decide";
  }
  if (item.unassigned) return "triage";
  if (!item.reasons.includes("assigned")) return "others";
  if (isFinishedParent(item)) return "finish";
  if (item.links?.sub.total) return null;
  if (item.links?.blocker) return "blocked";
  if (labelled(item, [...DECISION_LABELS, OWNER_LABEL])) return "decide";
  return "start";
}

/** Reviews first, then whatever frees the most work, then the quietest. */
function byWorth(a: WorkItem, b: WorkItem) {
  const review = (item: WorkItem) => Number(item.reasons.includes("review"));
  return (
    review(b) - review(a) ||
    (b.links?.unblocks ?? 0) - (a.links?.unblocks ?? 0) ||
    a.updatedAt.localeCompare(b.updatedAt) ||
    a.repo.localeCompare(b.repo) ||
    a.number - b.number
  );
}

/** Each row in exactly one column, narrowed to the chosen repositories. */
export function lanes(
  work: OpenWork | undefined,
  repos: RepoFilter = "all",
): Lanes {
  const out: Lanes = {
    finish: [],
    decide: [],
    start: [],
    triage: [],
    blocked: [],
    others: [],
  };
  if (!work) return out;
  const shown = (item: WorkItem) =>
    repos === "all" || repos.includes(item.repo);
  const mine = new Set<number>();
  for (const item of work.mine) {
    mine.add(item.id);
    const step = stepOf(item, work.login);
    if (step && shown(item)) out[step].push(item);
  }
  // An unassigned row of mine is in both lists of the feed; it is one card.
  for (const item of work.triage)
    if (!mine.has(item.id) && shown(item)) out.triage.push(item);
  for (const { step } of STEPS) out[step].sort(byWorth);
  return out;
}

/**
 * The few rows Overview shows from a column. One busy repository would
 * otherwise fill all of them, so it gets `perRepo` places until the others
 * have run out.
 */
export function topPicks(items: WorkItem[], limit: number, perRepo = 2) {
  const counts = new Map<string, number>();
  const chosen = new Set<WorkItem>();
  for (const item of items) {
    if (chosen.size >= limit) break;
    const used = counts.get(item.repo) ?? 0;
    if (used >= perRepo) continue;
    counts.set(item.repo, used + 1);
    chosen.add(item);
  }
  for (const item of items) {
    if (chosen.size >= limit) break;
    chosen.add(item);
  }
  return items.filter((item) => chosen.has(item));
}

/** `go`: yours to finish now. `hold`: needs you first. `wait`: not on you. */
export type Tone = "go" | "hold" | "wait";
export type Action = { label: string; tone: Tone };

/** The states in which GitHub's own merge button works. */
const MERGE_STATES = ["CLEAN", "HAS_HOOKS", "UNSTABLE"];

function pullAction(item: WorkItem): Action {
  const pull = item.pull;
  if (item.draft) return { label: "Finish this draft", tone: "hold" };
  if (!pull) return { label: "Check this pull request", tone: "wait" };
  if (pull.mergeable === "CONFLICTING")
    return { label: "Fix merge conflicts", tone: "hold" };
  if (pull.checks === "FAILURE" || pull.checks === "ERROR")
    return { label: "Fix failing checks", tone: "hold" };
  if (pull.review === "CHANGES_REQUESTED")
    return { label: "Answer the review", tone: "hold" };
  if (pull.checks === "PENDING" || pull.checks === "EXPECTED")
    return { label: "Wait for checks", tone: "wait" };
  if (pull.review === "REVIEW_REQUIRED")
    return { label: "Wait for review", tone: "wait" };
  if (pull.mergeState === "BEHIND")
    return { label: "Update this branch", tone: "hold" };
  if (pull.mergeState === "BLOCKED")
    return { label: "See what blocks the merge", tone: "wait" };
  if (pull.mergeable === "MERGEABLE" && MERGE_STATES.includes(pull.mergeState))
    return { label: "Merge this pull request", tone: "go" };
  return { label: "Check this pull request", tone: "wait" };
}

/** The one thing to do with a card, given the column it is in. */
export function actionOf(item: WorkItem, step: Step): Action {
  if (step === "finish")
    return item.kind === "pr"
      ? pullAction(item)
      : { label: "Close this parent", tone: "go" };
  if (step === "decide") {
    if (item.kind === "pr")
      return { label: "Review this pull request", tone: "hold" };
    return labelled(item, DECISION_LABELS)
      ? { label: "Make the decision", tone: "hold" }
      : { label: "Do this one yourself", tone: "hold" };
  }
  if (step === "start") return { label: "Start this issue", tone: "go" };
  if (step === "triage")
    return {
      label: item.kind === "pr" ? "Review or close it" : "Assign or close it",
      tone: "wait",
    };
  if (step === "blocked") return { label: "Wait for its blocker", tone: "wait" };
  return { label: "Wait for its assignee", tone: "wait" };
}

const CHECKS: Record<string, string> = {
  SUCCESS: "Checks pass.",
  FAILURE: "Checks fail.",
  ERROR: "Checks fail.",
  PENDING: "Checks are running.",
  EXPECTED: "Checks are running.",
};

/** The line under the title: why the card is in this column. */
export function whyOf(item: WorkItem, step: Step): string {
  if (item.kind === "pr") {
    if (!item.pull) return "";
    const merge =
      item.pull.mergeable === "MERGEABLE"
        ? "No conflicts with the base branch."
        : item.pull.mergeable === "CONFLICTING"
          ? "Conflicts with the base branch."
          : "GitHub has not said whether it can merge.";
    const checks = item.pull.checks
      ? (CHECKS[item.pull.checks] ?? "")
      : "No checks have run.";
    const state =
      item.pull.mergeState === "BEHIND"
        ? "The base branch has moved on."
        : item.pull.mergeState === "BLOCKED"
          ? "A branch rule is not met."
          : "";
    return [merge, checks, state].filter(Boolean).join(" ");
  }
  if (step === "triage" || step === "others") return "";
  const links = item.links;
  if (!links) return "Its blockers could not be read.";
  if (step === "finish") return `All ${links.sub.total} sub-issues are closed.`;
  if (links.blocker) {
    const { number, title, count, viaParent } = links.blocker;
    const more = count > 1 ? ` and ${count - 1} more` : "";
    return `${viaParent ? "Its parent waits on" : "Waits on"} #${number} ${title}${more}`;
  }
  return links.parent ? `Part of ${links.parent.title}` : "";
}
