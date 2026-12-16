import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ClientOnly,
  Link,
  useBlocker,
  useHydrated,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowLeft, ChevronDown, ChevronRight, FilePlus2, FileText, ListFilter, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  compareIndexPages,
  DEFAULT_PAGE_TITLE,
  displayPageTitle,
  editorPageTitle,
  filterPageSearchResults,
  hasFilters,
  persistedPageTitle,
  relativeTime,
  sortPages,
  splitTagNames,
  type ContentBlock,
  type ContentPage,
  type ContentProperties,
  type ContentSort,
  type PageDetail,
} from "@/lib/content";
import { bookmarkUrlsFromDocument } from "@/lib/linkPreview";
import { tweetIdsFromDocument } from "@/lib/tweet";
import { createUploadGate } from "@/lib/uploads";
import {
  contentKeys,
  contentPropertiesQuery,
  invalidateContent,
  pageQuery,
  pagesQuery,
} from "@/queries/content";
import { linkPreviewQuery } from "@/queries/linkPreview";
import { tweetEmbedQuery } from "@/queries/tweet";
import {
  createContentProperty,
  createPage,
  movePage,
  savePage,
  setPagePinned,
  setPageProperties,
  trashPage,
} from "@/server/fns";
import { ContentToolbar, type ToolbarPatch } from "./ContentToolbar";
import { SearchBox } from "./SearchBox";
import { PageIcon } from "./PageTypeIcon";
import { byId, Chip } from "./properties";
import { PropertyPanel, type PropertyPatch } from "./PropertyPanel";
import { useUI } from "@/store/ui";

const ContentEditor = lazy(() =>
  import("./ContentEditor").then((module) => ({ default: module.ContentEditor })),
);

type SaveState = "saved" | "dirty" | "saving" | "error";

function readableError(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback;
  const message = error.message.trim();
  if (
    !message ||
    message.length > 240 ||
    message.startsWith("[") ||
    message.startsWith("{") ||
    message.includes('"code"')
  )
    return fallback;
  return message;
}

type PageTree = {
  /** Each sibling group in display order, keyed by parent; root is `null`. */
  children: Map<string | null, ContentPage[]>;
  /** Pages the root cannot reach (missing parent or a cycle). */
  orphans: ContentPage[];
};

/**
 * Groups the pages on screen by parent. When the index is filtered to one
 * page's tree, `rootId` stands in for the root: the filtered page's own
 * siblings are off screen, so it heads the top group alone and every group
 * below it is whole.
 */
export function pageTree(pages: ContentPage[], rootId: string | null = null): PageTree {
  const byParent = new Map<string | null, ContentPage[]>();
  for (const page of pages) {
    const parentId = page.id === rootId ? null : page.parentId;
    const siblings = byParent.get(parentId) ?? [];
    siblings.push(page);
    byParent.set(parentId, siblings);
  }
  for (const siblings of byParent.values()) siblings.sort(compareIndexPages);
  // Only groups reachable from the root are kept, so a cycle can never recurse.
  const children = new Map<string | null, ContentPage[]>();
  const seen = new Set<string>();
  const visit = (parentId: string | null) => {
    const group = (byParent.get(parentId) ?? []).filter((page) => !seen.has(page.id));
    for (const page of group) seen.add(page.id);
    children.set(parentId, group);
    for (const page of group) visit(page.id);
  };
  visit(null);
  return { children, orphans: pages.filter((page) => !seen.has(page.id)) };
}

export function pageRows(
  pages: ContentPage[],
  searching: boolean,
  rootId: string | null = null,
  collapsed?: ReadonlySet<string>,
  sort: ContentSort = "manual",
) {
  // Keep pins first within each sibling group. A display sort must never
  // change the stored order or separate a child from its parent.
  const ordered = (group: ContentPage[]) =>
    sort === "manual"
      ? group
      : sortPages(group, sort).sort((a, b) => Number(b.pinned) - Number(a.pinned));
  if (searching) return ordered(pages).map((page) => ({ page, depth: 0 }));
  const { children, orphans } = pageTree(pages, rootId);
  const rows: { page: ContentPage; depth: number }[] = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const page of ordered(children.get(parentId) ?? [])) {
      rows.push({ page, depth });
      if (collapsed?.has(page.id)) continue;
      visit(page.id, depth + 1);
    }
  };
  visit(null, 0);
  for (const page of ordered(orphans)) rows.push({ page, depth: 0 });
  return rows;
}

/** How many recently updated pages the landing offers; the list has the rest. */
const RECENT_PAGES = 5;

/**
 * What the pane beside the list offers while no page is open, newest edit
 * first. Top-level pages only: a subpage has no status of its own and is
 * reached from the page above it. A pinned page is listed once, as pinned.
 */
export function landingPages(pages: ContentPage[]) {
  const recent = sortPages(
    pages.filter((page) => page.parentId === null),
    "updated",
  );
  return {
    pinned: recent.filter((page) => page.pinned),
    recent: recent.filter((page) => !page.pinned).slice(0, RECENT_PAGES),
  };
}

/**
 * Which page subtrees the index has folded shut. The list is the memory;
 * the view only asks whether an id is in it. Sibling to the Work view's
 * collapsed repos — same localStorage home, different key.
 */
export const COLLAPSED_PAGES_KEY = "hq:content-collapsed-pages";

type CollapsedStorage = Pick<Storage, "getItem" | "setItem">;

/** Ids that should render folded; anything else stays open. */
export function readCollapsedPages(storage?: CollapsedStorage | null): string[] {
  try {
    const raw = storage?.getItem(COLLAPSED_PAGES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
}

export function writeCollapsedPages(
  ids: readonly string[],
  storage?: CollapsedStorage | null,
) {
  try {
    storage?.setItem(COLLAPSED_PAGES_KEY, JSON.stringify([...ids]));
  } catch {
    /* nothing to remember it with */
  }
}

/** The page's localStorage; touching it throws where storage is blocked. */
function browserStorage(): CollapsedStorage | null {
  return localStorage;
}

/**
 * The folds the index first renders with. Before hydration the server's
 * render has no storage to read, so the index starts open and an effect
 * restores the folds; after it, they are read straight away.
 */
export function initialCollapsedPages(
  hydrated: boolean,
  storage: () => CollapsedStorage | null,
): string[] {
  if (!hydrated) return [];
  try {
    return readCollapsedPages(storage());
  } catch {
    return [];
  }
}

/** Fold or unfold one page's subpages; order is stable for the stored list. */
export function toggleCollapsedPage(
  collapsed: readonly string[],
  id: string,
): string[] {
  const next = new Set(collapsed);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return [...next].sort((a, b) => a.localeCompare(b));
}

/**
 * Every ancestor of the given page, walking up `parentId`. Used to keep the
 * open page visible: selecting a page unfolds the chain above it.
 */
export function ancestorIds(
  pages: ContentPage[],
  id: string | undefined,
): Set<string> {
  const ancestors = new Set<string>();
  if (!id) return ancestors;
  const byId = new Map(pages.map((page) => [page.id, page]));
  let current = byId.get(id)?.parentId ?? null;
  while (current) {
    if (ancestors.has(current)) break;
    ancestors.add(current);
    current = byId.get(current)?.parentId ?? null;
  }
  return ancestors;
}

/** Unfold every ancestor of the given page; ids not on screen stay as they were. */
export function expandAncestors(
  collapsed: readonly string[],
  pages: ContentPage[],
  id: string | undefined,
): string[] {
  if (!id || collapsed.length === 0) return [...collapsed];
  const ancestors = ancestorIds(pages, id);
  if (ancestors.size === 0) return [...collapsed];
  return collapsed.filter((entry) => !ancestors.has(entry));
}

/**
 * True when every sibling group on screen is whole, so a drag saves an order
 * the user could see: a search or a property filter hides siblings, while a
 * tree filter keeps each group below the filtered page complete. Sortable
 * needs at least one group with something to swap.
 */
export function canSortIndex(tree: PageTree, searching: boolean) {
  if (searching) return false;
  return [...tree.children.values()].some((group) => {
    const pinned = group.filter((page) => page.pinned).length;
    return pinned > 1 || group.length - pinned > 1;
  });
}

/**
 * The sibling order a drop produces, or null when it changes nothing. The
 * dragged page takes the hovered sibling's slot, downward moves landing past
 * it, exactly as the drag preview shows. Nesting never changes, and the group
 * keeps the display orders it already holds, so a sibling this drag did not
 * name cannot collide with it.
 */
export function reorderedSiblings(
  tree: PageTree,
  activePage: ContentPage,
  overId: string,
) {
  const siblings = (tree.children.get(activePage.parentId) ?? []).filter(
    (page) => page.pinned === activePage.pinned,
  );
  const from = siblings.findIndex((page) => page.id === activePage.id);
  const to = siblings.findIndex((page) => page.id === overId);
  if (from < 0 || to < 0 || from === to) return null;
  const orderedIds = arrayMove(siblings, from, to).map((page) => page.id);
  const slots = siblings.map((page) => page.order).sort((a, b) => a - b);
  return {
    orderedIds,
    orderOf: new Map(orderedIds.map((id, index) => [id, slots[index]!])),
  };
}

// Only the dragged page's siblings can be dropped on. Nesting never changes
// here, so a nested row must not steal the drop: with siblings in their own
// SortableContext, the preview and the saved order are then the same list.
/**
 * Counts every page below the given id. Trashing moves the whole subtree, so
 * the delete confirmation names how many subpages go with the page.
 */
export function countDescendants(pages: ContentPage[], id: string) {
  const childrenOf = new Map<string | null, string[]>();
  for (const page of pages) {
    const list = childrenOf.get(page.parentId) ?? [];
    list.push(page.id);
    childrenOf.set(page.parentId, list);
  }
  let count = 0;
  const stack = [...(childrenOf.get(id) ?? [])];
  while (stack.length) {
    const current = stack.pop()!;
    count += 1;
    stack.push(...(childrenOf.get(current) ?? []));
  }
  return count;
}

/**
 * True when `pageId` is the ancestor itself or sits below it. After a trash
 * the index checks this to decide whether the open editor was inside the
 * removed subtree and should return to the list.
 */
export function isInSubtree(
  pages: ContentPage[],
  pageId: string,
  ancestorId: string,
) {
  if (pageId === ancestorId) return true;
  const byId = new Map(pages.map((page) => [page.id, page]));
  let current = byId.get(pageId);
  while (current?.parentId) {
    if (current.parentId === ancestorId) return true;
    current = byId.get(current.parentId);
  }
  return false;
}

const sameLevelCollision: CollisionDetection = (args) => {
  const current = args.active.data.current as
    | { parentId?: string | null; pinned?: boolean }
    | undefined;
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter((container) => {
      const data = container.data.current as
        | { parentId?: string | null; pinned?: boolean }
        | undefined;
      return data?.parentId === current?.parentId && data?.pinned === current?.pinned;
    }),
  });
};

