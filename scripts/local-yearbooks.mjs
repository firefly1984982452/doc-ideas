import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { createDataset, markdownEntry } from './generate-ideas-data.mjs';

import { attachQzone } from './local-qzone.mjs';

const overview = '各阶段年历.md';
const album = '未定年照片.md';
const href = name => '/docs/idea/' + name;

// Keep local Markdown and its index out of the public Markdown collection.
function stageTable(markdown) {
  return markdown.split(/^## 各阶段年历[ \t]*\r?$/m)[1]?.split(/^## /m)[0].trim() || '';
}

export function readStages(markdown) {
  const table = stageTable(markdown);
  const stages = [];
  for (const [, title, cells] of table.matchAll(/^\|\s*\*\*([^|]+?)\*\*\s*\|([^|]+)\|/gm)) {
    const years = Array.from(cells.matchAll(/\[(\d{4})\]\(\1年历及月总结\.md\)/g), m => m[1]);
    if (years.length) stages.push({ title, years });
  }
  if (!stages.length) throw new Error('年历目录.md 中找不到各阶段年历表。');
  return stages;
}

export function sidebarForStages(markdown, stages, calendars = new Map()) {
  const lines = markdown.split(/\r?\n/);
  const head = lines.indexOf('- **逐年记录**');
  if (head === -1) throw new Error('侧栏中没有逐年记录。');
  const next = lines.findIndex((line, i) => i > head && line.startsWith('- '));
  const end = next < 0 ? lines.length : next;
  // A year with just a diary gets a group once its own calendar exists.
  // Keep existing year groups (including monthly summaries) exactly as they are.
  const existing = lines.slice(head + 1, end).flatMap(line => {
    const year = line.match(/^  - \[.+\]\(\/docs\/idea\/(\d{4})年的只言片语\.md\)$/)?.[1];
    if (!calendars.has(year)) return [line];
    return ['  - ' + year + ' 年', '    - [年历](' + href(calendars.get(year)) + ')',
      '    - [只言片语](' + href(year + '年的只言片语.md') + ')', ''];
  });
  const groups = [];
  for (const { title, years } of stages.toReversed()) {
    groups.push('  - ' + title);
    for (const y of years.toReversed()) {
      groups.push('    - [' + y + ' 年历](' + href(y + '年历及月总结.md') + ')');
      const diary = existing.findIndex(line => line.endsWith('](' + href(y + '年的只言片语.md') + ')'));
      if (diary !== -1) groups.push('    ' + existing.splice(diary, 1)[0].trim());
    }
    groups.push('');
  }
  return [
    ...lines.slice(0, head + 1), '', '  - [各阶段年历](' + href(overview) + ')',
    existing.join('\n').trimEnd(), '', ...groups, '  - [未定年照片](' + href(album) + ')', '',
    ...lines.slice(end)
  ].join('\n');
}

export function localMarkdown(md) {
  // A browser cannot follow file:// URLs from HTTP. Only serve the referenced previews.
  return md.replace(/\[(!\[[^\]]*\]\(\.\/photos\/\d+\.jpg\))\]\(file:\/\/[^)\n]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\(file:\/\/[^)\n]+\)/g, '$1')
    .replace(/\(\.\/photos\/(\d+)\.jpg\)/g, '(../../yearbook-photos/$1.jpg)')
    .replace(/\((年历目录|未定年照片|\d{4}年历及月总结)\.md(#[^)]*)?\)/g,
      // Docsify prefixes numeric headings with an underscore, unlike local Markdown readers.
      (_, name, anchor = '') => '(' + href(name === '年历目录' ? overview : name + '.md') +
        anchor.replace(/^#(?=\d)/, '#_') + ')')
    .replaceAll('点图打开本地原件。', '点图可放大。')
    .replace('点图打开原件', '点图可放大')
    .replace(/^(## (.+))\n\n### \2\n/gm, '$1\n');
}

// The index can also point to existing Markdown calendars under docs/idea.
// Resolve only matching year filenames. Never serve a path supplied by the index.
function calendarTable(index, dir, idea, calendars) {
  return stageTable(index).replace(/\[(\d{4})\]\(([^)\n]+)\)/g, (link, year, target) => {
    const name = path.basename(target);
    if (name !== year + '年历.md' && name !== year + '年历及月总结.md') return link;
    if (path.resolve(dir, target) !== path.join(idea, name)) return link;
    calendars.set(year, name);
    return '[' + year + '](' + href(name) + ')';
  });
}

function calendarPreview(source, idea, dir) {
  // Standalone Markdown uses relative paths to local originals. HTTP gets
  // thumbnails only, using the same allowlist as the earlier calendars.
  const base = path.relative(idea, dir).split(path.sep).join('/');
  return localMarkdown(source
    .replaceAll('](' + base + '/', '](./')
    .replaceAll('](./年历目录.md)', '](年历目录.md)')
    .replace(/\[(\d{4} 年的只言片语)\]\((\d{4}年的只言片语\.md)\)/g, '[$1](/docs/idea/$2)')
    .replace(/\[(!\[[^\]]*\]\(\.\/photos\/\d+\.jpg\))\]\((?:\.\.\/)+照片资料\/[^)\n]+\)/g, '$1')
    .replace(/(?:<br>|　)?\[[^\]\n]*\]\((?:\.\.\/)+照片资料\/[^)\n]+\)/g, ''));
}

