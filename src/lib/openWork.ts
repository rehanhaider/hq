import { z } from "zod";

/**
 * Open issues and pull requests as the app reads them: one shape for both,
 * because a thing waiting on you is a thing waiting on you whether it carries
 * a diff or not. Everything here is pure — the fetching, caching, and token
 * handling live on the server side.
 */
export type WorkLabel = { name: string; color: string };
/** Which search found the row: why it is waiting on the signed-in login. */
export type WorkReason = "assigned" | "review" | "authored";
/** How an issue sits among the others, from GitHub's sub-issues and dependencies. */
export type WorkLinks = {
  parent: {
    repo: string;
    number: number;
    title: string;
    sub: { total: number; completed: number };
  } | null;
  sub: { total: number; completed: number };
  /**
   * The first open issue it waits on, and how many there are. A child is
   * blocked when any parent above it is: GitHub records that only on the
   * issue the blocker was set on.
   */
  blocker: {
    number: number;
    title: string;
    count: number;
    viaParent: boolean;
  } | null;
  /** Open issues that wait on this one. */
  unblocks: number;
};
/** What stands between a pull request and its merge, in GitHub's own words. */
export type WorkPull = {
  additions: number;
  deletions: number;
  mergeable: string;
  /** Conflicts aside: whether branch protection would let it merge as it is. */
  mergeState: string;
  /** `null` when no check has reported on the last commit. */
  checks: string | null;
  review: string | null;
};
export type WorkItem = {
  id: number;
  /** GraphQL's id for the same row, which is how its details are asked for. */
  nodeId?: string;
  kind: "issue" | "pr";
  repo: string;
  number: number;
  title: string;
  url: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  labels: WorkLabel[];
  draft: boolean;
  /** Nobody has picked it up: the one thing that makes a row triage. */
  unassigned: boolean;
  reasons: WorkReason[];
  /** Read for my own rows only, and absent when GitHub would not say. */
  links?: WorkLinks;
  pull?: WorkPull;
};
/**
 * Two lists, because there are two reasons to look: the work that is mine,
 * and the work in my repositories that nobody has taken. Counts are not
 * carried here — the view recomputes them from whatever it is showing.
 */
export type OpenWork = {
  connected: boolean;
  /** The signed-in GitHub login, when the lists were loaded for an account. */
  login?: string;
  mine: WorkItem[];
  triage: WorkItem[];
  fetchedAt: string;
  error?: string;
};

export const searchItemSchema = z.object({
  id: z.number(),
  node_id: z.string().optional(),
  number: z.number(),
  title: z.string(),
  html_url: z.string(),
  repository_url: z.string(),
  user: z.object({ login: z.string() }).nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  draft: z.boolean().optional(),
  pull_request: z.unknown().optional(),
  labels: z
    .array(z.object({ name: z.string(), color: z.string().nullable().optional() }))
    .optional(),
  assignees: z.array(z.object({ login: z.string() })).nullable().optional(),
  assignee: z.object({ login: z.string() }).nullable().optional(),
});
export type SearchItem = z.infer<typeof searchItemSchema>;
export const searchResponseSchema = z.object({
  total_count: z.number().optional(),
  incomplete_results: z.boolean().optional(),
  items: z.array(searchItemSchema),
});

/** `https://api.github.com/repos/owner/name` — the only place the repo name is. */
export function repoOf(repositoryUrl: string) {
  const parts = repositoryUrl.split("/").filter(Boolean);
  return parts.slice(-2).join("/");
}

/** `owner/name` → `name`, for a narrow column where the owner crowds out the title. */
export function repoName(repo: string) {
  return repo.split("/").at(-1) || repo;
}

export function normalise(raw: SearchItem): WorkItem {
  const assignees = [
    ...(raw.assignees ?? []),
    ...(raw.assignee ? [raw.assignee] : []),
  ];
  return {
    id: raw.id,
    ...(raw.node_id ? { nodeId: raw.node_id } : {}),
    kind: raw.pull_request ? "pr" : "issue",
    repo: repoOf(raw.repository_url),
    number: raw.number,
    title: raw.title,
    url: raw.html_url,
    author: raw.user?.login ?? "unknown",
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    labels: (raw.labels ?? []).map((label) => ({
      name: label.name,
      color: label.color ?? "",
    })),
    draft: raw.draft ?? false,
    unassigned: assignees.length === 0,
    reasons: [],
  };
}

export function normaliseAll(raws: SearchItem[]) {
  return dedupe(raws.map(normalise));
}

/**
 * The same issue comes back from several searches — assigned to me, in an org
 * I belong to, authored by me. One row per id.
 */
