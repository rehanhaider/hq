import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  DUA_KEYS,
  NASR_GUIDES,
  evidenceGradeSchema,
  isDuaKey,
  saveDuaSchema,
  type DuaKey,
  type NasrContent,
} from "@/lib/nasr";
import { nasrDuasQuery, nasrKeys } from "@/queries/nasr";
import { removeNasrDua, reorderNasrDuas, saveNasrDua } from "@/server/fns";

/** The dua open in the form: one being edited, or a new one for a list. */
type Editing = { list: DuaKey; dua?: NasrContent };

/** The morning, evening and daily duas, as the lists Today ticks off. */
export function NasrDuas() {
  const duas = useQuery(nasrDuasQuery);
  const saved = useSavedDuas();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState<NasrContent | null>(null);
  const reorder = useMutation({ mutationFn: reorderNasrDuas, ...saved });
  const error = duas.error ?? reorder.error;
  const listed = (key: DuaKey) =>
    (duas.data ?? []).filter((dua) => dua.item_key === key);

  function move(key: DuaKey, index: number, delta: number) {
    const ids = listed(key).map((dua) => dua.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + delta, 0, id!);
    reorder.mutate({ data: { item_key: key, ids } });
  }

  return (
    <section
      id="duas"
      className="scroll-mt-16 space-y-2"
      aria-labelledby="nasr-duas-title"
    >
      <h2 id="nasr-duas-title" className="section-label">
        Duas
      </h2>
      <p className="text-xs leading-5 text-muted-foreground">
        The lists Today ticks off, in order. Changes apply from today; days you
        already completed stay complete.
      </p>
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error.message}
        </p>
      )}
      <div className="grid items-start gap-6 pt-2 lg:grid-cols-3">
        {DUA_KEYS.map((key) => {
          const list = listed(key);
          return (
            <section
              key={key}
              className="card"
              aria-labelledby={`nasr-duas-${key}`}
            >
              <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
                <h3 id={`nasr-duas-${key}`} className="section-title">
                  {NASR_GUIDES[key].title}
                </h3>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {list.length}
                </span>
              </header>
              <ol className="divide-y">
                {list.map((dua, index) => (
                  <li key={dua.id} className="flex items-center px-2 py-1">
                    <button
                      type="button"
                      aria-label={`Edit ${dua.title}`}
                      className="min-h-11 min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left hover:bg-muted/60"
                      onClick={() => setEditing({ list: key, dua })}
                    >
                      <span className="block text-sm font-medium leading-5">
                        {dua.title}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {dua.repetitions}
                      </span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Move ${dua.title} up`}
                      disabled={index === 0 || reorder.isPending}
                      onClick={() => move(key, index, -1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Move ${dua.title} down`}
                      disabled={index === list.length - 1 || reorder.isPending}
                      onClick={() => move(key, index, 1)}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive"
                      aria-label={`Remove ${dua.title}`}
                      title={
                        list.length === 1
                          ? "A list needs at least one dua"
                          : undefined
                      }
                      disabled={list.length === 1}
                      onClick={() => setRemoving(dua)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ol>
              <div className="border-t p-2">
                <Button
                  variant="ghost"
                  aria-label={`Add a dua to ${NASR_GUIDES[key].title}`}
                  onClick={() => setEditing({ list: key })}
                >
                  <Plus /> Add dua
                </Button>
              </div>
            </section>
          );
        })}
      </div>
      {editing && (
        <DuaForm
          {...editing}
          last={listed(editing.list).length === 1}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <RemoveDua dua={removing} onClose={() => setRemoving(null)} />
      )}
    </section>
  );
}

/** Shows the lists a change returns, then refetches the pages that read them. */
function useSavedDuas() {
  const queryClient = useQueryClient();
  return {
    onSuccess: (duas: NasrContent[]) =>
      queryClient.setQueryData(nasrDuasQuery.queryKey, duas),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: nasrKeys.all });
      void queryClient.invalidateQueries({ queryKey: nasrKeys.home });
    },
  };
}

