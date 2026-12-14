import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { localMarkdown, openYearbooks, readStages, sidebarForStages } from '../scripts/local-yearbooks.mjs';

const index = [
  '# 目录', '', '## 各阶段年历', '',
  '| 成长阶段 | 年份 |', '| --- | --- |',
  '| **上篇** | [2001](2001年历及月总结.md) · [2002](2002年历及月总结.md) |',
  '| **下篇** | [2003](2003年历及月总结.md) |',
  '', '## 其他', '', '| **另一个表格** | [2004](2004年历及月总结.md) |'
].join('\n');

test('yearbook groups are reversed only in the sidebar and keep each existing diary once', () => {
  const stages = readStages(index);
  const sidebar = sidebarForStages([
    '- **逐年记录**', '', '  - [2005 年的只言片语](/docs/idea/2005年的只言片语.md)',
    '  - [2003 年的只言片语](/docs/idea/2003年的只言片语.md)', '', '- **关于**'
  ].join('\n'), stages);
  assert.deepEqual(stages, [{title: '上篇', years: ['2001', '2002']}, {title: '下篇', years: ['2003']}]);
  assert.match(sidebar, /逐年记录.*各阶段年历.*2005 年的只言片语.*下篇.*2003 年历.*2003 年的只言片语.*上篇.*2002 年历.*2001 年历.*未定年照片.*关于/s);
  assert.equal(sidebar.match(/2003年的只言片语.md/g).length, 1);
  assert.doesNotMatch(sidebar, /2004/);
});

test('only configured previews can serve yearbooks and referenced images, without changing the public index', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'doc-ideas-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(await openYearbooks(root), null);
  const dir = path.join(root, 'collection');
  await mkdir(path.join(dir, 'photos'), { recursive: true });
  await mkdir(path.join(root, 'assets/data'), { recursive: true });
  const publicIndex = path.join(root, 'assets/data/ideas-data.json');
  await writeFile(publicIndex, '{"entries":[]}');
  await writeFile(path.join(root, '.yearbooks.local'), dir);
  await writeFile(path.join(dir, '年历目录.md'), index);
  await writeFile(path.join(dir, '未定年照片.md'), '# 相册');
  for (const year of [2001, 2002, 2003]) {
    await writeFile(path.join(dir, year + '年历及月总结.md'),
      '# ' + year + '年历\n\n[年历目录](年历目录.md)\n\n[![回忆](./photos/7.jpg)](file:///private/original.heic)');
  }
  const picture = path.join(dir, 'photos/7.jpg');
  await writeFile(picture, 'preview');
  await writeFile(path.join(dir, 'photos/8.jpg'), 'not linked');
  const serve = await openYearbooks(root);
  const contents = (await serve('/docs/idea/各阶段年历.md')).text;
  assert.match(contents, /## 各阶段年历\n\n\| 成长阶段/);
  assert.doesNotMatch(contents, /其他/);
  const md = (await serve('/docs/idea/2003年历及月总结.md')).text;
  assert.doesNotMatch(md, /file:|private/);
  assert.ok(md.includes('(/docs/idea/各阶段年历.md)'));
  const src = md.match(/!\[回忆\]\(([^)]+)\)/)[1];
  const resolved = new URL(src, 'http://localhost/docs/idea/').pathname;
  assert.equal((await serve(resolved)).file, await realpath(picture));
  assert.equal(await serve('/yearbook-photos/8.jpg'), null);
  const data = (await serve('/assets/data/ideas-data.json')).text;
  assert.equal(JSON.parse(data).summary.entries, 5);
  assert.doesNotMatch(data, /file:|private/);
  assert.equal(await readFile(publicIndex, 'utf8'), '{"entries":[]}');
});

test('local month links target the Docsify heading without changing text anchors', () => {
  assert.equal(localMarkdown('[开学](2001年历及月总结.md#9-月) · [相册](未定年照片.md#旧照)'),
    '[开学](/docs/idea/2001年历及月总结.md#_9-月) · [相册](/docs/idea/未定年照片.md#旧照)');
});

test('local calendars keep their own route, diary, private thumbnails and original calendar text', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'doc-ideas-lookup-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const dir = path.join(root, 'private'), idea = path.join(root, 'docs', 'idea');
  await mkdir(path.join(dir, 'photos'), {recursive:true});
  await mkdir(idea, {recursive:true});
  await writeFile(path.join(root, '.yearbooks.local'), dir);
  const table = index.replace('## 其他', '| **近年** | [2004](../docs/idea/2004年历.md) |\n\n## 其他');
  await writeFile(path.join(dir, '年历目录.md'), table);
  for (const name of ['2001年历及月总结','2002年历及月总结','2003年历及月总结','未定年照片']) {
    await writeFile(path.join(dir, name + '.md'), '# ' + name);
  }
  await writeFile(path.join(root, '_sidebar.md'),
    '- **逐年记录**\n\n  - [2004 年的只言片语](/docs/idea/2004年的只言片语.md)\n');
  const photo = path.join(dir, 'photos/2004011.jpg');
  await writeFile(photo, 'local');
  const md = '# 2004年历\n\n[各阶段年历](../../private/年历目录.md)\n\n' +
    '原文\n\n[![露营](../../private/photos/2004011.jpg)](../../照片资料/原片.jpg)　[视频](../../照片资料/片段.mov)';
  await writeFile(path.join(idea, '2004年历.md'), md);
  const serve = await openYearbooks(root);
  const body = (await serve('/docs/idea/2004年历.md')).text;
  assert.match(body, /原文/);
  assert.match(body, /!\[露营\]\(\.\.\/\.\.\/yearbook-photos\/2004011.jpg\)/);
  assert.doesNotMatch(body, /照片资料|原片|片段|private/);
  assert.equal((await serve('/yearbook-photos/2004011.jpg')).file, await realpath(photo));
  const sidebar = (await serve('/_sidebar.md')).text;
  assert.equal(sidebar.match(/2004年历.md/g).length, 1);
  assert.equal(sidebar.match(/2004年的只言片语.md/g).length, 1);
  assert.match((await serve('/docs/idea/各阶段年历.md')).text, /\[2004\]\(\/docs\/idea\/2004年历.md\)/);
  assert.equal(await readFile(path.join(idea,'2004年历.md'),'utf8'), md);
});
