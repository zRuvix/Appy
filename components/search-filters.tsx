"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Filter, Heart } from "reicon-react";
import { COLORS } from "@/lib/colors";
import { toSummary, type PersonGroup } from "@/lib/faces-store";
import { countFilters, NO_FILTERS, type Filters } from "@/lib/search";
import { FaceCrop } from "./face-crop";
import { quietButton } from "./modal";
import { Segments } from "./segments";

const chip =
  "inline-flex h-10 items-center gap-2 rounded-control px-3 font-semibold transition-[background-color,scale] active:scale-97";
const chipOff = "bg-background hover:brightness-95 dark:hover:brightness-125";
const chipOn = "bg-film text-ink";
const heading = "mb-2 text-sm font-semibold text-muted";
const dateField = "h-10 rounded-control bg-background px-3 text-base";

/** The button that shows and hides the filters, with how many are on. */
export function FiltersButton({
  filters,
  open,
  onToggle,
}: {
  filters: Filters;
  open: boolean;
  onToggle: () => void;
}) {
  const count = countFilters(filters);
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls="search-filters"
      onClick={onToggle}
      className={`${quietButton} px-4! ${open ? "bg-film! text-ink" : ""}`}
    >
      <Filter size={20} weight="Filled" aria-hidden />
      Filters
      {count > 0 && (
        <span className="grid h-6 min-w-6 place-items-center rounded-md bg-foreground px-1.5 text-sm text-background tabular-nums">
          {count}
        </span>
      )}
    </button>
  );
}

export function FiltersPanel({
  open,
  filters,
  onChange,
  people,
  cameras,
}: {
  open: boolean;
  filters: Filters;
  onChange: (filters: Filters) => void;
  people: PersonGroup[];
  cameras: string[];
}) {
  const set = (change: Partial<Filters>) => onChange({ ...filters, ...change });
  const togglePerson = (id: string) =>
    set({
      people: filters.people.includes(id)
        ? filters.people.filter((other) => other !== id)
        : [...filters.people, id],
    });

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          id="search-filters"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 40 }}
          className="overflow-hidden"
        >
          <div className="mt-3 grid gap-5 rounded-panel bg-raised p-4">
            {people.length > 0 && (
              <section>
                <h2 className={heading}>People</h2>
                <div className="flex flex-wrap gap-2">
                  {people.map((group) => {
                    const on = filters.people.includes(group.person.id);
                    const { cover } = toSummary(group);
                    return (
                      <button
                        key={group.person.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => togglePerson(group.person.id)}
                        className={`${chip} pl-1 ${on ? chipOn : chipOff}`}
                      >
                        <span className="size-8 shrink-0">
                          <FaceCrop {...cover} pixels={32} />
                        </span>
                        {group.person.name || "No name"}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <section>
              <h2 className={heading}>Colour</h2>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((color) => {
                  const on = filters.color === color.name;
                  return (
                    <motion.button
                      key={color.name}
                      type="button"
                      aria-pressed={on}
                      aria-label={color.label}
                      title={color.label}
                      onClick={() => set({ color: on ? "" : color.name })}
                      whileTap={{ scale: 0.85 }}
                      animate={{ rotate: on ? 45 : 0 }}
                      transition={{
                        type: "spring",
                        stiffness: 500,
                        damping: 18,
                      }}
                      style={{ backgroundColor: color.swatch }}
                      className={`relative size-10 rounded-control ring-offset-2 ring-offset-raised transition-shadow ${on ? "ring-2 ring-foreground" : "ring-1 ring-foreground/15 hover:ring-foreground/40"}`}
                    >
                      {on && (
                        <motion.span
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          className="absolute inset-3 rounded-md bg-white/85 mix-blend-overlay"
                        />
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </section>

            <section>
              <h2 className={heading}>Taken</h2>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2">
                  <span>From</span>
                  <input
                    type="date"
                    value={filters.from}
                    max={filters.to || undefined}
                    onChange={(event) => set({ from: event.target.value })}
                    className={dateField}
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span>to</span>
                  <input
                    type="date"
                    value={filters.to}
                    min={filters.from || undefined}
                    onChange={(event) => set({ to: event.target.value })}
                    className={dateField}
                  />
                </label>
              </div>
            </section>

            {cameras.length > 0 && (
              <section>
                <h2 className={heading}>Camera</h2>
                <div className="flex flex-wrap gap-2">
                  {cameras.slice(0, 12).map((camera) => {
                    const on = filters.camera === camera;
                    return (
                      <button
                        key={camera}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set({ camera: on ? "" : camera })}
                        className={`${chip} ${on ? chipOn : chipOff}`}
                      >
                        {camera}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="flex flex-wrap items-end gap-x-6 gap-y-4">
              <div>
                <h2 className={heading}>Place</h2>
                <div className="[&>div]:bg-background">
                  <Segments
                    label="Place"
                    options={[
                      { value: "any", label: "Any" },
                      { value: "with", label: "With location" },
                      { value: "without", label: "Without" },
                    ]}
                    value={filters.location}
                    onChange={(location) => set({ location })}
                  />
                </div>
              </div>
              <button
                type="button"
                aria-pressed={filters.favorites}
                onClick={() => set({ favorites: !filters.favorites })}
                className={`${chip} ${filters.favorites ? chipOn : chipOff}`}
              >
                <Heart size={18} weight="Filled" aria-hidden />
                Only favorites
              </button>
              {countFilters(filters) > 0 && (
                <button
                  type="button"
                  onClick={() => onChange(NO_FILTERS)}
                  className={`${chip} ml-auto text-muted hover:text-foreground`}
                >
                  Clear filters
                </button>
              )}
            </section>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
