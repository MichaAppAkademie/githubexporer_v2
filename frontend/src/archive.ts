import { openDB, type DBSchema } from 'idb';
import { z } from 'zod';

const strings = z.array(z.string());
const preview = z.object({
  owner: z.string().regex(/^[a-zA-Z0-9-]+$/),
  repo: z.string().regex(/^[\w.-]+$/).refine(name => !['.', '..'].includes(name)),
  url: z.string(),
  description: z.string().nullable(),
  languages: z.record(z.string(), z.int().nonnegative()),
  readme: z.string().nullable(),
  technologies: strings,
  project_files: z.object({
    files: z.array(z.object({ path: z.string(), content: z.string() })),
    incomplete: z.boolean(),
  }),
  documentation: z.object({ summary: z.string(), topics: strings, evidence_paths: strings }).nullable(),
  repository_tree: z.object({
    entries: z.array(z.object({
      path: z.string().refine(path => path.split('/').length <= 256),
      type: z.enum(['blob', 'tree', 'commit']),
    })),
    truncated: z.boolean(),
  }).nullish(),
}).refine(p => p.url === 'https://github.com/' + p.owner + '/' + p.repo);

export type RepositoryPreviewResponse = z.infer<typeof preview>;
const snapshot = z.object({ savedAt: z.iso.datetime(), data: preview });
const backup = z.object({ version: z.literal(1), entries: z.array(snapshot) });
type Snapshot = z.infer<typeof snapshot>;
export type ArchiveEntry = Snapshot & { key: string };

interface ArchiveDB extends DBSchema {
  previews: { key: string; value: ArchiveEntry };
}

function database() {
  return openDB<ArchiveDB>('github-explorer', 1, {
    upgrade(db) { db.createObjectStore('previews', { keyPath: 'key' }); },
  });
}

export function parseBackup(text: string): Snapshot[] {
  try {
    return backup.parse(JSON.parse(text)).entries;
  } catch {
    throw new Error('Ungültige Archivdatei. Bitte wähle einen JSON-Export des GitHub Explorers.');
  }
}

export function exportBackup(entries: ArchiveEntry[]) {
  return JSON.stringify({ version: 1, entries: entries.map(({ data, savedAt }) => ({ data, savedAt })) });
}

export async function saveEntries(items: Snapshot[]) {
  const validated = z.array(snapshot).parse(items);
  const db = await database();
  try {
    const tx = db.transaction('previews', 'readwrite');
    const writes = validated.map(({ data, savedAt }) => tx.store.put({
      key: (data.owner + '/' + data.repo).toLowerCase(), data, savedAt,
    }));
    await Promise.all([...writes, tx.done]);
  } finally { db.close(); }
}

export async function loadEntries() {
  const db = await database();
  try {
    return (await db.getAll('previews')).sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  } finally { db.close(); }
}

export async function deleteEntry(key: string) {
  const db = await database();
  try { await db.delete('previews', key); } finally { db.close(); }
}

export function matches(data: RepositoryPreviewResponse, query: string, topic: string) {
  const topics = data.documentation?.topics ?? [];
  const text = [data.owner + '/' + data.repo, data.description, data.documentation?.summary,
    ...topics, ...data.technologies, ...Object.keys(data.languages)].join(' ');
  return (!topic || topics.some(t => t.toLowerCase() === topic))
    && text.toLowerCase().includes(query.trim().toLowerCase());
}