export function ContentWorkspace() {
  const search = useSearch({ from: "/content" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const list = useQuery(pagesQuery(search.q));
  const hierarchy = useQuery(pagesQuery());
  const propertyQuery = useQuery(contentPropertiesQuery);
  const properties: ContentProperties = propertyQuery.data ?? {
    statuses: [],
    types: [],
    tags: [],
    subpageTypes: [],
  };
  const selectedId = search.page;
  const detail = useQuery(pageQuery(selectedId ?? ""));
  const [draft, setDraft] = useState<PageDetail | null>(null);
  const draftRef = useRef<PageDetail | null>(null);
  const loadedId = useRef<string | null>(null);
  const changed = useRef(0);
  const saved = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drainPromise = useRef<Promise<boolean> | null>(null);
  // Property saves go out one at a time. A picker that stays open sends each
  // click's whole list, and two requests racing could let the older list land
  // last and overwrite the newer one.
  const propertySaves = useRef<Promise<void>>(Promise.resolve());
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState("");
  const [saveConflict, setSaveConflict] = useState(false);
  const [saveUnavailable, setSaveUnavailable] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [editorGeneration, setEditorGeneration] = useState(0);
  const [actionError, setActionError] = useState("");
  const [deletingPage, setDeletingPage] = useState<ContentPage | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteBusyRef = useRef(false);
  const [deleteScope, setDeleteScope] = useState<ContentPage[] | null>(null);
  const staleRevision = useRef<number | null>(null);
  const recoveringRef = useRef(false);
  const uploads = useRef(createUploadGate()).current;
  const [uploadBusy, setUploadBusy] = useState(false);

  const onUploadStart = useCallback(() => {
    uploads.start();
    setUploadBusy(true);
  }, [uploads]);
  const onUploadEnd = useCallback(() => {
    uploads.end();
    setUploadBusy(uploads.busy);
  }, [uploads]);

  const applyFreshDetail = useCallback(
    (next: PageDetail) => {
      if (next.id !== selectedId) return false;
      const current = draftRef.current;
      const samePage = loadedId.current === next.id && current?.id === next.id;
      if (
        samePage &&
        (next.revision <= current.revision ||
          saved.current < changed.current ||
          drainPromise.current !== null ||
          uploads.busy ||
          recoveringRef.current)
      )
        return false;
      loadedId.current = next.id;
      draftRef.current = next;
      setDraft(next);
      if (samePage) setEditorGeneration((generation) => generation + 1);
      changed.current = 0;
      saved.current = 0;
      staleRevision.current = null;
      setSaveState("saved");
      setSaveError("");
      setSaveConflict(false);
      setSaveUnavailable(false);
      return true;
    },
    [selectedId],
  );

  // `loadedId` is what guards the open draft: while it still names the page
  // in the editor, fresh detail cannot overwrite unsaved text. A navigation
  // that is blocked has not moved the selection yet and may never move it, so
  // the guard is dropped here, once the selection has actually changed, and
  // never by the caller that asked to navigate.
  useEffect(() => {
    if (loadedId.current !== selectedId) loadedId.current = null;
  }, [selectedId]);

  useEffect(() => {
    if (!detail.data) return;
    applyFreshDetail(detail.data);
  }, [applyFreshDetail, detail.data]);

  const drain = useCallback(() => {
    if (recoveringRef.current) return Promise.resolve(false);
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (drainPromise.current) return drainPromise.current;
    const work = (async () => {
      for (;;) {
        await uploads.idle();
        if (saved.current >= changed.current) {
          setSaveState("saved");
          return true;
        }
        const sequence = changed.current;
        const snapshot = draftRef.current;
        if (!snapshot) return true;
        setSaveState("saving");
        setSaveError("");
        try {
          const result = await savePage({
            data: {
              id: snapshot.id,
              title: persistedPageTitle(snapshot.title),
              revision: snapshot.revision,
              document: snapshot.document,
            },
          });
          if (!result.ok) {
            staleRevision.current = result.current?.revision ?? null;
            setSaveConflict(result.code === "stale");
            setSaveUnavailable(result.code === "trashed" || result.code === "missing");
            setSaveState("error");
            setSaveError(
              result.code === "trashed"
                ? "This page is in the trash. Your unsaved text is still here."
                : result.code === "missing"
                  ? "This page was removed. Your unsaved text is still here."
                : "This page changed in another tab. Your unsaved text is still here.",
            );
            return false;
          }
          if (draftRef.current?.id === snapshot.id) {
            const title =
              sequence === changed.current
                ? editorPageTitle(draftRef.current.title, result.page.title)
                : draftRef.current.title;
            draftRef.current = {
              ...draftRef.current,
              title,
              revision: result.page.revision,
              updatedAt: result.page.updatedAt,
            };
            setDraft((current) =>
              current?.id === snapshot.id
                ? {
                    ...current,
                    title,
                    revision: result.page.revision,
                    updatedAt: result.page.updatedAt,
                  }
                : current,
            );
          }
          saved.current = sequence;
          staleRevision.current = null;
          setSaveConflict(false);
          setSaveUnavailable(false);
          queryClient.setQueryData(contentKeys.detail(snapshot.id), result.page);
          void invalidateContent(queryClient);
        } catch (error) {
          setSaveConflict(false);
          setSaveUnavailable(false);
          setSaveState("error");
          setSaveError(
            readableError(
              error,
              "The page could not be saved. Your text is still here.",
            ),
          );
          return false;
        }
      }
    })();
    drainPromise.current = work;
    void work.finally(() => {
      if (drainPromise.current === work) drainPromise.current = null;
    });
    return work;
  }, [queryClient]);

  const scheduleSave = useCallback(
    (next: PageDetail) => {
      if (recoveringRef.current) return;
      draftRef.current = next;
      setDraft(next);
      changed.current += 1;
      setSaveState("dirty");
      setSaveError("");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void drain(), 600);
    },
    [drain],
  );

  const commitPageTitle = useCallback(() => {
    const current = draftRef.current;
    if (!current || recoveringRef.current) return;
    const title = persistedPageTitle(current.title);
    if (title === current.title) return;
    // Local only: scheduling a save here would mark the page dirty and
    // unmount the failed-save recovery button on the blur that precedes
    // the click.
    draftRef.current = { ...current, title };
    setDraft(draftRef.current);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (saved.current < changed.current) void drain();
    },
    [drain],
  );

  const hasUnsaved =
    saveState !== "saved" || saved.current < changed.current || uploadBusy;
  // The only drain that exists for the sake of leaving, and every way of
  // leaving an edited page goes through it: a row, the breadcrumb, the mobile
  // back arrow, the browser's own back button. The navigation is held, the
  // pending saves are drained, and the navigation then resumes on its own, so
  // leaving normally costs nothing but the save it was going to make anyway.
  // Only a drain that cannot succeed — a conflict, a trashed page, a page
  // that is gone — reaches the user, as the dialog below. The drains
  // elsewhere guard a mutation rather than a navigation: creating, trashing
  // and deleting all need the page's text persisted and its revision current
  // before they run, and the failed-save banner retries on demand.
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => {
      const currentPage = (current.search as { page?: string }).page;
      const nextPage = (next.search as { page?: string }).page;
      return hasUnsaved && (current.pathname !== next.pathname || currentPage !== nextPage);
    },
    enableBeforeUnload: () => hasUnsaved,
    withResolver: true,
  });
  const [drainFailed, setDrainFailed] = useState(false);
  // The blocked resolver this component is draining for. It is the identity
  // of the attempt: a drain whose block has since been resolved, superseded
  // by a later one, or unmounted must not resume a navigation that is no
  // longer the one it was saving for.
  const drainAttempt = useRef<unknown>(null);
  useEffect(() => () => {
    drainAttempt.current = null;
  }, []);
  useEffect(() => {
    if (blocker.status !== "blocked") {
      drainAttempt.current = null;
      setDrainFailed(false);
      return;
    }
    if (drainAttempt.current === blocker) return;
    // A save that already failed would only fail the same way again, and the
    // recovery flow owns the draft while it runs. Ask instead.
    if (saveConflict || saveUnavailable || recovering) {
      setDrainFailed(true);
      return;
    }
    const proceed = blocker.proceed;
    drainAttempt.current = blocker;
    void drain().then((saved) => {
      if (drainAttempt.current !== blocker) return;
      // `proceed` resolves the very navigation that was held, so it runs
      // without consulting shouldBlockFn again and cannot re-block on the
      // `hasUnsaved` this render still sees.
      if (saved) proceed();
      else setDrainFailed(true);
    });
  }, [blocker, drain, recovering, saveConflict, saveUnavailable]);

  // The server already searched titles and body text. Apply property filters
  // here, and use the complete hierarchy to hide archived subtrees. Other
  // filters flatten matches whose parents were filtered out.
  const searching =
    Boolean(search.q) ||
    hasFilters({ ...search, q: undefined, tree: undefined });
  const [localPages, setLocalPages] = useState<ContentPage[] | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  // A click from another page mounts the index after hydration, so the folds
  // are read before its first render; restoring them in an effect would
  // render every row a second time. Only a server-rendered first load waits
  // for the effect, so hydration sees the tree the server sent.
  const hydrated = useHydrated();
  const [collapsedIds, setCollapsedIds] = useState<string[]>(() =>
    initialCollapsedPages(hydrated, browserStorage),
  );
  const [collapsedRestored, setCollapsedRestored] = useState(hydrated);
  useEffect(() => {
    if (collapsedRestored) return;
    setCollapsedIds(initialCollapsedPages(true, browserStorage));
    setCollapsedRestored(true);
  }, [collapsedRestored]);
  useEffect(() => {
    if (!collapsedRestored) return;
    try {
      writeCollapsedPages(collapsedIds, localStorage);
    } catch {
      /* nothing to remember it with */
    }
  }, [collapsedIds, collapsedRestored]);
  const collapsed = useMemo(() => new Set(collapsedIds), [collapsedIds]);
  const toggleCollapsed = useCallback((id: string) => {
    setCollapsedIds((current) => toggleCollapsedPage(current, id));
  }, []);
  const indexPages = useMemo(() => {
    const source = localPages ?? list.data ?? [];
    if (!draft || draft.id !== selectedId) return source;
    return source.map((page) =>
      page.id === draft.id
        ? { ...page, typeIds: draft.typeIds, subpageTypeIds: draft.subpageTypeIds }
        : page,
    );
  }, [localPages, list.data, draft, selectedId]);
  // Opening a page unfolds the chain above it so the selection stays visible.
  useEffect(() => {
    if (!selectedId || !collapsedRestored) return;
    setCollapsedIds((current) => {
      const next = expandAncestors(current, indexPages, selectedId);
      return next.length === current.length ? current : next;
    });
  }, [selectedId, indexPages, collapsedRestored]);
  // Reorder commits run one at a time, in drag order: two quick drags would
  // otherwise race and the earlier drag's order could land last in SQLite.
  const orderChain = useRef<Promise<void>>(Promise.resolve());
  const visiblePages = useMemo(
    () => filterPageSearchResults(indexPages, hierarchy.data ?? [], search, properties),
    [hierarchy.data, indexPages, search, properties],
  );
  const treeRootId = search.tree ?? null;
  const sort = search.sort ?? "manual";
  const rows = useMemo(
    () => pageRows(visiblePages, searching, treeRootId, collapsed, sort),
    [visiblePages, searching, treeRootId, collapsed, sort],
  );
  // Dragging a searched or property-filtered list would persist an order the
  // user never saw whole, so those stay read-only. Filtering to one page's
  // tree keeps every sibling group below it complete, so that view sorts like
  // the full index; the index is sortable once some group on screen actually
  // has more than one page.
  const tree = useMemo(
    () => pageTree(visiblePages, treeRootId),
    [visiblePages, treeRootId],
  );
  const canReorder = sort === "manual" && !list.isPending && canSortIndex(tree, searching);
  const draggedPage = draggedId
    ? indexPages.find((page) => page.id === draggedId)
    : undefined;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const commitOrder = async (id: string, orderedIds: string[]) => {
    // Total: never rejects, so the serialized chain behind it cannot stall.
    // Each banner says exactly what happened, so a failed refresh never hides
    // behind a claimed one.
    let saved = false;
    let fresh = false;
    try {
      saved = (await movePage({ data: { id, orderedIds } })).ok;
    } catch {
      saved = false;
    }
    try {
      await invalidateContent(queryClient);
      fresh = true;
    } catch {
      fresh = false;
    }
    if (saved && fresh) setActionError("");
    else if (!saved && fresh)
      setActionError("That page could not be moved. The list has been refreshed.");
    else if (saved && !fresh)
      setActionError(
        "The new order was saved, but the list could not be refreshed. Reload the page if it looks stale.",
      );
    else
      setActionError(
        "That page could not be moved, and the list could not be refreshed. Reload the page.",
      );
    setLocalPages(null);
  };

  const onIndexDragStart = (event: DragStartEvent) => {
    setDraggedId(String(event.active.id));
  };

  const onIndexDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = String(active.id);
    setDraggedId(null);
    if (!over || activeId === String(over.id)) return;
    const overId = String(over.id);
    const source = localPages ?? list.data ?? [];
    const activePage = source.find((page) => page.id === activeId);
    if (!activePage) return;
    // `over` is always a sibling with the same pin state (see
    // sameLevelCollision), and a drop cannot cross the pin line. Under a tree
    // filter the group comes from the filtered tree, which still holds every
    // sibling below the filtered page, so the saved order is complete.
    const move = reorderedSiblings(tree, activePage, overId);
    if (!move) return;
    const { orderedIds, orderOf } = move;
    setLocalPages(source.map((page) => (orderOf.has(page.id) ? { ...page, order: orderOf.get(page.id)! } : page)));
    setActionError("");
    orderChain.current = orderChain.current.then(() => commitOrder(activeId, orderedIds));
  };

  const updateSearch = (patch: ToolbarPatch) =>
    void navigate({
      to: "/content",
      search: { ...search, ...patch },
      replace: true,
    });

  const filterToTree = (tree: string) =>
    void navigate({
      to: "/content",
      search: { ...search, tree },
      replace: true,
    });

  const setPinned = async (id: string, pinned: boolean) => {
    const failed = pinned
      ? "The page could not be pinned."
      : "The page could not be unpinned.";
    try {
      const result = await setPagePinned({ data: { id, pinned } });
      if (!result.ok) {
        setActionError(failed);
        return;
      }
      setActionError("");
      setLocalPages(null);
      if (draftRef.current?.id === id) {
        const next = { ...draftRef.current, pinned };
        draftRef.current = next;
        setDraft(next);
      }
      // A pin leaves the revision alone, so a page reopened from a stale
      // detail would keep showing the old one.
      queryClient.setQueryData<PageDetail | null>(contentKeys.detail(id), (page) =>
        page ? { ...page, pinned } : page,
      );
      await invalidateContent(queryClient);
    } catch {
      setActionError(failed);
    }
  };

  // Deleting from the index moves the page to trash, where it can be
  // restored. The server moves the whole subtree, so the confirmation names
  // the subpages going with it and the open editor returns to the list when
  // it was inside that subtree.
  // The rows on screen can be filtered by search or tree, hiding the very
  // subpages a delete would take with it. The unfiltered list loads while
  // the confirmation is open so the count and the editor redirect see the
  // whole subtree; until it lands the dialog uses copy that never undercounts.
  useEffect(() => {
    if (!deletingPage) {
      setDeleteScope(null);
      return;
    }
    let cancelled = false;
    void queryClient
      .fetchQuery(pagesQuery())
      .then((pages) => {
        if (!cancelled) setDeleteScope(pages);
      })
      .catch(() => {
        if (!cancelled) setDeleteScope(null);
      });
    return () => {
      cancelled = true;
    };
  }, [deletingPage, queryClient]);

  const confirmIndexDelete = async () => {
    const target = deletingPage;
    if (!target || recoveringRef.current || deleteBusyRef.current) return;
    // Arm synchronously, before any await: Cancel and dismiss stay enabled
    // until busy lands, and a confirm that already passed this point must not
    // be stoppable by clearing the pending page.
    deleteBusyRef.current = true;
    setDeleteBusy(true);
    if (!(await drain())) {
      deleteBusyRef.current = false;
      setDeleteBusy(false);
      return;
    }
    // Snapshot the unfiltered tree before trashing: afterwards the trashed
    // rows are excluded from list results, so the redirect check could no
    // longer walk from an open descendant up to the removed page.
    let scope = deleteScope;
    if (!scope) {
      try {
        scope = await queryClient.fetchQuery(pagesQuery());
      } catch {
        scope = null;
      }
    }
    try {
      const freshRevision =
        draftRef.current?.id === target.id ? draftRef.current.revision : target.revision;
      const result = await trashPage({ data: { id: target.id, revision: freshRevision } });
      if (!result.ok) {
        setActionError(
          "This page changed before it could be deleted. The list has been refreshed.",
        );
        setDeletingPage(null);
        await invalidateContent(queryClient);
        return;
      }
      setActionError("");
      setLocalPages(null);
      setDeletingPage(null);
      await invalidateContent(queryClient, contentKeys.all);
      if (selectedId) {
        const known = new Map(
          (scope ?? [...indexPages, ...(hierarchy.data ?? [])]).map((page) => [
            page.id,
            page,
          ]),
        );
        if (draftRef.current && !known.has(draftRef.current.id))
          known.set(draftRef.current.id, draftRef.current);
        if (isInSubtree([...known.values()], selectedId, target.id)) {
          loadedId.current = null;
          await navigate({
            to: "/content",
            search: { ...search, page: undefined },
          });
        }
      }
    } catch (error) {
      setActionError(readableError(error, "The page could not be deleted."));
    } finally {
      deleteBusyRef.current = false;
      setDeleteBusy(false);
    }
  };

  const deleteChildCount =
    deletingPage && deleteScope ? countDescendants(deleteScope, deletingPage.id) : null;

  const applyProperties = async (patch: PropertyPatch) => {
    const current = draftRef.current;
    if (!current) return;
    const next = {
      ...current,
      ...patch,
      typeIds: patch.typeIds ?? current.typeIds,
      tagIds: patch.tagIds ?? current.tagIds,
      subpageTypeIds: patch.subpageTypeIds ?? current.subpageTypeIds,
    };
    draftRef.current = next;
    setDraft(next);
    // Only the properties this request set, and only while they are still the
    // ones on screen. The whole draft cannot be restored: the editor may have
    // typed since, and putting that text back would hand the pending autosave
    // an older document to persist.
    const rollback = () => {
      const latest = draftRef.current;
      if (!latest || latest.id !== current.id) return;
      const restored = { ...latest };
      if (patch.statusId !== undefined && latest.statusId === next.statusId)
        restored.statusId = current.statusId;
      if (patch.typeIds !== undefined && latest.typeIds.join() === next.typeIds.join())
        restored.typeIds = current.typeIds;
      if (patch.tagIds !== undefined && latest.tagIds.join() === next.tagIds.join())
        restored.tagIds = current.tagIds;
      if (
        patch.subpageTypeIds !== undefined &&
        latest.subpageTypeIds.join() === next.subpageTypeIds.join()
      )
        restored.subpageTypeIds = current.subpageTypeIds;
      draftRef.current = restored;
      setDraft(restored);
      setActionError("The page properties could not be saved.");
    };
    const save = async () => {
      try {
        const result = await setPageProperties({ data: { id: current.id, ...patch } });
        if (!result.ok) {
          rollback();
          return;
        }
        setActionError("");
        const editing = draftRef.current?.id === current.id ? draftRef.current : null;
        queryClient.setQueryData(contentKeys.detail(current.id), {
          ...result.page,
          document: editing?.document ?? current.document,
        });
        // A body-search result may omit this parent. Publish its confirmed
        // status to the hierarchy before the two list queries refresh.
        queryClient.setQueryData<ContentPage[]>(contentKeys.list(), (pages) =>
          pages?.map((page) => page.id === current.id
            ? { ...page, statusId: result.page.statusId, updatedAt: result.page.updatedAt }
            : page),
        );
        await invalidateContent(queryClient);
      } catch {
        rollback();
      }
    };
    const queued = propertySaves.current.then(save);
    propertySaves.current = queued;
    await queued;
  };

  const addTag = async (name: string): Promise<string[] | null> => {
    const names = splitTagNames(name);
    if (!names.length) return null;
    try {
      const ids: string[] = [];
      for (const entry of names) {
        const created = (await createContentProperty({
          data: { kind: "tag", name: entry },
        })) as { ok?: boolean; id?: string; ids?: string[] };
        if (created.ok === false) {
          setActionError("The tag could not be created.");
          return null;
        }
        const all = created.ids ?? (created.id ? [created.id] : []);
        for (const id of all) if (!ids.includes(id)) ids.push(id);
      }
      await invalidateContent(queryClient, contentKeys.properties);
      return ids.length ? ids : null;
    } catch {
      setActionError("The tag could not be created.");
      return null;
    }
  };
  // Navigation only. Pending edits are the blocker's business, so this and
  // the page rows leave a page the same way: the blocker holds the
  // navigation, drains, and resumes it.
  const selectPage = async (page: string | undefined) => {
    if (recoveringRef.current || page === selectedId) return;
    await navigate({ to: "/content", search: { ...search, page } });
  };

  const addPage = async (parentId: string | null) => {
    if (recoveringRef.current) return;
    // This drain guards the creation, not the navigation that follows it: a
    // page created here and then never reached, because the user chose to
    // stay with a save that failed, would be an orphan in the index.
    if (!(await drain())) return;
    try {
      const created = await createPage({ data: { title: "", parentId } });
      queryClient.setQueryData(contentKeys.detail(created.id), created);
      await invalidateContent(queryClient);
      // A move in flight shadows the list with its optimistic order; drop the
      // overlay so the created page is not hidden until that move lands.
      setLocalPages(null);
      setActionError("");
      await navigate({
        to: "/content",
        search: { ...search, q: undefined, page: created.id },
      });
    } catch (error) {
      setActionError(readableError(error, "The page could not be created."));
    }
  };

  // The top bar's New page runs this flow so pending edits are saved before
  // the page is created and the list overlay is cleared before it opens.
  const addPageRef = useRef(addPage);
  addPageRef.current = addPage;
  const setPageCreator = useUI((state) => state.setPageCreator);
  const theme = useUI((state) => state.theme);
  useEffect(() => {
    setPageCreator(() => addPageRef.current(null));
    return () => setPageCreator(null);
  }, [setPageCreator]);

  // The editor is lazy and client-only. Start the embed fetches while that
  // chunk loads so a first visit can paint the cards instead of skeletons.
  useEffect(() => {
    if (!draft) return;
    for (const id of tweetIdsFromDocument(draft.document)) {
      void queryClient.prefetchQuery(tweetEmbedQuery(id, theme));
    }
    for (const url of bookmarkUrlsFromDocument(draft.document)) {
      void queryClient.prefetchQuery(linkPreviewQuery(url));
    }
  }, [draft, queryClient, theme]);

  const saveAsNewPage = async (openCopy = true) => {
    if (recoveringRef.current) return false;
    await uploads.idle();
    const snapshot = draftRef.current;
    if (!snapshot) return false;
    recoveringRef.current = true;
    setRecovering(true);
    setSaveState("saving");
    try {
      const recovered = await createPage({
        data: {
          title: persistedPageTitle(snapshot.title),
          parentId: null,
          document: snapshot.document,
        },
      });
      loadedId.current = recovered.id;
      draftRef.current = recovered;
      setDraft(recovered);
      saved.current = changed.current;
      staleRevision.current = null;
      setSaveConflict(false);
      setSaveUnavailable(false);
      setSaveError("");
      setSaveState("saved");
      queryClient.setQueryData(contentKeys.detail(recovered.id), recovered);
      await invalidateContent(queryClient);
      setLocalPages(null);
      if (openCopy)
        await navigate({
          to: "/content",
          search: { ...search, page: recovered.id },
        });
      return true;
    } catch (error) {
      setSaveState("error");
      setSaveError(
        readableError(
          error,
          "The replacement page could not be saved. Your text is still here.",
        ),
      );
      return false;
    } finally {
      recoveringRef.current = false;
      setRecovering(false);
    }
  };

  return (
    <section aria-label="Pages">
      {actionError && (
        <p
          className="mb-5 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive"
          role="alert"
        >
          {actionError}
        </p>
      )}
      <div className="content-workspace">
        <aside className={`${selectedId ? "hidden lg:flex" : "flex"} min-w-0 flex-col lg:sticky lg:top-12 lg:max-h-[calc(100dvh-3rem)] lg:self-start`} aria-label="Content pages">
          {/* Outside the loading branch below: every keystroke starts a new
              query, and the field has to survive it to keep its focus. */}
          <div className="shrink-0 border-b p-2">
            <ContentToolbar
              properties={properties}
              search={search}
              onChange={updateSearch}
            />
          </div>
          <div className="min-h-0 flex-auto overflow-y-auto p-2">
            {list.isPending || hierarchy.isPending || propertyQuery.isPending ? (
              <p className="p-3 text-muted-foreground">Loading pages…</p>
            ) : hierarchy.isError || propertyQuery.isError ? (
              <div className="p-4 text-center">
                <p className="text-sm text-destructive" role="alert">
                  The page tree or statuses could not load.
                </p>
                <Button
                  className="mt-3"
                  variant="outline"
                  size="sm"
                  onClick={() => void Promise.all([hierarchy.refetch(), propertyQuery.refetch()])}
                >
                  Reload pages
                </Button>
              </div>
            ) : rows.length ? (
              <PageListContextMenu
                pages={visiblePages}
                disabled={recovering}
                onCreateSubpage={(id) => void addPage(id)}
                onFilterTree={filterToTree}
                onSetPinned={setPinned}
                onDelete={(page) => setDeletingPage(page)}
              >
                {canReorder ? (
                  <ClientOnly
                    fallback={
                      <PageIndexList
                        rows={rows}
                        tree={tree}
                        properties={properties}
                        selectedId={selectedId}
                        disabled={recovering}
                        showCollapse={!searching}
                        collapsed={collapsed}
                        onToggleCollapsed={toggleCollapsed}
                      />
                    }
                  >
                    <DndContext
                      sensors={sensors}
                      collisionDetection={sameLevelCollision}
                      onDragStart={onIndexDragStart}
                      onDragEnd={onIndexDragEnd}
                      onDragCancel={() => setDraggedId(null)}
                    >
                      <SortableGroup
                        parentId={null}
                        depth={0}
                        tree={tree}
                        properties={properties}
                        selectedId={selectedId}
                        disabled={recovering}
                        collapsed={collapsed}
                        onToggleCollapsed={toggleCollapsed}
                      />
                      {tree.orphans.map((page) => (
                        <PageIndexRow
                          key={page.id}
                          page={page}
                          properties={properties}
                          depth={0}
                          selected={selectedId === page.id}
                          disabled={recovering}
                          hasChildren={false}
                          collapsed={false}
                          onToggleCollapsed={toggleCollapsed}
                        />
                      ))}
                      <DragOverlay>
                        {draggedPage ? (
                          <div className="flex min-h-10 w-full items-start gap-2 rounded-lg bg-accent px-2 py-2.5 text-sm font-medium shadow-lg">
                            <PageIcon page={draggedPage} properties={properties} />
                            <span className="min-w-0 wrap-anywhere">
                              {displayPageTitle(draggedPage.title)}
                            </span>
                            {draggedPage.pinned ? (
                              <Pin className="mt-0.75 ml-auto size-3.5 shrink-0" aria-hidden />
                            ) : null}
                          </div>
                        ) : null}
                      </DragOverlay>
                    </DndContext>
                  </ClientOnly>
                ) : (
                  <PageIndexList
                    rows={rows}
                    tree={tree}
                    properties={properties}
                    selectedId={selectedId}
                    disabled={recovering}
                    showCollapse={!searching}
                    collapsed={collapsed}
                    onToggleCollapsed={toggleCollapsed}
                  />
                )}
              </PageListContextMenu>
            ) : (
              <p className="p-4 text-center text-muted-foreground">{search.q ? "No pages match your search." : "No pages yet."}</p>
            )}
          </div>
        </aside>
        <div className={`${selectedId ? "block" : "hidden lg:block"} min-w-0 bg-card lg:border-l`}>
          {!selectedId ? (
            <PagesLanding
              pages={list.data && hierarchy.data && propertyQuery.data ? visiblePages : null}
              properties={properties}
              disabled={recovering}
              onNewPage={() => void addPage(null)}
            />
          ) : detail.isError ? (
            <div className="flex min-h-136 items-center justify-center p-6 text-center"><div><p role="alert">The page could not load.</p><Button className="mt-3" variant="outline" onClick={() => void detail.refetch()}>Reload page</Button></div></div>
          ) : !detail.isPending &&
            detail.data === null &&
            (draft?.id !== selectedId || !hasUnsaved) ? (
            <div className="flex min-h-136 items-center justify-center p-6 text-center">
              <div><p>This page is no longer available.</p><Button className="mt-3" variant="outline" onClick={() => void selectPage(undefined)}>Back to page list</Button></div>
            </div>
          ) : detail.isPending || !draft ? (
            <div className="min-h-136 animate-pulse bg-muted" aria-label="Loading page" />
          ) : (
            <div>
              <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 sm:px-4">
                <Button variant="ghost" size="icon" className="lg:hidden" disabled={recovering} aria-label="Back to page list" onClick={() => void selectPage(undefined)}><ArrowLeft /></Button>
                <span className="flex-1" />
                <span className={`text-xs ${saveState === "error" ? "text-destructive" : "text-muted-foreground"}`} role="status" aria-live="polite">
                  {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? "Save failed" : "Unsaved"}
                </span>
                {saveState === "error" && (
                  <Button variant="outline" size="sm" disabled={recovering} onClick={() => {
                    if (saveUnavailable) {
                      void saveAsNewPage();
                      return;
                    }
                    if (saveConflict && staleRevision.current !== null && draftRef.current) {
                      draftRef.current = { ...draftRef.current, revision: staleRevision.current };
                      setDraft(draftRef.current);
                      staleRevision.current = null;
                    }
                    void drain();
                  }}>{recovering ? "Saving copy…" : saveUnavailable ? "Save as new page" : saveConflict ? "Overwrite saved version" : "Try saving again"}</Button>
                )}
                <Button variant="ghost" size="icon-sm" disabled={recovering} aria-label={`${draft.pinned ? "Unpin" : "Pin"} ${displayPageTitle(draft.title)}`} title={draft.pinned ? "Unpin" : "Pin"} onClick={() => void setPinned(draft.id, !draft.pinned)}>
                  <Pin className={draft.pinned ? "fill-current text-primary" : undefined} />
                </Button>
                <Button variant="outline" size="sm" disabled={recovering} onClick={() => void addPage(draft.id)} aria-label={`New subpage under ${displayPageTitle(draft.title)}`}><FilePlus2 /> Subpage</Button>
                <Button variant="destructive" size="icon-sm" disabled={recovering} aria-label={`Move ${displayPageTitle(draft.title)} to trash`} onClick={async () => {
                  if (!(await drain())) return;
                  const current = draftRef.current!;
                  const sourceId = current.id;
                  const sourceSequence = changed.current;
                  try {
                    const result = await trashPage({ data: { id: current.id, revision: current.revision } });
                    const sameSource =
                      selectedId === sourceId && draftRef.current?.id === sourceId;
                    const sourceChanged = changed.current !== sourceSequence;
                    if (!result.ok) {
                      if (result.current) {
                        queryClient.setQueryData(
                          contentKeys.detail(sourceId),
                          result.current,
                        );
                        if (
                          sameSource &&
                          !sourceChanged &&
                          applyFreshDetail(result.current)
                        ) {
                          setActionError(
                            "This page changed in another tab. Review it, then try moving it to trash again.",
                          );
                        } else if (sameSource && sourceChanged) {
                          staleRevision.current = result.current.revision;
                          setSaveConflict(true);
                          setSaveUnavailable(false);
                          setSaveState("error");
                          setSaveError(
                            "This page changed in another tab. Your unsaved text is still here.",
                          );
                        }
                      } else {
                        queryClient.setQueryData(contentKeys.detail(sourceId), null);
                        if (sameSource && sourceChanged) {
                          staleRevision.current = null;
                          setSaveConflict(false);
                          setSaveUnavailable(true);
                          setSaveState("error");
                          setSaveError(
                            "This page is no longer available. Your unsaved text is still here.",
                          );
                        } else if (sameSource) {
                          setActionError("This page is no longer available.");
                        }
                      }
                      await invalidateContent(queryClient);
                      return;
                    }
                    await invalidateContent(queryClient, contentKeys.all);
                    // A move in flight shadows the list with its optimistic order;
                    // drop the overlay so the trashed page leaves the index now.
                    setLocalPages(null);
                    if (sameSource && sourceChanged) {
                      staleRevision.current = null;
                      setSaveConflict(false);
                      setSaveUnavailable(true);
                      setSaveState("error");
                      setSaveError(
                        "This page is in the trash. Your unsaved text is still here.",
                      );
                      return;
                    }
                    if (!sameSource) return;
                    loadedId.current = null;
                    setActionError("");
                    await navigate({
                      to: "/content",
                      search: { ...search, page: undefined },
                    });
                  } catch (error) {
                    setActionError(readableError(error, "The page could not be moved to trash."));
                  }
                }}><Trash2 /></Button>
              </div>
              <div className="content-page-body">
                <div className="flex items-start gap-3">
                  <PageIcon
                    page={draft}
                    properties={properties}
                    size="title"
                    className="mt-0.5 max-w-[40%] flex-wrap"
                  />
                  <PageTitleField
                    value={draft.title}
                    disabled={recovering}
                    onChange={(title) => scheduleSave({ ...draftRef.current!, title })}
                    onBlur={commitPageTitle}
                  />
                </div>
                <PropertyPanel
                  page={draft}
                  properties={properties}
                  disabled={recovering || propertyQuery.isPending}
                  onChange={(patch) => void applyProperties(patch)}
                  onCreateTag={addTag}
                />
              </div>
              {saveError && <div className="border-b bg-destructive/10 px-4 py-2 text-xs text-destructive" role="alert">{saveError}</div>}
              <ClientOnly fallback={<div className="min-h-120 animate-pulse bg-muted" aria-label="Loading editor" />}>
                <Suspense fallback={<div className="min-h-120 animate-pulse bg-muted" aria-label="Loading editor" />}>
                  <ContentEditor
                    key={`${draft.id}:${editorGeneration}`}
                    page={draft}
                    editable={!recovering}
                    onUploadStart={onUploadStart}
                    onUploadEnd={onUploadEnd}
                    onDocumentChange={(document: ContentBlock[]) => {
                      const current = draftRef.current;
                      if (
                        recoveringRef.current ||
                        !current ||
                        current.id !== draft.id
                      )
                        return;
                      scheduleSave({ ...current, document });
                    }}
                  />
                </Suspense>
              </ClientOnly>
            </div>
          )}
        </div>
      </div>
      <Dialog
        open={deletingPage !== null}
        onOpenChange={(open) => {
          if (!open && !deleteBusy) setDeletingPage(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {deletingPage
                ? `Move "${displayPageTitle(deletingPage.title)}" to trash?`
                : "Move this page to trash?"}
            </DialogTitle>
            <DialogDescription>
              {deleteChildCount === null
                ? "This page and its subpages will be moved to trash. You can restore them from Trash."
                : deleteChildCount > 0
                  ? `This page and its ${deleteChildCount} subpage${deleteChildCount === 1 ? "" : "s"} will be moved to trash. You can restore them from Trash.`
                  : "This page will be moved to trash. You can restore it from Trash."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={deleteBusy}
              onClick={() => setDeletingPage(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteBusy}
              onClick={() => void confirmIndexDelete()}
            >
              {deleteBusy ? "Moving…" : "Move to trash"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={blocker.status === "blocked" && drainFailed} onOpenChange={(open) => { if (!open && blocker.status === "blocked") blocker.reset(); }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Save this page before leaving?</DialogTitle>
            <DialogDescription>Your latest changes are still in this editor.</DialogDescription>
          </DialogHeader>
            {saveError && <p className="mt-2 text-sm text-destructive" role="alert">{saveError}</p>}
          <DialogFooter>
              <Button variant="outline" onClick={() => { if (blocker.status === "blocked") blocker.reset(); }}>Stay here</Button>
              <Button disabled={recovering} onClick={async () => {
                if (saveUnavailable) {
                  if ((await saveAsNewPage(false)) && blocker.status === "blocked") blocker.proceed();
                  return;
                }
                if (saveConflict && staleRevision.current !== null && draftRef.current) {
                  draftRef.current = { ...draftRef.current, revision: staleRevision.current };
                  setDraft(draftRef.current);
                  staleRevision.current = null;
                }
                if ((await drain()) && blocker.status === "blocked") blocker.proceed();
              }}>{recovering ? "Saving copy…" : saveUnavailable ? "Save copy and continue" : saveConflict ? "Overwrite and continue" : "Save and continue"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/**
 * A one-line value that wraps: a text input cannot, so this is a textarea that
 * takes no line breaks. The hidden copy of the text shares its grid cell and
 * gives it its height, which needs no measuring and is right in the server's
 * render too.
 */
function PageTitleField({
  value,
  disabled,
  onChange,
  onBlur,
}: {
  value: string;
  disabled: boolean;
  onChange: (title: string) => void;
  onBlur: () => void;
}) {
  return (
    <div className="grid min-w-0 flex-1 text-3xl leading-tight font-semibold tracking-tight sm:text-[2rem]">
      <span
        aria-hidden
        className="invisible col-start-1 row-start-1 min-w-0 whitespace-pre-wrap wrap-anywhere"
      >
        {value || DEFAULT_PAGE_TITLE}{" "}
      </span>
      <textarea
        aria-label="Page title"
        rows={1}
        value={value}
        disabled={disabled}
        placeholder={DEFAULT_PAGE_TITLE}
        className="col-start-1 row-start-1 h-full w-full min-w-0 resize-none overflow-hidden border-none bg-transparent p-0 wrap-anywhere outline-none placeholder:text-muted-foreground/40"
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
        }}
        onChange={(event) => onChange(event.target.value.replace(/[\r\n]+/g, " "))}
        onBlur={onBlur}
      />
    </div>
  );
}

/**
 * The editor's pane while no page is open. It follows the list's filters, so
 * the two never disagree about what exists. `pages` is null until everything
 * it reads has loaded; the list beside it reports loading and failure.
 */
function PagesLanding({
  pages,
  properties,
  disabled,
  onNewPage,
}: {
  pages: ContentPage[] | null;
  properties: ContentProperties;
  disabled: boolean;
  onNewPage: () => void;
}) {
  const { pinned, recent } = landingPages(pages ?? []);
  return (
    <div className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 px-2">
        <h2 className="text-xl font-semibold tracking-tight">Pages</h2>
        <div className="flex items-center gap-2">
          <Link
            to="/content/board"
            search={(prev) => ({ ...prev, page: undefined })}
            className="rounded-md px-2 py-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Open board
          </Link>
          <Button disabled={disabled} onClick={onNewPage}>
            <Plus /> New page
          </Button>
        </div>
      </div>
      <LandingList title="Pinned" icon={<Pin />} pages={pinned} properties={properties} />
      <LandingList
        title="Recently updated"
        icon={<FileText />}
        pages={recent}
        properties={properties}
      />
      {pages && !pinned.length && !recent.length ? (
        <p className="mt-6 px-2 text-sm text-muted-foreground">
          {pages.length
            ? "Choose a page in the list or create a new one."
            : "No pages to show here."}
        </p>
      ) : null}
    </div>
  );
}

function LandingList({
  title,
  icon,
  pages,
  properties,
}: {
  title: string;
  icon: ReactNode;
  pages: ContentPage[];
  properties: ContentProperties;
}) {
  if (!pages.length) return null;
  return (
    <section aria-label={title} className="mt-6">
      <h3 className="flex items-center gap-2 border-b px-2 pb-2 text-sm font-medium text-muted-foreground [&_svg]:size-4">
        {icon}
        {title}
      </h3>
      <ul className="mt-1">
        {pages.map((page) => {
          const status = byId(properties.statuses, page.statusId);
          return (
            <li key={page.id}>
              <Link
                to="/content"
                search={(prev) => ({ ...prev, page: page.id })}
                preload="intent"
                className="flex items-start gap-2.5 rounded-lg px-2 py-2.5 text-sm hover:bg-muted"
              >
                <PageIcon page={page} properties={properties} />
                <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                  {displayPageTitle(page.title)}
                </span>
                {status ? (
                  <Chip color={status.color} className="max-w-32 shrink-0">
                    {status.name}
                  </Chip>
                ) : null}
                {/* The server's clock and the browser's can straddle a minute. */}
                <time
                  dateTime={page.updatedAt}
                  suppressHydrationWarning
                  className="min-w-18 shrink-0 text-right text-xs leading-5 text-muted-foreground tabular-nums"
                >
                  {relativeTime(page.updatedAt)}
                </time>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * The row is a plain anchor with nothing layered on top of it: a click that
 * lands before hydration is a real navigation the browser performs, and a
 * click after hydration is an ordinary router navigation. Pending editor
 * saves are not this row's problem — the blocker in ContentWorkspace holds
 * any navigation away from unsaved text and drains it first, so a modified
 * click reaches the browser untouched as well. `draggable={false}` keeps the
 * native link drag from stealing the pointer dnd-kit needs to reorder.
 */
function PageIndexLink({
  page,
  properties,
  selected,
  disabled,
}: {
  page: ContentPage;
  properties: ContentProperties;
  selected: boolean;
  disabled: boolean;
}) {
  return (
    <Link
      to="/content"
      search={(prev) => ({ ...prev, page: page.id })}
      preload="intent"
      draggable={false}
      className="flex min-h-10 min-w-0 flex-1 items-start gap-2 rounded-lg px-2 py-2.5 max-sm:min-h-11 text-left text-sm hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-medium"
      aria-current={selected ? "page" : undefined}
      disabled={disabled}
    >
      <PageIcon page={page} properties={properties} className="max-w-[40%] flex-wrap" />
      <span className="min-w-0 wrap-anywhere">{displayPageTitle(page.title)}</span>
      {page.pinned ? (
        <>
          <span className="sr-only">Pinned</span>
          <Pin className="mt-0.75 ml-auto size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </>
      ) : null}
    </Link>
  );
}

/**
 * The disclosure before a page that has subpages. It sits beside the page
 * button — never inside it — so the row stays valid HTML, and it stops the
 * pointer before dnd-kit so unfolding never starts a drag.
 */
function CollapseToggle({
  page,
  collapsed,
  disabled,
  onToggle,
}: {
  page: ContentPage;
  collapsed: boolean;
  disabled: boolean;
  onToggle: (id: string) => void;
}) {
  const expanded = !collapsed;
  const Icon = expanded ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={expanded}
      aria-label={`${expanded ? "Collapse" : "Expand"} subpages of ${displayPageTitle(page.title)}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onToggle(page.id);
      }}
      className="mt-2 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

const INDENT = 16;
/** Deeper rows stop moving right; the list is only so wide. */
const MAX_INDENT_DEPTH = 8;

function rowIndent(depth: number) {
  return { paddingLeft: `${Math.min(depth, MAX_INDENT_DEPTH) * INDENT + 2}px` };
}

/**
 * The lines tying a subpage to the pages above it: one down the middle of each
 * ancestor's disclosure, and a tick from the nearest to this row. Each row
 * draws its own, so the flat list and the sortable tree look the same and a
 * dragged subtree takes its lines along.
 */
function TreeLines({ depth }: { depth: number }) {
  const levels = Math.min(depth, MAX_INDENT_DEPTH);
  if (!levels) return null;
  const x = (level: number) => `${level * INDENT + 14}px`;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: levels }, (_, level) => (
        <span
          key={level}
          className="absolute inset-y-0 w-px bg-border"
          style={{ left: x(level) }}
        />
      ))}
      <span className="absolute top-5 h-px w-2 bg-border" style={{ left: x(levels - 1) }} />
    </span>
  );
}

/** The row attribute a right-click on the page index resolves to its page. */
const PAGE_ROW_ATTRIBUTE = "data-page-row";

/**
 * The page id of the index row an event landed in, or null outside any row.
 * The page index has one context menu for every row, so the right-click's
 * target says which page the menu is for.
 */
export function contextMenuPageId(target: EventTarget | null): string | null {
  const node = target as (Partial<Element> & { parentElement?: Element | null }) | null;
  const element =
    typeof node?.closest === "function" ? (node as Element) : (node?.parentElement ?? null);
  return element?.closest(`[${PAGE_ROW_ATTRIBUTE}]`)?.getAttribute(PAGE_ROW_ATTRIBUTE) ?? null;
}

/**
 * One context menu for the whole page index. A menu per row mounted a Base UI
 * menu root, trigger and portal for every page on screen, which made opening
 * Content a long main-thread task; the row under the pointer now decides which
 * page this one menu acts on. The trigger sits outside every drag handle so a
 * touchstart `stopPropagation` on the menu cannot swallow the pointer events
 * dnd-kit needs to reorder.
 */
function PageListContextMenu({
  pages,
  disabled,
  onCreateSubpage,
  onFilterTree,
  onSetPinned,
  onDelete,
  children,
}: {
  pages: ContentPage[];
  disabled: boolean;
  onCreateSubpage: (id: string) => void;
  onFilterTree: (id: string) => void;
  onSetPinned: (id: string, pinned: boolean) => void;
  onDelete: (page: ContentPage) => void;
  children: ReactNode;
}) {
  const [pageId, setPageId] = useState<string | null>(null);
  // Looked up on every render, so a refresh while the menu is open shows the
  // page as it is now, the way the per-row menu did.
  const page = pageId ? pages.find((entry) => entry.id === pageId) : undefined;
  const pick = (event: { target: EventTarget | null; preventBaseUIHandler: () => void }) => {
    const id = contextMenuPageId(event.target);
    if (id) setPageId(id);
    else event.preventBaseUIHandler();
  };
  return (
    <ContextMenu disabled={disabled}>
      <ContextMenuTrigger className="block w-full" onContextMenu={pick} onTouchStart={pick}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent>
        {page ? (
          <PageMenuItems
            page={page}
            disabled={disabled}
            onCreateSubpage={onCreateSubpage}
            onFilterTree={onFilterTree}
            onSetPinned={onSetPinned}
            onDelete={onDelete}
          />
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}

function PageMenuItems({
  page,
  disabled,
  onCreateSubpage,
  onFilterTree,
  onSetPinned,
  onDelete,
}: {
  page: ContentPage;
  disabled: boolean;
  onCreateSubpage: (id: string) => void;
  onFilterTree: (id: string) => void;
  onSetPinned: (id: string, pinned: boolean) => void;
  onDelete: (page: ContentPage) => void;
}) {
  return (
    <>
      <ContextMenuItem
        disabled={disabled}
        onClick={() => onSetPinned(page.id, !page.pinned)}
      >
        {page.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
        {page.pinned ? "Unpin" : "Pin"}
      </ContextMenuItem>
      {page.parentId === null && (
        <ContextMenuItem disabled={disabled} onClick={() => onFilterTree(page.id)}>
          <ListFilter className="size-4" /> Filter to this page
        </ContextMenuItem>
      )}
      <ContextMenuItem
        disabled={disabled}
        onClick={() => onCreateSubpage(page.id)}
      >
        <FilePlus2 className="size-4" /> New subpage
      </ContextMenuItem>
      <ContextMenuItem disabled={disabled} onClick={() => onDelete(page)}>
        <Trash2 className="size-4" /> Delete
      </ContextMenuItem>
    </>
  );
}

function PageIndexRow({
  page,
  properties,
  depth,
  selected,
  disabled,
  hasChildren,
  collapsed,
  onToggleCollapsed,
}: {
  page: ContentPage;
  properties: ContentProperties;
  depth: number;
  selected: boolean;
  disabled: boolean;
  hasChildren: boolean;
  collapsed: boolean;
  onToggleCollapsed: (id: string) => void;
}) {
  return (
    <div
      className="relative flex items-start gap-0.5"
      style={rowIndent(depth)}
      {...{ [PAGE_ROW_ATTRIBUTE]: page.id }}
    >
      <TreeLines depth={depth} />
      {hasChildren ? (
        <CollapseToggle
          page={page}
          collapsed={collapsed}
          disabled={disabled}
          onToggle={onToggleCollapsed}
        />
      ) : (
        <span aria-hidden className="size-6 shrink-0" />
      )}
      <PageIndexLink
        page={page}
        properties={properties}
        selected={selected}
        disabled={disabled}
      />
    </div>
  );
}

function PageIndexList({
  rows,
  tree,
  properties,
  selectedId,
  disabled,
  showCollapse,
  collapsed,
  onToggleCollapsed,
}: {
  rows: { page: ContentPage; depth: number }[];
  tree: PageTree;
  properties: ContentProperties;
  selectedId: string | undefined;
  disabled: boolean;
  showCollapse: boolean;
  collapsed: ReadonlySet<string>;
  onToggleCollapsed: (id: string) => void;
}) {
  return (
    <>
      {rows.map(({ page, depth }) => {
        const hasChildren =
          showCollapse && (tree.children.get(page.id)?.length ?? 0) > 0;
        return (
          <PageIndexRow
            key={page.id}
            page={page}
            properties={properties}
            depth={depth}
            selected={selectedId === page.id}
            disabled={disabled}
            hasChildren={hasChildren}
            collapsed={collapsed.has(page.id)}
            onToggleCollapsed={onToggleCollapsed}
          />
        );
      })}
    </>
  );
}

/**
 * One sibling group as its own sortable list. Pinned and unpinned pages are
 * separate lists so a drag cannot cross the pin line. Each row's sortable
 * node wraps its subtree, so the group's items are contiguous, a subtree
 * moves as one piece, and the preview shows exactly the sibling order that
 * gets saved.
 */
function SortableGroup({
  parentId,
  depth,
  tree,
  properties,
  selectedId,
  disabled,
  collapsed,
  onToggleCollapsed,
}: {
  parentId: string | null;
  depth: number;
  tree: PageTree;
  properties: ContentProperties;
  selectedId: string | undefined;
  disabled: boolean;
  collapsed: ReadonlySet<string>;
  onToggleCollapsed: (id: string) => void;
}) {
  const pages = tree.children.get(parentId) ?? [];
  if (!pages.length) return null;
  const pinned = pages.filter((page) => page.pinned);
  const unpinned = pages.filter((page) => !page.pinned);
  return (
    <>
      <SortableSiblingList
        pages={pinned}
        depth={depth}
        tree={tree}
        properties={properties}
        selectedId={selectedId}
        disabled={disabled}
        collapsed={collapsed}
        onToggleCollapsed={onToggleCollapsed}
      />
      <SortableSiblingList
        pages={unpinned}
        depth={depth}
        tree={tree}
        properties={properties}
        selectedId={selectedId}
        disabled={disabled}
        collapsed={collapsed}
        onToggleCollapsed={onToggleCollapsed}
      />
    </>
  );
}

function SortableSiblingList({
  pages,
  depth,
  tree,
  properties,
  selectedId,
  disabled,
  collapsed,
  onToggleCollapsed,
}: {
  pages: ContentPage[];
  depth: number;
  tree: PageTree;
  properties: ContentProperties;
  selectedId: string | undefined;
  disabled: boolean;
  collapsed: ReadonlySet<string>;
  onToggleCollapsed: (id: string) => void;
}) {
  if (!pages.length) return null;
  return (
    <SortableContext items={pages.map((page) => page.id)} strategy={verticalListSortingStrategy}>
      {pages.map((page) => (
        <SortablePageRow
          key={page.id}
          page={page}
          properties={properties}
          depth={depth}
          selected={selectedId === page.id}
          disabled={disabled}
          sortable={pages.length > 1}
          hasChildren={(tree.children.get(page.id)?.length ?? 0) > 0}
          collapsed={collapsed.has(page.id)}
          onToggleCollapsed={onToggleCollapsed}
        >
          {collapsed.has(page.id) ? null : (
            <SortableGroup
              parentId={page.id}
              depth={depth + 1}
              tree={tree}
              properties={properties}
              selectedId={selectedId}
              disabled={disabled}
              collapsed={collapsed}
              onToggleCollapsed={onToggleCollapsed}
            />
          )}
        </SortablePageRow>
      ))}
    </SortableContext>
  );
}

function SortablePageRow({
  page,
  properties,
  depth,
  selected,
  disabled,
  sortable,
  hasChildren,
  collapsed,
  onToggleCollapsed,
  children,
}: {
  page: ContentPage;
  properties: ContentProperties;
  depth: number;
  selected: boolean;
  disabled: boolean;
  /** False when the page has no sibling to swap with: the row stays a button. */
  sortable: boolean;
  hasChildren: boolean;
  collapsed: boolean;
  onToggleCollapsed: (id: string) => void;
  /** The page's own subtree, carried along when the row moves. */
  children?: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: page.id,
    data: { parentId: page.parentId, pinned: page.pinned },
    disabled: disabled || !sortable,
  });
  // Only the row itself is the handle; the subtree below it is outside the
  // handle, so grabbing a child never drags the parent. The row carries its
  // page id, so a right-click on it opens the index's context menu for this
  // page. The disclosure sits beside the handle and stops the pointer, so
  // unfolding never starts a drag.
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "opacity-40" : ""}
    >
      <div
        className="relative flex items-start gap-0.5"
        style={rowIndent(depth)}
        {...{ [PAGE_ROW_ATTRIBUTE]: page.id }}
      >
        <TreeLines depth={depth} />
        {hasChildren ? (
          <CollapseToggle
            page={page}
            collapsed={collapsed}
            disabled={disabled}
            onToggle={onToggleCollapsed}
          />
        ) : (
          <span aria-hidden className="size-6 shrink-0" />
        )}
        {/* A lone sibling cannot be dragged. Its link must still be enabled. */}
        <div
          ref={setActivatorNodeRef}
          {...(sortable && !disabled ? attributes : {})}
          {...listeners}
          className="min-w-0 flex-1"
        >
          <PageIndexLink
            page={page}
            properties={properties}
            selected={selected}
            disabled={disabled}
          />
        </div>
      </div>
      {children}
    </div>
  );
}
