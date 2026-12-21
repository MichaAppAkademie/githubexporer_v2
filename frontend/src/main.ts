import 'highlight.js/styles/github-dark.css';
import './styles.css';

import { deleteEntry, exportBackup, loadEntries, matches, parseBackup, saveEntries,
  type ArchiveEntry, type RepositoryPreviewResponse } from './archive';
interface TreeNode {
  folder: boolean;
  file?: string;
  children: Map<string, TreeNode>;
}

const form = document.querySelector<HTMLFormElement>('form')!;
const input = document.querySelector<HTMLInputElement>('#url')!;
const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
const examples = form.querySelectorAll<HTMLButtonElement>('[data-url]');
const status = document.querySelector<HTMLElement>('#status')!;
const error = document.querySelector<HTMLElement>('#error')!;
const result = document.querySelector<HTMLElement>('#result')!;
const formatter = new Intl.NumberFormat('de-DE');
let loading = false;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function section(title: string) {
  const node = element('section');
  node.append(element('h2', title));
  return node;
}

function list(items: string[], className = '') {
  const node = element('ul');
  node.className = className;
  for (const item of items) node.append(element('li', item));
  return node;
}

function renderTree(children: Map<string, TreeNode>, select: (path: string, button: HTMLButtonElement) => void): HTMLUListElement {
  const items = element('ul');
  for (const [name, node] of [...children].sort(([a, x], [b, y]) =>
    Number(y.folder) - Number(x.folder) || a.localeCompare(b, 'de')
  )) {
    const item = element('li');
    if (node.folder) {
      const details = element('details');
      details.append(element('summary', name + '/'));
      if (node.children.size) details.append(renderTree(node.children, select));
      item.append(details);
    } else {
      const path = node.file;
      if (path) {
        const file = element('button', name);
        file.dataset.path = path;
        file.type = 'button';
        file.onclick = () => select(path, file);
        item.append(file);
      } else {
        item.append(element('span', name + ' (Submodul)'));
      }
    }
    items.append(item);
  }
  return items;
}

async function sourceView(path: string, content: string) {
  const pre = element('pre');
  const code = element('code', content);
  const numbers = element('span');
  numbers.setAttribute('aria-hidden', 'true');
  numbers.textContent = Array.from({ length: content.split(/\r\n?|\n/).length }, (_, i) => i + 1).join('\n');
  pre.append(numbers, code);
  const name = path.split('/').pop()!.toLowerCase();
  const language = name.split('.').pop()!;
  try {
    const hljs = (await import('highlight.js/lib/common')).default;
    if (language && hljs.getLanguage(language)) {
      // Only the escaped markup produced by Highlight.js is inserted as HTML.
      code.innerHTML = hljs.highlight(content, { language }).value;
    }
  } catch (error) {
    // Keep the original text and line numbers when highlighting is unavailable.
    console.warn('Syntaxhervorhebung nicht verfügbar.', error);
  }
  return pre;
}