function DuaForm({
  list,
  dua,
  last,
  onClose,
}: Editing & {
  /** The dua is the only one in its list, so it cannot move out. */
  last: boolean;
  onClose: () => void;
}) {
  const saved = useSavedDuas();
  const save = useMutation({ mutationFn: saveNasrDua, ...saved });
  const [invalid, setInvalid] = useState("");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{dua ? "Edit dua" : "Add dua"}</DialogTitle>
          <DialogDescription>
            Leave a field empty to hide it from the guide.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const text = (name: string) => String(form.get(name) ?? "");
            const grade = evidenceGradeSchema.safeParse(form.get("grade"));
            const parsed = saveDuaSchema.safeParse({
              id: dua?.id,
              item_key: last && dua ? list : form.get("list"),
              text: {
                title: text("title"),
                arabic: text("arabic"),
                transliteration: text("transliteration"),
                meaning: text("meaning"),
                repetitions: text("repetitions"),
                reference: text("reference"),
                grade: grade.success ? grade.data : null,
                note: text("note"),
              },
            });
            setInvalid(parsed.error?.issues[0]?.message ?? "");
            if (parsed.success)
              save.mutate({ data: parsed.data }, { onSuccess: onClose });
          }}
        >
          <label className="block space-y-1.5">
            <span className="text-xs font-medium">Title</span>
            <Input
              name="title"
              required
              maxLength={200}
              defaultValue={dua?.title}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">List</span>
              <select
                name="list"
                className="field w-full"
                defaultValue={list}
                disabled={last && dua !== undefined}
              >
                {DUA_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {NASR_GUIDES[key].title}
                  </option>
                ))}
              </select>
              {last && dua && (
                <span className="block text-xs text-muted-foreground">
                  The only dua in this list, so it stays here.
                </span>
              )}
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Repetitions</span>
              <Input
                name="repetitions"
                required
                maxLength={100}
                defaultValue={dua?.repetitions ?? "Once"}
              />
            </label>
          </div>
          <TextField
            name="arabic"
            label="Arabic"
            defaultValue={dua?.arabic}
            lang="ar"
            dir="rtl"
            className="font-serif text-xl leading-loose"
          />
          <TextField
            name="transliteration"
            label="Transliteration"
            defaultValue={dua?.transliteration}
          />
          <TextField
            name="meaning"
            label="Meaning"
            defaultValue={dua?.meaning}
          />
          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Reference</span>
              <Input
                name="reference"
                maxLength={500}
                defaultValue={dua?.reference}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Grade</span>
              <select
                name="grade"
                className="field w-full"
                defaultValue={dua?.grade ?? ""}
              >
                <option value="">None</option>
                {evidenceGradeSchema.options.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade[0]!.toUpperCase() + grade.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <TextField name="note" label="Note" defaultValue={dua?.note} />
          {(invalid || save.isError) && (
            <p role="alert" className="text-sm text-negative">
              {invalid ||
                `The dua could not be saved. ${save.error?.message ?? ""}`}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : dua ? "Save dua" : "Add dua"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TextField({
  label,
  defaultValue,
  className = "text-sm leading-6",
  ...props
}: Omit<React.ComponentProps<"textarea">, "defaultValue"> & {
  label: string;
  defaultValue?: string | null;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium">{label}</span>
      <textarea
        rows={2}
        maxLength={5000}
        defaultValue={defaultValue ?? ""}
        className={`field block h-auto w-full resize-y py-2 field-sizing-content ${className}`}
        {...props}
      />
    </label>
  );
}

function RemoveDua({ dua, onClose }: { dua: NasrContent; onClose: () => void }) {
  const saved = useSavedDuas();
  const remove = useMutation({ mutationFn: removeNasrDua, ...saved });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove this dua?</DialogTitle>
          <DialogDescription>
            “{dua.title}” leaves{" "}
            {isDuaKey(dua.item_key) && NASR_GUIDES[dua.item_key].title}. To have
            it back you would add it again.
          </DialogDescription>
        </DialogHeader>
        {remove.isError && (
          <p role="alert" className="text-sm text-negative">
            The dua could not be removed. {remove.error.message}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate({ data: { id: dua.id } }, { onSuccess: onClose })
            }
          >
            {remove.isPending ? "Removing…" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
