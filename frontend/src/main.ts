import './styles.css';

interface ProjectFileScan {
  files: { path: string; content: string }[];
  incomplete: boolean;
}

interface DocumentationAnalysis {
  summary: string;
  topics: string[];
  evidence_paths: string[];
}

interface RepositoryTree {
  entries: { path: string; type: 'blob' | 'tree' | 'commit' }[];
  truncated: boolean;
}

interface RepositoryPreviewResponse {
  url: string;
  owner: string;
  repo: string;
  description: string | null;
  languages: Record<string, number>;
  readme: string | null;
  technologies: string[];
  project_files: ProjectFileScan;
  documentation: DocumentationAnalysis | null;
  repository_tree?: RepositoryTree | null;
}

interface TreeNode {
  folder: boolean;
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

function renderTree(children: Map<string, TreeNode>): HTMLUListElement {
  const items = element('ul');
  for (const [name, node] of [...children].sort(([a, x], [b, y]) =>
    Number(y.folder) - Number(x.folder) || a.localeCompare(b, 'de')
  )) {
    const item = element('li');
    if (node.folder) {
      const details = element('details');
      details.append(element('summary', name + '/'));
      if (node.children.size) details.append(renderTree(node.children));
      item.append(details);
    } else {
      item.append(element('span', name));
    }
    items.append(item);
  }
  return items;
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
        siblings.set(name, node);
        siblings = node.children;
      }
    }
    tree.append(children.size ? renderTree(children) : element('p', 'Das Repository enthält keine Einträge.'));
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
  result.querySelectorAll<HTMLButtonElement>('.repo button').forEach(retry => { retry.disabled = value; });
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
interface ArchiveEntry { id: number; name: string; saved_at: string }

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
    label.append(box, data.owner + '/' + data.repo + ' zum Speichern auswählen');
    return label;
  }

  save.onclick = async () => {
    const selected = [...options].filter(([box]) => box.checked);
    save.disabled = true;
    for (const box of options.keys()) box.disabled = true;
    feedback.textContent = 'Auswahl wird gespeichert …';
    try {
      await request('archive', selected.map(([, data]) => data));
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

let archiveRevision = 0;
async function refreshArchive() {
  const revision = ++archiveRevision;
  if (!archive.open) return;
  entries.textContent = 'Archiv wird geladen …';
  try {
    const saved = await request<ArchiveEntry[]>('archive');
    if (revision !== archiveRevision) return;
    entries.textContent = saved.length ? '' : 'Noch keine Steckbriefe gespeichert.';
    for (const item of saved) {
      const details = element('details');
      const summary = element('summary', item.name);
      const time = new Date(item.saved_at.replace(' ', 'T') + 'Z');
      summary.append(element('small', time.toLocaleString('de-DE')));
      const content = element('div');
      const remove = element('button', 'Steckbrief löschen');
      remove.className = 'delete';
      const notice = element('span');
      notice.setAttribute('role', 'alert');
      remove.onclick = async () => {
        if (!confirm(item.name + ' für alle Nutzer dauerhaft aus dem Archiv löschen?')) return;
        remove.disabled = true;
        try {
          await request('archive/' + item.id, undefined, 'DELETE');
          await refreshArchive();
        } catch (reason) {
          notice.textContent = message(reason);
          remove.disabled = false;
        }
      };
      details.append(summary, remove, notice, content);
      details.ontoggle = async () => {
        if (!details.open || content.childElementCount) return;
        content.textContent = 'Steckbrief wird geladen …';
        try {
          const data = await request<RepositoryPreviewResponse>('archive/' + item.id);
          content.replaceChildren(...render(data));
        } catch (reason) {
          content.textContent = message(reason);
        }
      };
      entries.append(details);
    }
  } catch (reason) {
    if (revision === archiveRevision) entries.textContent = message(reason);
  }
}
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
