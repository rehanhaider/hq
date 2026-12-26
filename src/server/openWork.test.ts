import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityStore } from "./db";

let store: ActivityStore;
vi.mock("./db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./db")>();
  return { ...actual, getStore: () => store };
});

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

/** A GitHub that answers every sweep request, counting how many arrive. */
function fakeGithub() {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/user")) return json({ login: "me", id: 1 });
      if (url.includes("/user/orgs")) return json([]);
      if (url.includes("/user/repos")) return json([]);
      if (url.includes("/search/issues")) return json({ items: [] });
      throw new Error(`unexpected ${url}`);
    }),
  );
  return calls;
}

beforeEach(() => {
  store = new ActivityStore(":memory:");
  vi.stubEnv("GITHUB_TOKEN", "test-only");
  vi.resetModules();
});
afterEach(() => {
  if (store?.db.isOpen) store.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("openWork feed", () => {
  it("sweeps live when nothing is cached, then saves the result", async () => {
    const calls = fakeGithub();
    const { openWork } = await import("./openWork");
    const feed = await openWork();
    expect(feed.connected).toBe(true);
    expect(calls.some((url) => url.includes("/search/issues"))).toBe(true);
    expect(store.read("openWork")).toMatchObject({ login: "me" });
  });

  it("serves a saved copy at once and refreshes it behind the page", async () => {
    const saved = {
      connected: true,
      login: "me",
      mine: [],
      triage: [],
      everything: [],
      fetchedAt: new Date(Date.now() - 60 * 60000).toISOString(),
    };
    store.write("openWork", saved);
    const calls = fakeGithub();
    const { openWork } = await import("./openWork");
    const feed = await openWork();
    expect(feed.fetchedAt).toBe(saved.fetchedAt);
    // The background sweep has started even though the page did not wait.
    await vi.waitFor(() =>
      expect(calls.some((url) => url.includes("/search/issues"))).toBe(true),
    );
    await vi.waitFor(() =>
      expect(
        (store.read<{ fetchedAt: string }>("openWork") ?? saved).fetchedAt,
      ).not.toBe(saved.fetchedAt),
    );
  });

  it("does not sweep again while the copy is fresh", async () => {
    store.write("openWork", {
      connected: true,
      login: "me",
      mine: [],
      triage: [],
      everything: [],
      fetchedAt: new Date().toISOString(),
    });
    const calls = fakeGithub();
    const { openWork, warmOpenWork } = await import("./openWork");
    await openWork();
    warmOpenWork();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toEqual([]);
  });
});

describe("cachedOpenWork", () => {
  it("returns null at once when nothing is saved, sweeping behind the page", async () => {
    const calls = fakeGithub();
    const { cachedOpenWork } = await import("./openWork");
    expect(cachedOpenWork()).toBeNull();
    await vi.waitFor(() =>
      expect(store.read("openWork")).toMatchObject({ login: "me" }),
    );
    expect(calls.some((url) => url.includes("/search/issues"))).toBe(true);
  });

  it("returns the saved copy without waiting on a refresh", async () => {
    const saved = {
      connected: true,
      login: "me",
      mine: [],
      triage: [],
      everything: [],
      fetchedAt: new Date(Date.now() - 60 * 60000).toISOString(),
    };
    store.write("openWork", saved);
    const calls = fakeGithub();
    const { cachedOpenWork } = await import("./openWork");
    expect(cachedOpenWork()).toEqual(saved);
    await vi.waitFor(() =>
      expect(calls.some((url) => url.includes("/search/issues"))).toBe(true),
    );
  });
});

describe("open work details", () => {
  const found = (id: number, assignee = "me") => ({
    id,
    node_id: `I_${id}`,
    number: id,
    title: `Issue ${id}`,
    html_url: `https://github.com/me/app/issues/${id}`,
    repository_url: "https://api.github.com/repos/me/app",
    user: { login: "me" },
    created_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-05T00:00:00Z",
    assignees: [{ login: assignee }],
  });
  /** A GitHub with `total` issues assigned to me and an answer for GraphQL. */
  function assigned(total: number, graphql: (ids: string[]) => unknown) {
    const batches: string[][] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        if (url.pathname === "/user") return json({ login: "me", id: 1 });
        if (url.pathname.startsWith("/user/")) return json([]);
        if (url.pathname === "/graphql") {
          const { ids } = JSON.parse(String(init?.body)).variables;
          batches.push(ids);
          return json(graphql(ids));
        }
        if (url.searchParams.get("q") !== "is:open archived:false assignee:@me")
          return json({ items: [] });
        const from = (Number(url.searchParams.get("page")) - 1) * 100;
        const items = Array.from(
          { length: Math.max(0, Math.min(100, total - from)) },
          (_, n) => found(from + n + 1),
        );
        const response = json({ items });
        if (from + 100 < total) response.headers.set("link", 'rel="next"');
        return response;
      }),
    );
    return batches;
  }
  const detail = (id: string) => ({
    __typename: "Issue",
    id,
    parent: null,
    subIssuesSummary: { total: 0, completed: 0 },
    issueDependenciesSummary: { blocking: 2 },
    blockedBy: { nodes: [] },
  });

  it("reads past three hundred rows and describes every one", async () => {
    const batches = assigned(302, (ids) => ({
      data: { nodes: ids.map(detail) },
    }));
    const { loadOpenWork } = await import("./openWork");
    const work = await loadOpenWork();
    expect(work.error).toBeUndefined();
    expect(work.mine).toHaveLength(302);
    expect(work.mine.every((item) => item.links?.unblocks === 2)).toBe(true);
    expect(batches.every((ids) => ids.length <= 50)).toBe(true);
    expect(batches.flat()).toHaveLength(302);
  });

  it("keeps the rows and says so when GitHub withholds some details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    assigned(2, (ids) => ({
      data: { nodes: ids.map((id) => (id === "I_1" ? null : detail(id))) },
      errors: [{ message: "Resource protected by organization SAML" }],
    }));
    const { loadOpenWork } = await import("./openWork");
    const work = await loadOpenWork();
    expect(work.mine.map((item) => Boolean(item.links))).toEqual([false, true]);
    expect(work.error).toMatch(/wrong column/);
  });

  it("waits for the next minute rather than run past the search limit", async () => {
    vi.useFakeTimers();
    // Three full searches are thirty pages: more than one minute allows.
    const at: number[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.pathname === "/user") return json({ login: "me", id: 1 });
        if (url.pathname.startsWith("/user/")) return json([]);
        if (url.pathname === "/graphql") return json({ data: { nodes: [] } });
        at.push(Date.now());
        if (at.filter((time) => Date.now() - time < 60000).length > 30)
          return new Response("{}", { status: 429 });
        if (url.searchParams.get("q")?.includes("no:assignee"))
          return json({ items: [] });
        const from = (Number(url.searchParams.get("page")) - 1) * 100;
        const items = Array.from({ length: 100 }, (_, n) => found(from + n + 1));
        const response = json({ items });
        response.headers.set("link", 'rel="next"');
        return response;
      }),
    );
    const { loadOpenWork } = await import("./openWork");
    const loading = loadOpenWork();
    await vi.advanceTimersByTimeAsync(130000);
    const work = await loading;
    expect(at).toHaveLength(31);
    expect(work.error).toBeUndefined();
    expect(work.mine).toHaveLength(1000);
  });
});
