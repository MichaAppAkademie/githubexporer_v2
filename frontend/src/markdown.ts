import { marked } from 'marked';
import DOMPurify from 'dompurify';

let diagramId = 0;

async function decorate(code: HTMLElement) {
  const language = code.className.match(/language-([\w+-]+)/)?.[1]?.toLowerCase();
  if (!language) return;
  const source = code.textContent ?? '';
  try {
    if (language === 'mermaid') {
      const { default: mermaid } = await import('mermaid');
      mermaid.initialize({ securityLevel: 'strict', theme: 'dark', startOnLoad: false });
      const { svg } = await mermaid.render('diagram' + ++diagramId, source);
      // Render as an image to isolate SVG styles and disable scripting.
      const image = new Image();
      image.alt = 'Mermaid-Diagramm';
      image.className = 'diagram';
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await image.decode();
      code.parentElement?.replaceWith(image);
    } else {
      const hljs = (await import('highlight.js/lib/common')).default;
      if (hljs.getLanguage(language)) code.innerHTML = hljs.highlight(source, { language }).value;
    }
  } catch {
    if (language === 'mermaid') {
      const hint = document.createElement('p');
      hint.textContent = 'Diagramm nicht darstellbar. Hier ist der Quelltext.';
      code.parentElement?.before(hint);
    }
  }
}

export function markdownView(content: string, repo: string, path: string, open: (path: string) => boolean) {
  const article = document.createElement('article');
  article.className = 'markdown';
  const fragment = DOMPurify.sanitize(marked.parse(content, { async: false }), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: ['p','br','hr','h1','h2','h3','h4','h5','h6','ul','ol','li','input',
      'blockquote','strong','em','del','a','img','pre','code','table','thead','tbody','tr',
      'th','td','details','summary','sup','sub','kbd','div','span'],
    ALLOWED_ATTR: ['href','src','alt','title','class','checked','start','align'],
    ALLOW_DATA_ATTR: false,
  });
  if (!fragment) throw new Error('Markdown konnte nicht gelesen werden.');
  const base = new URL(path.split('/').map(encodeURIComponent).join('/'), 'https://repo.invalid/');
  const github = repo.replace(/\/$/, '');
  function resolve(value: string) {
    try { return new URL(value, base); } catch { return null; }
  }
  for (const input of fragment.querySelectorAll('input')) {
    input.type = 'checkbox';
    input.disabled = true;
  }
  for (const img of fragment.querySelectorAll('img')) {
    const target = resolve(img.getAttribute('src') || '');
    img.removeAttribute('src');
    img.referrerPolicy = 'no-referrer';
    img.loading = 'lazy';
    if (target?.origin === base.origin) {
      img.src = 'https://raw.githubusercontent.com' + new URL(github).pathname + '/HEAD' + target.pathname;
    } else if (target?.protocol === 'https:') img.src = target.href;
  }
  for (const a of fragment.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const target = resolve(a.getAttribute('href')!);
    a.removeAttribute('href');
    if (!target || !['https:', 'http:', 'mailto:'].includes(target.protocol)) continue;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (target.origin !== base.origin) {
      a.href = target.href;
      continue;
    }
    a.href = github + '/blob/HEAD' + target.pathname + target.hash;
    a.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      try {
        if (open(decodeURIComponent(target.pathname.slice(1)))) event.preventDefault();
      } catch { /* Let GitHub handle unusual URL encodings. */ }
    };
  }
  for (const node of fragment.querySelectorAll('[class]:not(pre > code)')) node.removeAttribute('class');
  article.append(fragment);
  for (const code of article.querySelectorAll<HTMLElement>('pre > code')) void decorate(code);
  return article;
}
