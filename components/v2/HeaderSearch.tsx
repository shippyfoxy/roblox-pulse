"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fmtCompact } from "@/lib/format";

interface Hit {
  universe_id: number;
  name: string;
  creator: string;
  genre: string;
  players_7d_avg: number | null;
}

const Glass = () => (
  <svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true">
    <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
    <line x1="12.5" y1="12.5" x2="16.5" y2="16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

// A search button that opens into a search box, with the top matching games
// listed below it as you type. Enter with nothing picked opens Explore.
export function HeaderSearch() {
  const router = useRouter();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cache = useRef(new Map<string, Hit[]>());

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  // Fetch suggestions a moment after typing stops; earlier requests are cancelled.
  useEffect(() => {
    const term = q.trim();
    setActive(-1);
    if (term.length < 2) return setHits([]);
    const known = cache.current.get(term);
    if (known) return setHits(known);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/v1/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : { games: [] }))
        .then((j: { games?: Hit[] }) => {
          const games = j.games ?? [];
          cache.current.set(term, games);
          setHits(games);
        })
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  // Clicking elsewhere closes an empty box and hides the list.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) {
        setHits([]);
        if (!q.trim()) setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, q]);

  const close = () => {
    setOpen(false);
    setQ("");
    setHits([]);
  };
  const go = (href: string) => {
    close();
    router.push(href);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search games"
        className="flex size-9 items-center justify-center rounded-[10px] text-text-2 hover:bg-secondary hover:text-foreground"
      >
        <Glass />
      </button>
    );
  }

  const showList = hits.length > 0;
  return (
    <div ref={box} className="relative">
      <form
        role="search"
        action="/explore"
        method="get"
        onSubmit={(e) => {
          e.preventDefault();
          const term = q.trim();
          if (active >= 0 && hits[active]) go(`/games/${hits[active].universe_id}`);
          else if (term) go(`/explore?q=${encodeURIComponent(term)}`);
        }}
        className="flex h-9 w-[240px] items-center gap-2 rounded-[10px] border border-input bg-card px-2.5 text-text-2 focus-within:border-ring max-sm:fixed max-sm:inset-x-3 max-sm:top-2.5 max-sm:z-50 max-sm:h-11 max-sm:w-auto lg:w-[190px] xl:w-[240px]"
      >
        <Glass />
        <input
          ref={input}
          name="q"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && showList) {
              e.preventDefault();
              setActive((i) => (i + 1) % hits.length);
            } else if (e.key === "ArrowUp" && showList) {
              e.preventDefault();
              setActive((i) => (i <= 0 ? hits.length - 1 : i - 1));
            } else if (e.key === "Escape") {
              e.preventDefault();
              close();
            }
          }}
          placeholder="Search games or studios"
          aria-label="Search games or studios"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        <button type="button" onClick={close} aria-label="Close search" className="px-1 text-muted-foreground hover:text-foreground">
          ×
        </button>
      </form>
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute right-0 z-50 mt-1.5 w-[360px] overflow-hidden rounded-xl border border-border bg-card py-1 shadow-lg max-sm:fixed max-sm:inset-x-3 max-sm:top-[60px] max-sm:mt-0 max-sm:w-auto"
        >
          {hits.map((h, i) => (
            <li key={h.universe_id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link
                href={`/games/${h.universe_id}`}
                onClick={close}
                onMouseEnter={() => setActive(i)}
                className={`flex items-baseline justify-between gap-3 px-3 py-2 ${i === active ? "bg-secondary" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-foreground">{h.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {h.creator} · {h.genre}
                  </span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-text-2">
                  {h.players_7d_avg === null ? "" : `${fmtCompact(h.players_7d_avg)} playing`}
                </span>
              </Link>
            </li>
          ))}
          <li className="border-t border-border">
            <Link href={`/explore?q=${encodeURIComponent(q.trim())}`} onClick={close} className="block px-3 py-2 text-xs font-medium text-link hover:underline">
              See every match for “{q.trim()}”
            </Link>
          </li>
        </ul>
      ) : null}
    </div>
  );
}