function explorer(children: Map<string, TreeNode>, url: string) {
  const panel = element('div');
  panel.className = 'explorer';
  const viewer = element('div');
  viewer.className = 'viewer';
  const toolbar = element('div');
  const title = element('strong', 'Dateivorschau');
  const copy = element('button', 'Kopieren');
  copy.disabled = true;
  const full = element('button', 'Vollbild');
  full.hidden = !document.fullscreenEnabled;
  const body = element('div');
  const notice = element('p', 'Wähle eine Datei aus dem aktuellen Standardbranch aus.');
  notice.setAttribute('role', 'status');
  body.append(notice);
  const preview = element('button', 'Vorschau');
  const source = element('button', 'Quelltext');
  preview.hidden = source.hidden = true;
  toolbar.append(title, preview, source, copy, full);
  viewer.append(toolbar, body);

  full.onclick = async () => {
    try {
      if (document.fullscreenElement === panel) await document.exitFullscreen();
      else await panel.requestFullscreen();
    } catch {
      full.textContent = 'Vollbild nicht verfügbar';
    }
  };
  panel.onfullscreenchange = () => {
    full.textContent = document.fullscreenElement === panel ? 'Vollbild beenden' : 'Vollbild';
  };

  const cache = new Map<string, string>();
  const tree = renderTree(children, select);
  function openFile(path: string) {
    const file = tree.querySelector<HTMLButtonElement>('button[data-path="' + CSS.escape(path) + '"]');
    if (!file) return false;
    for (let parent = file.parentElement; parent && parent !== tree; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
    file.click();
    file.scrollIntoView({ block: 'nearest' });
    return true;
  }
  let selected: HTMLButtonElement | undefined;
  let revision = 0;
  async function select(path: string, file: HTMLButtonElement) {
    const current = ++revision;
    selected?.removeAttribute('aria-current');
    selected = file;
    file.setAttribute('aria-current', 'true');
    title.textContent = path;
    preview.hidden = source.hidden = true;
    copy.disabled = true;
    copy.textContent = 'Kopieren';
    body.replaceChildren(notice);
    notice.textContent = 'Datei wird geladen …';
    try {
      let content = cache.get(path);
      if (content === undefined) {
        const query = new URLSearchParams({ url, path });
        content = (await request<{ content: string }>('file?' + query)).content;
        if (revision !== current) return;
        if (cache.size >= 8) cache.delete(cache.keys().next().value!);
        cache.set(path, content);
      }
      const view = content ? await sourceView(path, content) : element('p', 'Die Datei ist leer.');
      if (revision !== current) return;
      function show(node: HTMLElement) {
        body.replaceChildren(node);
        body.scrollTo(0, 0);
        preview.setAttribute('aria-pressed', String(node !== view));
        source.setAttribute('aria-pressed', String(node === view));
      }
      show(view);
      if (content && /\.(md|markdown|mdown)$/i.test(path)) {
        try {
          const { markdownView } = await import('./markdown');
          if (revision !== current) return;
          const article = markdownView(content, url, path, openFile);
          preview.hidden = source.hidden = false;
          preview.onclick = () => show(article);
          source.onclick = () => show(view);
          show(article);
        } catch {
          if (revision !== current) return;
          body.prepend(element('p', 'Vorschau nicht verfügbar. Der Quelltext wird angezeigt.'));
        }
      }
      copy.disabled = !content;
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(content);
          if (revision === current) copy.textContent = 'Kopiert ✓';
        } catch {
          if (revision === current) copy.textContent = 'Kopieren fehlgeschlagen';
        }
      };
    } catch (reason) {
      if (revision !== current) return;
      notice.textContent = message(reason) + ' ';
      const link = element('a', 'Auf GitHub öffnen');
      if (/^https:\/\/github\.com\//.test(url)) {
        link.href = url.replace(/\/$/, '') + '/blob/HEAD/' + path.split('/').map(encodeURIComponent).join('/');
        link.target = '_blank';
        link.rel = 'noopener';
        notice.append(link);
      }
    }
  }
  panel.append(tree, viewer);
  return panel;
}

function render(preview: RepositoryPreviewResponse) {
  const overview = section(preview.repo);
  const metadata = element('dl');
  for (const [label, value] of [
    ['Owner', preview.owner],
    ['Beschreibung', preview.description || 'Keine Beschreibung verfügbar'],
  ]) {
    metadata.append(element('dt', label), element('dd', value));
  }
  const link = element('a', 'Auf GitHub öffnen');
  const url = new URL(preview.url);
  if (url.origin === 'https://github.com') link.href = url.href;
  overview.append(metadata, link, element('h3', 'Sprachen'));
  const languages = Object.entries(preview.languages)
    .sort(([, a], [, b]) => b - a)
    .map(([name, bytes]) => `${name} · ${formatter.format(bytes)} Bytes`);
  overview.append(languages.length ? list(languages, 'tags') : element('p', 'Keine Sprachdaten verfügbar'));

  overview.append(element('h3', 'Technologien'), preview.technologies.length ? list(preview.technologies, 'tags') : element('p', 'Keine erkannt'));

  const analysis = section('Dokumentationsanalyse');
  const documentation = preview.documentation;
  if (documentation) {
    analysis.append(element('p', documentation.summary), element('h3', 'Themen'));
    analysis.append(documentation.topics.length ? list(documentation.topics, 'tags') : element('p', 'Keine Themen verfügbar'));
    analysis.append(element('h3', 'Belegpfade'));
    analysis.append(documentation.evidence_paths.length ? list(documentation.evidence_paths, 'paths') : element('p', 'Keine Belegpfade verfügbar'));
  } else {
    analysis.append(element('p', 'Keine Analyse verfügbar'));
  }

  const tree = section('Dateibaum');
  tree.className = 'tree';
  if (preview.repository_tree) {
    const children = new Map<string, TreeNode>();
    if (preview.repository_tree.truncated) {
      const note = element('p', 'GitHub hat nur einen Teilbaum geliefert.');
      note.className = 'notice';
      tree.append(note);
    }
    for (const entry of preview.repository_tree.entries) {
      const parts = entry.path.split('/');
      let siblings = children;
      for (const [index, name] of parts.entries()) {
        const folder = index < parts.length - 1 || entry.type === 'tree';
        const node = siblings.get(name) ?? { folder, children: new Map<string, TreeNode>() };
        node.folder ||= folder;
        if (!folder && entry.type === 'blob') node.file = entry.path;
        siblings.set(name, node);
        siblings = node.children;
      }
    }
    tree.append(children.size ? explorer(children, preview.url) : element('p', 'Das Repository enthält keine Einträge.'));
  } else {
    tree.append(element('p', 'Dateibaum nicht verfügbar'));
  }

  return [overview, analysis, tree];
}

