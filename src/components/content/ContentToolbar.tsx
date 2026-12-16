import { ArrowUpDown, Columns3, ListFilter, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  SORTS,
  hasFilters,
  type ContentProperties,
  type ContentSearch,
  type ContentSort,
  type Property,
} from "@/lib/content";
import { Dot } from "./properties";

const SORT_LABELS: Record<ContentSort, string> = {
  manual: "Manual",
  updated: "Updated",
  created: "Created",
  title: "Title",
};

export type ToolbarPatch = Partial<ContentSearch>;

/** What Clear removes. Sort, columns and archived are views, not filters. */
const CLEARED: ToolbarPatch = {
  q: undefined,
  tree: undefined,
  status: undefined,
  type: undefined,
  tag: undefined,
};

function hasArchivedStatus(properties: ContentProperties) {
  return properties.statuses.some(
    (status) => status.name.trim().toLowerCase() === "archived",
  );
}

/**
 * Filters, sort, and grouping. Everything here writes to the URL, so a board
 * someone is looking at is a link they can send or bookmark. The board gets a
 * full-width bar; Pages gets the same controls folded to fit its list head.
 */
export function ContentToolbar({
  properties,
  search,
  onChange,
  board = false,
}: {
  properties: ContentProperties;
  search: ContentSearch;
  onChange: (patch: ToolbarPatch) => void;
  board?: boolean;
}) {
  const sort = search.sort ?? "manual";
  const filtered = hasFilters(search);

  if (!board)
    return <ListToolbar properties={properties} search={search} onChange={onChange} />;

  return (
    <div className="flex flex-wrap items-center gap-1 max-[350px]:-mx-2 max-[350px]:gap-0.5 sm:gap-2">
      <label className="relative min-w-14 flex-1 sm:min-w-44 sm:max-w-72">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground max-[380px]:hidden" />
        <Input
          aria-label="Search titles"
          placeholder="Search"
          className="pl-8 max-sm:placeholder:text-xs max-[380px]:px-1.5"
          value={search.q ?? ""}
          onChange={(event) => onChange({ q: event.target.value || undefined })}
        />
      </label>
      <PropertyFilter
        label="Status"
        options={properties.statuses}
        selected={search.status ?? []}
        onChange={(status) => onChange({ status })}
      />
      <PropertyFilter
        label="Type"
        options={properties.types}
        selected={search.type ?? []}
        onChange={(type) => onChange({ type })}
      />
      <PropertyFilter
        label="Tag"
        options={properties.tags}
        selected={search.tag ?? []}
        onChange={(tag) => onChange({ tag })}
      />
      <Menu>
        <MenuTrigger
          render={
            <Button variant="outline" size="sm" className="max-sm:size-11 max-sm:p-0" title="Columns">
              <Columns3 /><span className="max-sm:sr-only">Columns</span>
            </Button>
          }
        />
        <MenuContent>
          <MenuLabel>Columns</MenuLabel>
          <MenuCheckboxItem
            checked={search.columns === "filled"}
            onCheckedChange={(checked) =>
              onChange({ columns: checked ? "filled" : undefined })
            }
          >
            Hide empty columns
          </MenuCheckboxItem>
          {hasArchivedStatus(properties) && (
            <ArchivedItem search={search} onChange={onChange} />
          )}
        </MenuContent>
      </Menu>
      <Menu>
        <MenuTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              className="max-sm:size-11 max-sm:p-0"
              title={`Sort: ${SORT_LABELS[sort]}`}
            >
              <SlidersHorizontal /><span className="max-sm:sr-only">Sort: {SORT_LABELS[sort]}</span>
            </Button>
          }
        />
        <SortOptions sort={sort} onChange={onChange} />
      </Menu>
      {filtered && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => onChange(CLEARED)}
        >
          <X /> Clear
        </Button>
      )}
    </div>
  );
}

/**
 * The same controls in one row above the page list, which is too narrow for a
 * button per property: the three property lists and the archive switch share
 * one menu. The second line only exists while something narrows the list.
 */