export async function openYearbooks(root) {
  const location = await readFile(path.join(root, '.yearbooks.local'), 'utf8')
    .catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (!location?.trim()) return null;

  const dir = await realpath(location.trim());
  const read = name => readFile(path.join(dir, name), 'utf8');
  const index = await read('年历目录.md');
  const stages = readStages(index);
  const names = stages.flatMap(s => s.years.map(y => y + '年历及月总结.md'));
  const idea = path.join(await realpath(root), 'docs', 'idea');
  const calendars = new Map();
  const table = calendarTable(index, dir, idea, calendars);
  const overviewMd = '# 成长年历 <!-- {docsify-ignore-all} -->\n\n## 各阶段年历\n\n' + table +
    '\n\n[未定年照片](未定年照片.md)\n\n> 〔推〕表示推算的日期或学段。照片仅在本机预览。\n';
  const pages = new Map([[href(overview), localMarkdown(overviewMd)]]);
  for (const name of [...names, album]) pages.set(href(name), localMarkdown(await read(name)));
  for (const name of calendars.values()) {
    const source = await readFile(path.join(idea, name), 'utf8');
    pages.set(href(name), calendarPreview(source, idea, dir));
  }
  const qzoneFiles = await attachQzone(root, dir, pages);
  const photos = new Set(Array.from(pages.values()).flatMap(md =>
    Array.from(md.matchAll(/\/yearbook-photos\/(\d+\.jpg)/g), m => '/yearbook-photos/' + m[1])));
  const extra = Array.from(pages, ([route, md]) => ({
    ...markdownEntry(route.slice(1), md), category: '成长记录'
  }));

  return async pathname => {
    if (pathname === '/' || pathname === '/index.html') {
      const html = await readFile(path.join(root, 'index.html'), 'utf8');
      return {
        text: html.replace('<html ', '<html data-compact-sidebar ')
          .replace('</head>', '<link rel="stylesheet" href="./assets/css/local-yearbooks.css">' +
            '<script defer src="./assets/js/local-yearbooks.js"></script></head>'),
        type: '.html'
      };
    }
    if (pages.has(pathname)) return { text: pages.get(pathname) };
    if (pathname === '/_sidebar.md') {
      return { text: sidebarForStages(await readFile(path.join(root, '_sidebar.md'), 'utf8'), stages, calendars) };
    }
    if (pathname === '/assets/data/ideas-data.json') {
      const data = JSON.parse(await readFile(path.join(root, pathname), 'utf8'));
      const all = data.entries.filter(entry => !pages.has('/' + entry.file)).concat(extra);
      all.sort((a, b) => (b.year || 0) - (a.year || 0));
      return { text: JSON.stringify(createDataset(all)) };
    }
    if (qzoneFiles.has(pathname)) return { file: qzoneFiles.get(pathname) };
    if (photos.has(pathname)) {
      const file = await realpath(path.join(dir, 'photos', path.basename(pathname)));
      if (path.dirname(file) === path.join(dir, 'photos')) return { file };
    }
    return null;
  };
}
