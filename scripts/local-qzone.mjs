// Opt-in, private source under .yearbooks.local. Nothing here is imported by the public build.
import {readFile, realpath} from 'node:fs/promises';
import path from 'node:path';

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const assetRoute = '/yearbook-qzone/';
const anchor = item => 'qz-' + item.date.slice(0, 10);
const extensions = new Set(['.png', '.jpg', '.gif', '.mp4']);

function renderItem(item, first, link, emoji) {
  const [date, time] = item.date.split(' ');
  const day = Number(date.slice(-2));
  const body = escape(item.text).replace(/\r?\n/g, '<br>').replace(/\[表情(\d+)\]/g, (tag, n) => {
    const src = link(emoji[n]);
    return src ? '<img class="qz-face" data-no-zoom src="' + src + '" alt="' + tag + '">' : tag;
  });
  const image = link(item.image), video = link(item.video), poster = link(item.poster);
  const id = first ? ' id="' + anchor(item) + '"' : '';
  const text = '<div class="qz-text">' + body + '</div>';
  const blog = item.kind === '日志';
  const content = blog ? '<details><summary><span class="qz-title">' + escape(item.title) +
    '</span></summary>' + text + '</details>' : text;
  const media = (image ? '<img class="qz-photo" src="' + image + '" alt="说说配图">' : '') +
    (video ? '<video controls playsinline preload="none" src="' + video + '"' +
      (poster ? ' poster="' + poster + '"' : '') + '></video>' : '');
  return '<div class="qz-post" data-date="' + item.date + '" data-kind="' + item.kind + '"' + id + '>' +
    '<time datetime="' + date + 'T' + time + '+08:00" title="' + item.date + '">' + day + ' 日' +
    '<span>' + time.slice(0,5) + '</span></time><div class="qz-main"><div class="qz-meta">' +
    item.kind + (item.recovered ? '<small title="从历史互动中找回，原文可能不完整">找回</small>' : '') +
    '</div>' + content + media + '</div></div>';
}

export function withQzone(md, route, entries, link = () => '', emoji = {}) {
  const months = new Map();
  for (const entry of entries.toSorted((a, b) => a.date.localeCompare(b.date))) {
    const month = Number(entry.date.slice(5, 7)), day = Number(entry.date.slice(8, 10));
    if (!months.has(month)) months.set(month, new Map());
    const days = months.get(month);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(entry);
  }
  const lines = md.split('\n');
  for (const [month, days] of months) {
    const head = lines.findIndex(line => line.match(/^##\s+(\d+)\s*月\s*$/)?.[1] === String(month));
    let i = head + 1;
    while (i < lines.length && !/^## /.test(lines[i]) && !/^\|\s*周一\s*\|/.test(lines[i])) i++;
    if (head < 0 || !/^\|\s*周一/.test(lines[i])) throw new Error(route + ' 缺少 ' + month + ' 月的日历表');
    const marked = new Set();
    for (i += 2; i < lines.length && lines[i].startsWith('|'); i++) {
      lines[i] = lines[i].split('|').map(cell => {
        const day = Number(cell.match(/^\s*(\d{1,2})(?=\s*<br|\s*$)/i)?.[1]);
        const entries = days.get(day);
        if (!entries) return cell;
        marked.add(day);
        const label = [...new Set(entries.map(e => e.kind))].join(' · ');
        const tag = label + (entries.length > 1 && !label.includes(' · ') ? ' ×' + entries.length : '');
        const href = '#' + route.slice(0, -3) + '?id=' + anchor(entries[0]);
        return cell.trimEnd().replace(/(<br>\s*)+$/, '') + '<br><a class="qz-jump" href="' + href +
          '" aria-label="查看' + month + '月' + day + '日的' + label + '">' + tag + '</a> ';
      }).join('|');
    }
    if (marked.size !== days.size) throw new Error(route + ' 日历未覆盖 ' + month + ' 月的全部记录');
    const posts = Array.from(days.values()).flatMap(items => items.map((e, j) => renderItem(e, j === 0, link, emoji)));
    lines.splice(i, 0, '', '<div class="qz-month">QQ 空间</div>', '', posts.join('\n\n'), '');
  }
  return lines.join('\n');
}

export async function attachQzone(root, dir, pages) {
  const data = await readFile(path.join(dir, 'QQ空间', '年历记录.json'), 'utf8')
    .catch(error => { if (error.code !== 'ENOENT') throw error; });
  const files = new Map();
  if (!data) return files;
  const {entries, mediaRoot, assets = {}, emoji = {}} = JSON.parse(data);
  const byYear = new Map();
  for (const item of entries) {
    if (!['说说','日志'].includes(item.kind)) continue;
    if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(item.date)) throw new Error('QQ 空间日期格式有误');
    const year = item.date.slice(0,4);
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push(item);
  }
  // Only explicitly referenced media may be served, never the source archive or its directory.
  const allowed = new Set();
  const link = key => {
    if (!key || !Object.hasOwn(assets, key) || !/^[a-z0-9-]+\.(png|gif|jpg|mp4)$/.test(key)) return '';
    allowed.add(key);
    return assetRoute + key;
  };
  for (const [year, items] of byYear) {
    const local = '/docs/idea/' + year + '年历及月总结.md';
    const route = pages.has(local) ? local : '/docs/idea/' + year + '年历.md';
    const source = pages.get(route) ?? await readFile(path.join(root, route), 'utf8');
    pages.set(route, withQzone(source, route, items, link, emoji));
  }
  if (allowed.size) {
    const base = await realpath(mediaRoot);
    for (const key of allowed) {
      const file = await realpath(path.resolve(base, assets[key]));
      const ext = path.extname(file);
      if (!file.startsWith(base + path.sep) || !extensions.has(ext) || ext !== path.extname(key)) {
        throw new Error('QQ 空间附件路径有误');
      }
      files.set(assetRoute + key, file);
    }
  }
  return files;
}
