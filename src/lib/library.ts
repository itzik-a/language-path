/* Imported files (books, subtitles, text), kept on this device only (IndexedDB "languagePath-files"): they're big,
   and the synced state goes into one gist file. A part I open is annotated and becomes a normal text, which syncs. */
import { openDB, type IDBPDatabase } from "idb";
import { useEffect, useSyncExternalStore } from "react";
import type { Lang } from "../types";
import type { Parsed, Part } from "./importers";

export interface Source { id: string; lang: Lang; title: string; kind: Parsed["kind"]; addedAt: number; parts: Part[] }

const DB = "languagePath-files", STORE = "sources";
let db: Promise<IDBPDatabase> | null = null;
const getDb = () => (db ??= openDB(DB, 1, { upgrade(d) { d.createObjectStore(STORE, { keyPath: "id" }); } }));

let all: Source[] | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load(): Promise<void> {
  return (loading ??= (async () => {
    try { all = ((await (await getDb()).getAll(STORE)) as Source[]).sort((a, b) => b.addedAt - a.addedAt); }
    catch (e) { console.warn("[library] load failed", e); all = []; }
    emit();
  })());
}

export async function addSource(lang: Lang, p: Parsed): Promise<Source> {
  const src: Source = { id: `f_${Date.now().toString(36)}`, lang, title: p.title, kind: p.kind, addedAt: Date.now(), parts: p.parts };
  await putSource(src);
  return src;
}

/** Store a file (also to put a removed one back). */
export async function putSource(src: Source) {
  await load();
  await (await getDb()).put(STORE, src);
  all = [src, ...(all ?? []).filter((x) => x.id !== src.id)].sort((a, b) => b.addedAt - a.addedAt);
  emit();
}

export async function removeSource(id: string): Promise<Source | undefined> {
  await load();
  const src = all?.find((x) => x.id === id);
  await (await getDb()).delete(STORE, id);
  all = (all ?? []).filter((x) => x.id !== id);
  emit();
  return src;
}

export async function listSources(): Promise<Source[]> { await load(); return all ?? []; }

const EMPTY: Source[] = [];
/** Every imported file (all languages), newest first; [] while loading. */
export function useSources(): Source[] {
  const v = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => all ?? EMPTY);
  useEffect(() => { void load(); }, []);
  return v;
}