interface Match { name: string; url: string; created_at: string | null; updated_at: string | null }

const prefix = document.querySelector<HTMLInputElement>('#prefix')!;
const filter = document.querySelector<HTMLElement>('#filter')!;

function updateMode() {
  const url = input.value.trim();
  const org = /^https:\/\/github\.com\/(?:[a-zA-Z0-9-]+|orgs\/[a-zA-Z0-9-]+\/repositories)\/?$/.test(url);
  const repo = /^https:\/\/github\.com\/[a-zA-Z0-9-]+\/[\w.-]+\/?$/.test(url);
  filter.hidden = !org;
  button.textContent = org ? 'Repositories suchen' : repo ? 'Repository analysieren' : 'Weiter';
  result.replaceChildren();
  status.textContent = '';
  error.hidden = true;
}

examples.forEach(example => {
  example.onclick = () => {
    input.value = example.dataset.url!;
    prefix.value = '';
    updateMode();
    input.focus();
  };
});
form.addEventListener('input', updateMode);
updateMode();

function setBusy(value: boolean) {
  result.querySelectorAll<HTMLButtonElement>('.repo > button').forEach(retry => { retry.disabled = value; });
  loading = button.disabled = input.readOnly = prefix.readOnly = value;
  examples.forEach(example => { example.disabled = value; });
  result.setAttribute('aria-busy', String(value));
}

async function request<T>(action: string, payload?: unknown, method = payload === undefined ? 'GET' : 'POST'): Promise<T> {
  const response = await fetch('/api/repositories/' + action, {
    method,
    headers: payload === undefined ? {} : { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(typeof body?.detail === 'string' ? body.detail : 'Anfrage fehlgeschlagen (HTTP ' + response.status + ').');
  }
  return body;
}

function message(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Die Anfrage ist fehlgeschlagen.';
}

function checkbox() {
  const box = element('input');
  box.type = 'checkbox';
  return box;
}

function choose(matches: Match[]) {
  if (!matches.length) {
    status.textContent = 'Keine Treffer. Prüfe die Präfixe oder lasse das Feld leer.';
    return;
  }
  status.textContent = matches.length + ' Treffer gefunden.';
  const panel = section('Repositories auswählen');
  const sortLabel = element('label', 'Sortieren nach');
  sortLabel.className = 'sorting';
  const sort = element('select');
  for (const [value, title] of [
    ['name-asc', 'Name · A–Z'], ['name-desc', 'Name · Z–A'],
    ['created_at-desc', 'Erstellt · neueste zuerst'], ['created_at-asc', 'Erstellt · älteste zuerst'],
    ['updated_at-desc', 'Aktualisiert · neueste zuerst'], ['updated_at-asc', 'Aktualisiert · älteste zuerst'],
  ]) sort.add(new Option(title, value));
  sortLabel.append(sort);
  panel.append(sortLabel);
  const all = checkbox();
  const toggle = element('label');
  toggle.append(all, 'Alle auswählen');
  const options = element('div');
  options.className = 'options';
  const start = element('button');
  const rows = matches.map(match => {
    const box = checkbox();
    const label = element('label');
    const date = element('small');
    label.append(box, element('span', match.name), date);
    return { box, match, label, date };
  });
  const names = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
  const dates = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });
  function reorder() {
    const direction = sort.value.endsWith('-asc') ? 1 : -1;
    const byName = sort.value.startsWith('name-');
    const field = sort.value.startsWith('created_at-') ? 'created_at' : 'updated_at';
    const title = field === 'created_at' ? 'Erstellt' : 'Aktualisiert';
    const timestamp = (match: Match) => Date.parse(match[field] ?? '');
    rows.sort(({ match: a }, { match: b }) => {
      const byTitle = names.compare(a.name, b.name);
      if (byName) return direction * byTitle;
      const x = timestamp(a), y = timestamp(b);
      if (Number.isNaN(x) !== Number.isNaN(y)) return Number.isNaN(x) ? 1 : -1;
      return direction * (x - y) || byTitle;
    });
    for (const { match, date } of rows) {
      const time = timestamp(match);
      date.textContent = title + ' · ' + (Number.isNaN(time) ? 'unbekannt' : dates.format(time));
    }
    options.replaceChildren(...rows.map(row => row.label));
    options.scrollTop = 0;
  }
  sort.onchange = reorder;
  reorder();
  function selected() {
    return rows.filter(row => row.box.checked).map(row => row.match);
  }
  function updateCount() {
    const count = selected().length;
    all.checked = count === rows.length;
    all.indeterminate = count > 0 && !all.checked;
    start.disabled = !count;
    start.textContent = count + (count === 1 ? ' Repository analysieren' : ' Repositories analysieren');
  }
  all.onchange = () => {
    for (const row of rows) row.box.checked = all.checked;
    updateCount();
  };
  options.onchange = updateCount;
  start.onclick = () => analyzeSelection(selected());
  updateCount();
  panel.append(toggle, options, element('p', 'Die Analyse sendet Markdown-Auszüge an OpenAI und kann Kosten verursachen.'), start);
  result.replaceChildren(panel);
}

