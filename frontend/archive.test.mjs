import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteEntry, exportBackup, loadEntries, matches, parseBackup, saveEntries } from './src/archive.ts';

const data = {
  owner: 'Example', repo: 'Demo', url: 'https://github.com/Example/Demo',
  description: 'Konverter', readme: null, languages: { Python: 123 }, technologies: ['pip'],
  project_files: { files: [], incomplete: false },
  documentation: { summary: 'Wandelt Daten um', topics: ['CSV'], evidence_paths: [] },
};
const item = { data, savedAt: '2026-01-02T00:00:00Z' };

test('Speichern, Aktualisieren, Export, Löschen und Import', async () => {
  await saveEntries([item]);
  const changed = { ...data, owner: 'example', url: data.url.replace('Example','example'), readme: 'Neu' };
  await saveEntries([{ ...item, data: changed }]);
  const entries = await loadEntries();
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].data, changed);
  const json = exportBackup(entries);
  await deleteEntry('example/demo');
  assert.deepEqual(await loadEntries(), []);
  await saveEntries(parseBackup(json));
  assert.deepEqual(await loadEntries(), entries);
});

test('Ungültige Einträge verhindern den gesamten Import', async () => {
  const before = await loadEntries();
  const invalid = { ...item, data: { ...data, url: 'https://example.com' } };
  assert.throws(() => parseBackup('bad'));
  assert.throws(() => parseBackup(JSON.stringify({version: 1, entries: [item, invalid]})));
  await assert.rejects(saveEntries([item, invalid]));
  assert.deepEqual(await loadEntries(), before);
});

test('Suche kombiniert mit Themenfilter', () => {
  for (const term of ['EXAMPLE/demo', 'python', 'pip', 'konverter', 'Daten', 'csv']) {
    assert.ok(matches(data, term, 'csv'));
  }
  assert.ok(!matches(data, 'python', 'web'));
  assert.ok(!matches(data, 'java', 'csv'));
  assert.ok(matches({ ...data, documentation: null }, '', ''));
});
