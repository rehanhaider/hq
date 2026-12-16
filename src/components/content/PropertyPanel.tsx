import { useState, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { Check, CircleDashed, Plus, Shapes, Tag as TagIcon, X } from "lucide-react";
import { cn } from "cn";
import {
  isSubpage,
  splitTagNames,
  type ContentPage,
  type ContentProperties,
  type Property,
} from "@/lib/content";
import { chipClass } from "./properties";
import { SubpageTypeIcon } from "./PageTypeIcon";

const PANEL = "mt-4 flex flex-wrap items-start gap-x-4 gap-y-1 border-b pb-3";

/** A picker's accessible name: its label, then what it holds now. */
function valueLabel(label: string, chosen: Property[]) {
  return `${label}: ${chosen.map((property) => property.name).join(", ") || "none"}`;
}

export type PropertyPatch = {
  statusId?: string;
  typeIds?: string[];
  tagIds?: string[];
  subpageTypeIds?: string[];
};

/**
 * The page's properties, in one line under the title that wraps when it has to:
 * an icon for the label, a value that opens a picker in place, and nothing that
 * looks like a form. Every change is saved on its own, immediately, without
 * touching the document or its revision.
 */
export function PropertyPanel({
  page,
  properties,
  disabled = false,
  onChange,
  onCreateTag,
}: {
  page: ContentPage;
  properties: ContentProperties;
  disabled?: boolean;
  onChange: (patch: PropertyPatch) => void;
  onCreateTag: (name: string) => Promise<string[] | null>;
}) {
  const status = properties.statuses.find((entry) => entry.id === page.statusId);
  const types = page.typeIds
    .map((id) => properties.types.find((entry) => entry.id === id))
    .filter((type) => type !== undefined);
  const tags = page.tagIds
    .map((id) => properties.tags.find((entry) => entry.id === id))
    .filter((tag) => tag !== undefined);
  const subpageTypes = page.subpageTypeIds
    .map((id) => properties.subpageTypes.find((entry) => entry.id === id))
    .filter((type) => type !== undefined);

  // A subpage is media under a page, not a step in the publishing pipeline, so
  // it carries its own types and neither the status list nor the page types
  // are offered on it. It can be more than one kind at once — a GitHub repo
  // with a demo video — so the picker toggles, the way the page types do.
  if (isSubpage(page))
    return (
      <dl className={PANEL}>
        <Row icon={<Shapes />} label="Type">
          <Picker
            disabled={disabled}
            label={valueLabel("Type", subpageTypes)}
            value={
              subpageTypes.length === 0 ? (
                <Empty>Add type</Empty>
              ) : (
                <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {subpageTypes.map((type) => (
                    <span key={type.id} className="flex min-w-0 items-center gap-1.5">
                      <SubpageTypeIcon
                        subpageTypeIds={[type.id]}
                        subpageTypes={properties.subpageTypes}
                      />
                      <Pill property={type} />
                    </span>
                  ))}
                </span>
              )
            }
          >
            {(close) => (
              <>
                {properties.subpageTypes.map((option) => (
                  <Option
                    key={option.id}
                    property={option}
                    selected={page.subpageTypeIds.includes(option.id)}
                    icon={
                      <SubpageTypeIcon
                        subpageTypeIds={[option.id]}
                        subpageTypes={properties.subpageTypes}
                      />
                    }
                    onSelect={() => {
                      // Built from the types that still exist: an id deleted
                      // in Settings while this page was open would make the
                      // server refuse the whole list.
                      const chosen = subpageTypes.map((type) => type.id);
                      onChange({
                        subpageTypeIds: chosen.includes(option.id)
                          ? chosen.filter((id) => id !== option.id)
                          : [...chosen, option.id],
                      });
                    }}
                  />
                ))}
                {properties.subpageTypes.length === 0 && (
                  <p className="px-2 py-3 text-xs text-muted-foreground">
                    No subpage types yet. Add them in Content settings.
                  </p>
                )}
                {page.subpageTypeIds.length > 0 && (
                  <button
                    type="button"
                    className="flex min-h-8 max-sm:min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-muted-foreground hover:bg-muted"
                    onClick={() => {
                      onChange({ subpageTypeIds: [] });
                      close();
                    }}
                  >
                    <X className="size-3.5" /> Clear
                  </button>
                )}
              </>
            )}
          </Picker>
        </Row>
        <Row icon={<TagIcon />} label="Tags">
          <TagPicker
            page={page}
            properties={properties}
            disabled={disabled}
            tags={tags}
            onChange={onChange}
            onCreateTag={onCreateTag}
          />
        </Row>
      </dl>
    );

  return (
    <dl className={PANEL}>
      <Row icon={<CircleDashed />} label="Status">
        <Picker
          disabled={disabled}
          label={valueLabel("Status", status ? [status] : [])}
          value={status ? <Pill property={status} /> : <Empty>Set status</Empty>}
        >
          {(close) =>
            properties.statuses.map((option) => (
              <Option
                key={option.id}
                property={option}
                selected={option.id === page.statusId}
                onSelect={() => {
                  onChange({ statusId: option.id });
                  close();
                }}
              />
            ))
          }
        </Picker>
      </Row>
      <Row icon={<Shapes />} label="Type">
        <Picker
          disabled={disabled}
          label={valueLabel("Type", types)}
          value={
            types.length === 0 ? (
              <Empty>Add type</Empty>
            ) : (
              <span className="flex min-w-0 flex-wrap items-center gap-1">
                {types.map((type) => (
                  <Pill key={type.id} property={type} />
                ))}
              </span>
            )
          }
        >
          {(close) => (
            <>
              {properties.types.map((option) => (
                <Option
                  key={option.id}
                  property={option}
                  selected={page.typeIds.includes(option.id)}
                  onSelect={() => {
                    onChange({
                      typeIds: page.typeIds.includes(option.id)
                        ? page.typeIds.filter((id) => id !== option.id)
                        : [...page.typeIds, option.id],
                    });
                  }}
                />
              ))}
              {page.typeIds.length > 0 && (
                <button
                  type="button"
                  className="flex min-h-8 max-sm:min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-muted-foreground hover:bg-muted"
                  onClick={() => {
                    onChange({ typeIds: [] });
                    close();
                  }}
                >
                  <X className="size-3.5" /> Clear
                </button>
              )}
            </>
          )}
        </Picker>
      </Row>
      <Row icon={<TagIcon />} label="Tags">
        <TagPicker
          page={page}
          properties={properties}
          disabled={disabled}
          tags={tags}
          onChange={onChange}
          onCreateTag={onCreateTag}
        />
      </Row>
    </dl>
  );
}

function Row({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex max-w-full min-w-0 items-start">
      <dt
        title={label}
        className="flex min-h-8 max-sm:min-h-11 shrink-0 items-center text-muted-foreground [&_svg]:size-3.5"
      >
        {icon}
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Pill({ property }: { property: Property }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center rounded-md px-1.5 py-0.5 text-sm font-medium",
        chipClass(property.color),
      )}
    >
      <span className="truncate">{property.name}</span>
    </span>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <span className="text-sm text-muted-foreground/70">{children}</span>;
}

function Option({
  property,
  selected,
  icon,
  onSelect,
}: {
  property: Property;
  selected: boolean;
  /** Shown before the pill where the option's glyph is part of the choice. */
  icon?: ReactNode;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-8 max-sm:min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-muted"
      aria-pressed={selected}
      onClick={onSelect}
    >
      {icon}
      <Pill property={property} />
      {selected && <Check className="ml-auto size-3.5 shrink-0 text-muted-foreground" />}
    </button>
  );
}

/**
 * A value that opens its options beside it, and closes on Escape or an outside
 * click. The options are portalled: the properties share a line, so a panel
 * hung under one of them would run past the editor's clipped edge.
 */
function Picker({
  label,
  value,
  disabled,
  children,
}: {
  label: string;
  value: ReactNode;
  disabled?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        disabled={disabled}
        aria-label={label}
        className="flex min-h-8 max-sm:min-h-11 max-w-full items-center rounded-md px-1.5 py-1 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60 aria-expanded:bg-muted"
      >
        {value}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="z-50" align="start" sideOffset={4}>
          <Popover.Popup
            aria-label={label}
            className="max-h-[min(18rem,var(--available-height))] w-64 max-w-(--available-width) overflow-y-auto rounded-xl bg-popover p-1 text-popover-foreground ring-1 shadow-lg ring-foreground/10 outline-none"
          >
            {children(() => setOpen(false))}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function TagPicker({
  page,
  properties,
  tags,
  disabled,
  onChange,
  onCreateTag,
}: {
  page: ContentPage;
  properties: ContentProperties;
  tags: Property[];
  disabled: boolean;
  onChange: (patch: PropertyPatch) => void;
  onCreateTag: (name: string) => Promise<string[] | null>;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const term = query.trim();
  const names = splitTagNames(term);
  const multi = names.length > 1;
  const matches = properties.tags.filter((tag) =>
    tag.name.toLowerCase().includes(term.toLowerCase()),
  );
  const exact = multi
    ? undefined
    : properties.tags.find((tag) => tag.name.toLowerCase() === term.toLowerCase());

  const toggle = (id: string) =>
    onChange({
      tagIds: page.tagIds.includes(id)
        ? page.tagIds.filter((tagId) => tagId !== id)
        : [...page.tagIds, id],
    });

  const create = async () => {
    if (!term || busy) return;
    setBusy(true);
    try {
      const ids = await onCreateTag(term);
      if (ids?.length) {
        const missing = ids.filter((id) => !page.tagIds.includes(id));
        if (missing.length) onChange({ tagIds: [...page.tagIds, ...missing] });
      }
      setQuery("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Picker
      label={valueLabel("Tags", tags)}
      disabled={disabled}
      value={
        tags.length === 0 ? (
          <Empty>Add tags</Empty>
        ) : (
          <span className="flex min-w-0 flex-wrap items-center gap-1">
            {tags.map((tag) => (
              <Pill key={tag.id} property={tag} />
            ))}
          </span>
        )
      }
    >
      {() => (
        <>
          <input
            className="mb-1 h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus:border-ring"
            value={query}
            placeholder="Find or create a tag"
            aria-label="Find or create a tag"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (exact) toggle(exact.id);
              else void create();
            }}
          />
          {matches.map((tag) => (
            <Option
              key={tag.id}
              property={tag}
              selected={page.tagIds.includes(tag.id)}
              onSelect={() => toggle(tag.id)}
            />
          ))}
          {term && !exact && (
            <button
              type="button"
              className="flex min-h-8 max-sm:min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-muted"
              disabled={busy}
              onClick={() => void create()}
            >
              <Plus className="size-3.5" />{" "}
              {multi ? `Create ${names.length} tags` : `Create “${term}”`}
            </button>
          )}
          {!matches.length && !term && (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              No tags yet. Type a name to create one.
            </p>
          )}
        </>
      )}
    </Picker>
  );
}