const archive = document.querySelector<HTMLDetailsElement>('#archive')!;
const entries = document.querySelector<HTMLElement>('#entries')!;


function saveSelection() {
  const controls = element('div');
  const save = element('button', 'Auswahl speichern');
  const feedback = element('p');
  feedback.setAttribute('role', 'status');
  controls.append(save, feedback);
  save.disabled = true;
  const options = new Map<HTMLInputElement, RepositoryPreviewResponse>();

  function update() {
    save.disabled = ![...options.keys()].some(box => box.checked);
  }

  function option(data: RepositoryPreviewResponse) {
    const box = checkbox();
    options.set(box, data);
    box.onchange = () => {
      feedback.textContent = '';
      update();
    };
    const label = element('label');
    const caption = element('span');
    caption.className = 'save-caption';
    caption.append(
      element('strong', data.owner + '/' + data.repo),
      element('small', 'zum Speichern auswählen'),
    );
    label.append(box, caption);
    return label;
  }

  save.onclick = async () => {
    const selected = [...options].filter(([box]) => box.checked);
    save.disabled = true;
    for (const box of options.keys()) box.disabled = true;
    feedback.textContent = 'Auswahl wird gespeichert …';
    try {
      await saveEntries(selected.map(([, data]) => ({ data, savedAt: new Date().toISOString() })));
      for (const [box] of selected) box.checked = false;
      feedback.textContent = selected.length === 1 ? 'Ein Steckbrief gespeichert.' : selected.length + ' Steckbriefe gespeichert.';
      await refreshArchive();
    } catch (reason) {
      feedback.textContent = message(reason);
    } finally {
      for (const box of options.keys()) box.disabled = false;
      update();
    }
  };
  return { controls, option };
}

const search = document.querySelector<HTMLInputElement>('#search')!;
const topic = document.querySelector<HTMLSelectElement>('#topic')!;
const size = document.querySelector<HTMLElement>('#archive-size')!;
const exportButton = document.querySelector<HTMLButtonElement>('#export')!;
const importButton = document.querySelector<HTMLButtonElement>('#import')!;
const backupFile = document.querySelector<HTMLInputElement>('#backup')!;
const archiveMessage = document.querySelector<HTMLElement>('#archive-message')!;
let saved: ArchiveEntry[] = [];