export function dedupe(items: WorkItem[]) {
  const byId = new Map<number, WorkItem>();
  for (const item of items) if (!byId.has(item.id)) byId.set(item.id, item);
  return [...byId.values()];
}

/**
 * The dedupe that remembers: one row per id, keeping every reason it was
 * found for in search order.
 */
function withReasons(lists: { items: WorkItem[]; reason: WorkReason }[]) {
  const byId = new Map<number, WorkItem>();
  for (const { items, reason } of lists)
    for (const item of items) {
      const seen = byId.get(item.id);
      if (seen) {
        if (!seen.reasons.includes(reason)) seen.reasons.push(reason);
      } else byId.set(item.id, { ...item, reasons: [reason] });
    }
  return [...byId.values()];
}

export function byOldestUpdated(a: WorkItem, b: WorkItem) {
  return (
    a.updatedAt.localeCompare(b.updatedAt) || a.repo.localeCompare(b.repo) || a.number - b.number
  );
}
export function byOldestCreated(a: WorkItem, b: WorkItem) {
  return (
    a.createdAt.localeCompare(b.createdAt) || a.repo.localeCompare(b.repo) || a.number - b.number
  );
}

/**
 * The two lists. Mine is the union of the three personal searches — assigned
 * to me, waiting on my review, opened by me — deduped into one row per id.
 * Triage is everything the sweep across my repositories found that nobody has
 * been given; a thing of mine with no assignee is in both, which is true.
 *
 * Each row of mine keeps every search that found it, so a view can say why
 * the row is waiting: review first, then assignment, then authorship.
 */
export function buildOpenWork(
  lists: {
    assigned: WorkItem[];
    reviewRequested: WorkItem[];
    authored: WorkItem[];
    everything: WorkItem[];
  },
  fetchedAt: string,
  error?: string,
  login?: string,
): OpenWork {
  const mine = withReasons([
    { items: lists.assigned, reason: "assigned" },
    { items: lists.reviewRequested, reason: "review" },
    { items: lists.authored, reason: "authored" },
  ]).sort(byOldestCreated);
  const triage = dedupe(lists.everything)
    .filter((item) => item.unassigned)
    .sort(byOldestCreated);
  return {
    connected: true,
    mine,
    triage,
    fetchedAt,
    ...(login ? { login } : {}),
    ...(error ? { error } : {}),
  };
}

export function emptyOpenWork(
  fetchedAt: string,
  error?: string,
  connected = true,
): OpenWork {
  return {
    connected,
    mine: [],
    triage: [],
    fetchedAt,
    ...(error ? { error } : {}),
  };
}

/**
 * The sweep across everything the account reaches. GitHub's search ANDs a
 * repeated `user:`/`org:`/`repo:` qualifier — two owners at once match
 * nothing — so the owners are OR'd inside one query instead, and the query is
 * split so no single one carries an unreasonable pile of terms. Only
 * unassigned rows are asked for: triage is all the sweep feeds, and search
 * allows too few requests a minute to page through the rest.
 */
const TERMS_PER_QUERY = 6;
/** Past four batches the collaborations are a long tail, not a workload. */
const MAX_COLLABORATION_QUERIES = 4;
function chunk(values: string[], size: number) {
  const out: string[][] = [];
  for (const value of values) {
    const last = out.at(-1);
    if (last && last.length < size) last.push(value);
    else out.push([value]);
  }
  return out;
}
export function sweepQueries(
  login: string,
  orgs: string[],
  collaborations: string[],
) {
  const owners = [`user:${login}`, ...orgs.map((org) => `org:${org}`)];
  const groups = chunk(owners, TERMS_PER_QUERY);
  // A repository I only collaborate on belongs to neither me nor an org I am
  // in, so it has to be named outright.
  const repos = chunk(
    collaborations.map((repo) => `repo:${repo}`),
    TERMS_PER_QUERY,
  );
  const used = repos.slice(0, MAX_COLLABORATION_QUERIES);
  return {
    queries: [...groups, ...used].map(
      (group) => `is:open archived:false no:assignee (${group.join(" OR ")})`,
    ),
    skipped: collaborations.length - used.flat().length,
  };
}

/** How long a thing has been waiting, in one or two characters plus a unit. */
export function age(iso: string, now = Date.now()) {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 28) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 52) return `${weeks}w`;
  return `${Math.floor(days / 365)}y`;
}