function ListToolbar({
  properties,
  search,
  onChange,
}: {
  properties: ContentProperties;
  search: ContentSearch;
  onChange: (patch: ToolbarPatch) => void;
}) {
  const sort = search.sort ?? "manual";
  const sections = [
    { key: "status", label: "Status", options: properties.statuses },
    { key: "type", label: "Type", options: properties.types },
    { key: "tag", label: "Tag", options: properties.tags },
  ] as const;
  const archived = search.archived === "show";
  const active =
    sections.reduce(
      (count, { key, options }) => count + chosenIds(options, search[key]).length,
      0,
    ) + (archived ? 1 : 0);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search titles"
            placeholder="Search pages"
            className="pl-8"
            value={search.q ?? ""}
            onChange={(event) => onChange({ q: event.target.value || undefined })}
          />
        </label>
        <Menu>
          <MenuTrigger
            render={
              <Button
                variant={active ? "secondary" : "outline"}
                className="min-w-8 px-2 max-sm:min-h-11 max-sm:min-w-11"
                aria-label={active ? `Filters, ${active} active` : "Filters"}
                title="Filters"
              >
                <ListFilter />
                {active > 0 && (
                  <span className="text-xs font-semibold text-primary tabular-nums">
                    {active}
                  </span>
                )}
              </Button>
            }
          />
          <MenuContent align="end">
            {hasArchivedStatus(properties) && (
              <>
                <ArchivedItem search={search} onChange={onChange} />
                <MenuSeparator />
              </>
            )}
            {sections.map(({ key, label, options }) =>
              options.length ? (
                <div key={key} role="group" aria-label={label}>
                  <PropertyOptions
                    label={label}
                    options={options}
                    selected={search[key] ?? []}
                    onChange={(value) => onChange({ [key]: value })}
                  />
                </div>
              ) : null,
            )}
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger
            render={
              <Button
                variant={sort === "manual" ? "outline" : "secondary"}
                size="icon"
                className="max-sm:size-11"
                aria-label={`Sort: ${SORT_LABELS[sort]}`}
                title={`Sort: ${SORT_LABELS[sort]}`}
              >
                <ArrowUpDown />
              </Button>
            }
          />
          <SortOptions sort={sort} onChange={onChange} align="end" />
        </Menu>
      </div>
      {hasFilters(search) && (
        <div className="flex items-center justify-between gap-2 pl-1 text-xs text-muted-foreground">
          <span>{search.tree ? "Filtered to one page" : "Filtered"}</span>
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => onChange(CLEARED)}
          >
            <X /> Clear
          </Button>
        </div>
      )}
    </div>
  );
}

function ArchivedItem({
  search,
  onChange,
}: {
  search: ContentSearch;
  onChange: (patch: ToolbarPatch) => void;
}) {
  return (
    <MenuCheckboxItem
      checked={search.archived === "show"}
      onCheckedChange={(checked) =>
        onChange({ archived: checked ? "show" : undefined })
      }
    >
      Show archived
    </MenuCheckboxItem>
  );
}

function SortOptions({
  sort,
  onChange,
  align,
}: {
  sort: ContentSort;
  onChange: (patch: ToolbarPatch) => void;
  align?: "start" | "end";
}) {
  return (
    <MenuContent align={align}>
      <MenuLabel>Sort by</MenuLabel>
      {SORTS.map((option) => (
        <MenuItem
          key={option}
          aria-current={sort === option ? "page" : undefined}
          onClick={() =>
            onChange({ sort: option === "manual" ? undefined : option })
          }
        >
          {SORT_LABELS[option]}
        </MenuItem>
      ))}
    </MenuContent>
  );
}

/** The selected ids that still exist; a deleted property filters nothing. */
function chosenIds(options: Property[], selected: string[] = []) {
  return selected.filter((id) => options.some((option) => option.id === id));
}

function PropertyFilter({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: Property[];
  selected: string[];
  onChange: (value: string[] | undefined) => void;
}) {
  const chosen = chosenIds(options, selected);
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="max-sm:h-11 max-sm:min-w-11 max-sm:px-1 max-sm:text-xs"
            disabled={options.length === 0}
          >
            <ListFilter className="max-sm:hidden" /> {label}
            {chosen.length > 0 && (
              <span className="rounded bg-primary/15 px-1 text-[0.7rem] font-semibold text-primary">
                {chosen.length}
              </span>
            )}
          </Button>
        }
      />
      <MenuContent>
        <PropertyOptions
          label={label}
          options={options}
          selected={selected}
          onChange={onChange}
        />
      </MenuContent>
    </Menu>
  );
}

/** One property list as menu items, for a menu of its own or a section of one. */
function PropertyOptions({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: Property[];
  selected: string[];
  onChange: (value: string[] | undefined) => void;
}) {
  const chosen = chosenIds(options, selected);
  return (
    <>
      <MenuLabel>{label}</MenuLabel>
      {options.map((option) => (
        <MenuCheckboxItem
          key={option.id}
          checked={chosen.includes(option.id)}
          onCheckedChange={(checked) => {
            const next = checked
              ? [...chosen, option.id]
              : chosen.filter((id) => id !== option.id);
            onChange(next.length ? next : undefined);
          }}
        >
          <Dot color={option.color} />
          <span className="truncate">{option.name}</span>
        </MenuCheckboxItem>
      ))}
      {chosen.length > 0 && (
        <>
          <MenuSeparator />
          <MenuItem onClick={() => onChange(undefined)}>Clear {label.toLowerCase()}</MenuItem>
        </>
      )}
    </>
  );
}