function displayEntries() {
  const filtered = saved.filter(item => matches(item.data, search.value, topic.value));
  entries.textContent = !saved.length ? 'Noch keine Steckbriefe gespeichert.'
    : !filtered.length ? 'Keine passenden Steckbriefe.' : '';
  for (const { key, data, savedAt } of filtered) {
    const name = data.owner + '/' + data.repo;
    const details = element('details');
    const summary = element('summary', name);
    const info = [new Date(savedAt).toLocaleString('de-DE'), ...(data.documentation?.topics ?? [])];
    summary.append(element('small', info.join(' · ')));
    const content = element('div');
    const remove = element('button', 'Steckbrief löschen');
    remove.className = 'delete';
    remove.onclick = async () => {
      if (!confirm(name + ' aus diesem Browserprofil löschen?')) return;
      remove.disabled = true;
      try {
        await deleteEntry(key);
        archiveMessage.textContent = name + ' gelöscht.';
        await refreshArchive();
      } catch (reason) {
        archiveMessage.textContent = message(reason);
        remove.disabled = false;
      }
    };
    details.append(summary, remove, content);
    details.ontoggle = () => {
      if (details.open && !content.childElementCount) content.replaceChildren(...render(data));
    };
    entries.append(details);
  }
}

let archiveRevision = 0;
async function refreshArchive() {
  const revision = ++archiveRevision;
  if (!archive.open) return;
  entries.textContent = 'Archiv wird geladen …';
  exportButton.disabled = true;
  try {
    const items = await loadEntries();
    if (revision !== archiveRevision) return;
    saved = items;
    const topics = new Map<string, string>();
    for (const { data } of saved) {
      for (const name of data.documentation?.topics ?? []) topics.set(name.toLowerCase(), name);
    }
    const selected = topic.value;
    topic.replaceChildren(new Option('Alle Themen', ''));
    for (const [key, name] of [...topics].sort(([a], [b]) => a.localeCompare(b, 'de'))) {
      topic.add(new Option(name, key));
    }
    topic.value = topics.has(selected) ? selected : '';
    const bytes = new Blob([exportBackup(saved)]).size;
    size.textContent = saved.length + ' Einträge · ' + formatter.format(Math.ceil(bytes / 1024)) + ' KiB (JSON)';
    exportButton.disabled = !saved.length;
    displayEntries();
  } catch (reason) {
    if (revision === archiveRevision) entries.textContent = 'Lokales Archiv nicht verfügbar. ' + message(reason);
  }
}

exportButton.onclick = async () => {
  try {
    const file = new Blob([exportBackup(await loadEntries())], { type: 'application/json' });
    const link = element('a');
    link.href = URL.createObjectURL(file);
    link.download = 'github-explorer-' + new Date().toISOString().slice(0, 10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    archiveMessage.textContent = 'Export des gesamten Archivs gestartet.';
  } catch (reason) { archiveMessage.textContent = message(reason); }
};
importButton.onclick = () => backupFile.click();
backupFile.onchange = async () => {
  const file = backupFile.files?.[0];
  if (!file) return;
  backupFile.value = '';
  importButton.disabled = true;
  try {
    const items = parseBackup(await file.text());
    if (!items.length) {
      archiveMessage.textContent = 'Die Datei enthält keine Steckbriefe.';
      return;
    }
    if (!confirm(items.length + ' Steckbriefe importieren? Bestehende Einträge mit gleichem Owner und Repository werden ersetzt.')) return;
    await saveEntries(items);
    search.value = topic.value = '';
    archiveMessage.textContent = 'Import abgeschlossen.';
    await refreshArchive();
  } catch (reason) {
    archiveMessage.textContent = message(reason);
  } finally { importButton.disabled = false; }
};
search.oninput = topic.onchange = displayEntries;
archive.ontoggle = refreshArchive;

function statistics(data: RepositoryPreviewResponse[], failed: number) {
  const box = element('div');
  box.className = 'statistics';
  box.append(element('h3', data.length + ' erfolgreich · ' + failed + ' fehlgeschlagen'));
  function group(title: string, values: string[][]) {
    const counts = new Map<string, number>();
    for (const items of values) {
      const unique = new Set(items.map(item => item.trim()).filter(Boolean));
      for (const item of unique) counts.set(item, (counts.get(item) ?? 0) + 1);
    }
    const items = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'de'));
    const details = element('details');
    details.append(element('summary', title + ' (' + items.length + ')'));
    details.append(items.length
      ? list(items.map(([name, count]) => name + ' · ' + count), 'tags')
      : element('p', 'Keine Daten verfügbar'));
    box.append(details);
  }
  box.append(element('small', 'Häufigkeit je Merkmal in der aktuellen Auswahl, einmal pro erfolgreichem Repository gezählt.'));
  group('Programmiersprachen', data.map(d => Object.keys(d.languages)));
  group('Technologien', data.map(d => d.technologies));
  group('Themen', data.map(d => d.documentation?.topics ?? []));
  return box;
}