const blockersSchema = z.object({
  nodes: z.array(
    z.object({ number: z.number(), title: z.string(), state: z.string() }),
  ),
});
const subIssuesSchema = z.object({ total: z.number(), completed: z.number() });
/** An issue above another, up to the top of its tree. */
type Ancestor = {
  blockedBy: z.infer<typeof blockersSchema>;
  parent?: Ancestor | null;
};
const ancestorSchema: z.ZodType<Ancestor> = z.object({
  blockedBy: blockersSchema,
  parent: z.lazy(() => ancestorSchema.nullish()),
});
const issueDetailSchema = z.object({
  __typename: z.literal("Issue"),
  id: z.string(),
  parent: z
    .object({
      number: z.number(),
      title: z.string(),
      repository: z.object({ nameWithOwner: z.string() }),
      subIssuesSummary: subIssuesSchema,
      blockedBy: blockersSchema,
      parent: ancestorSchema.nullish(),
    })
    .nullable(),
  subIssuesSummary: subIssuesSchema,
  issueDependenciesSummary: z.object({ blocking: z.number() }),
  blockedBy: blockersSchema,
});
const pullDetailSchema = z.object({
  __typename: z.literal("PullRequest"),
  id: z.string(),
  additions: z.number(),
  deletions: z.number(),
  mergeable: z.string(),
  mergeStateStatus: z.string(),
  reviewDecision: z.string().nullable(),
  commits: z.object({
    nodes: z.array(
      z.object({
        commit: z.object({
          statusCheckRollup: z.object({ state: z.string() }).nullable(),
        }),
      }),
    ),
  }),
});
/** A row the token may not read comes back as `null`, with a message beside it. */
export const detailResponseSchema = z.object({
  data: z.object({
    nodes: z.array(
      z
        .discriminatedUnion("__typename", [issueDetailSchema, pullDetailSchema])
        .nullable(),
    ),
  }),
  errors: z.array(z.object({ message: z.string() })).optional(),
});
export type WorkDetail = NonNullable<
  z.infer<typeof detailResponseSchema>["data"]["nodes"][number]
>;

/** GitHub nests sub-issues eight levels deep, so a leaf has seven above it. */
const ANCESTORS = 7;
/** The parents above the first one, each asked only what it waits on. */
function ancestorQuery(levels: number): string {
  return levels ? ` parent{blockedBy(first:50){...B}${ancestorQuery(levels - 1)}}` : "";
}
export const DETAIL_QUERY = `query($ids:[ID!]!){nodes(ids:$ids){__typename
... on Issue{id parent{number title repository{nameWithOwner} subIssuesSummary{total completed} blockedBy(first:50){...B}${ancestorQuery(ANCESTORS - 1)}} subIssuesSummary{total completed} issueDependenciesSummary{blocking} blockedBy(first:50){...B}}
... on PullRequest{id additions deletions mergeable mergeStateStatus reviewDecision commits(last:1){nodes{commit{statusCheckRollup{state}}}}}}}
fragment B on IssueConnection{nodes{number title state}}`;

function openBlocker(
  blockers: z.infer<typeof blockersSchema>,
  viaParent: boolean,
): WorkLinks["blocker"] {
  const open = blockers.nodes.filter((node) => node.state === "OPEN");
  const first = open[0];
  return first
    ? { number: first.number, title: first.title, count: open.length, viaParent }
    : null;
}

/** The nearest open blocker on any issue above, however far up it was set. */
function inheritedBlocker(above?: Ancestor | null): WorkLinks["blocker"] {
  return above
    ? (openBlocker(above.blockedBy, true) ?? inheritedBlocker(above.parent))
    : null;
}

/** The feed's rows with what GraphQL knows about them; the id has done its job. */
export function withDetails(
  items: WorkItem[],
  details: Map<string, WorkDetail>,
): WorkItem[] {
  return items.map(({ nodeId, ...item }) => {
    const detail = nodeId ? details.get(nodeId) : undefined;
    if (!detail) return item;
    if (detail.__typename === "PullRequest")
      return {
        ...item,
        pull: {
          additions: detail.additions,
          deletions: detail.deletions,
          mergeable: detail.mergeable,
          mergeState: detail.mergeStateStatus,
          checks: detail.commits.nodes[0]?.commit.statusCheckRollup?.state ?? null,
          review: detail.reviewDecision,
        },
      };
    const { parent } = detail;
    return {
      ...item,
      links: {
        parent: parent
          ? {
              repo: parent.repository.nameWithOwner,
              number: parent.number,
              title: parent.title,
              sub: parent.subIssuesSummary,
            }
          : null,
        sub: detail.subIssuesSummary,
        blocker: openBlocker(detail.blockedBy, false) ?? inheritedBlocker(parent),
        unblocks: detail.issueDependenciesSummary.blocking,
      },
    };
  });
}