function completed(data: RepositoryPreviewResponse) {
  const language = Object.entries(data.languages).sort((a, b) => b[1] - a[1])[0]?.[0];
  const details = element('details');
  const summary = element('summary', data.repo);
  summary.append(element('span', 'Abgeschlossen'));
  summary.append(element('small', 'Hauptsprache · ' + (language ?? 'Unbekannt') +
    ' | Technologien · ' + (data.technologies.join(', ') || 'Keine erkannt')));
  details.append(summary);
  details.ontoggle = () => {
    if (details.open && details.childElementCount === 1) details.append(...render(data));
  };
  return details;
}

async function analyzeSelection(matches: Match[]) {
  const panel = section('Analyseübersicht');
  const progress = element('progress');
  progress.max = matches.length;
  progress.value = 0;
  progress.setAttribute('aria-label', 'Abgeschlossene Analysen');
  const stats = element('div');
  panel.append(progress, stats);
  const selection = saveSelection();
  const successful = new Map<string, RepositoryPreviewResponse>();
  const failed = new Set<string>();
  const rows = matches.map(match => {
    const row = element('div');
    row.className = 'repo';
    row.append(element('strong', match.name), element('span', 'Wartet'));
    panel.append(row);
    return { match, row };
  });
  panel.append(selection.controls);
  result.replaceChildren(panel);

  function update() {
    progress.value = successful.size + failed.size;
    stats.replaceChildren(statistics([...successful.values()], failed.size));
  }

  async function run(batch: typeof rows) {
    if (loading) return;
    setBusy(true);
    try {
      for (const { match, row } of batch) {
        if (failed.delete(match.url)) update();
        status.textContent = progress.value + ' von ' + matches.length + ' abgeschlossen · ' + match.name;
        row.replaceChildren(element('strong', match.name), element('span', 'Wird analysiert …'));
        try {
          const data = await request<RepositoryPreviewResponse>('preview', { url: match.url });
          row.replaceChildren(completed(data), selection.option(data));
          successful.set(match.url, data);
        } catch (reason) {
          failed.add(match.url);
          const state = element('span', 'Fehler · ' + message(reason));
          state.className = 'notice';
          const retry = element('button', 'Erneut analysieren');
          retry.disabled = true;
          retry.setAttribute('aria-label', match.name + ' erneut analysieren');
          retry.onclick = () => run([{ match, row }]);
          row.replaceChildren(element('strong', match.name), state, retry);
        }
        update();
      }
      status.textContent = matches.length + ' von ' + matches.length + ' bearbeitet · ' + failed.size + ' fehlgeschlagen';
    } finally {
      setBusy(false);
    }
  }
  await run(rows);
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (loading) return;
  updateMode();
  setBusy(true);
  const url = input.value.trim();
  status.textContent = 'GitHub-URL wird geprüft …';
  try {
    const target = await request<{ type: string }>('validate', { url });
    if (target.type === 'organization') {
      status.textContent = 'Öffentliche Repositories werden gesucht …';
      choose(await request<Match[]>('discover', { url, prefix: prefix.value.trim() }));
    } else {
      status.textContent = 'Repository wird analysiert …';
      const data = await request<RepositoryPreviewResponse>('preview', { url });
      const selection = saveSelection();
      const sections = render(data);
      sections[0].prepend(selection.option(data), selection.controls);
      result.replaceChildren(...sections);
      status.textContent = 'Analyse abgeschlossen.';
    }
  } catch (reason) {
    status.textContent = '';
    error.textContent = message(reason);
    error.hidden = false;
  } finally {
    setBusy(false);
  }
});

async function showVersion() {
  const version = document.querySelector<HTMLElement>('#version')!;
  try {
    const response = await fetch('/api/version', { cache: 'no-store' });
    if (!response.ok) throw new Error();
    const info = await response.json();
    const date = new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(info.deployed_at ?? info.started_at));
    version.textContent = 'Version ' + info.version + ' · Build ' + (info.build ?? 'unbekannt');
    const environment = document.querySelector<HTMLElement>('#environment')!;
    environment.textContent = info.environment;
    environment.hidden = false;
    document.querySelector('#deployment')!.textContent =
      (info.deployed_at ? 'Deployment: ' : 'Serverstart: ') + date + ' Uhr';
  } catch {
    version.textContent = 'Versionsinformationen nicht verfügbar';
  }
}
void showVersion();
