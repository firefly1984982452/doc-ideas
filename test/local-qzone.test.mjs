import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { attachQzone, withQzone } from '../scripts/local-qzone.mjs';

const month = '## 4 月\n\n**月记**　保留\n\n| 周一 | 周二 | 周三 | 周四 | 周五 | 周六 | 周日 |\n| --- | --- | --- | --- | --- | --- | --- |\n| 1 | 2<br>旧事 | 3 | 4 | 5 | 6 | 7 |\n\n## 5 月\n';
const blog = {kind:'日志', date:'2002-04-02 12:00:00', title:'春天 & 夏天', text:'第一行\n第二行'};
const post = {kind:'说说', date:'2002-04-02 10:15:09', text:'<em>保留原文</em> [表情1]', recovered:true};

test('a day with two entries has one jump and keeps the previous text, date and time order', () => {
  const route = '/docs/idea/2002年历及月总结.md';
  const md = withQzone(month, route, [blog, post]);
  assert.match(md, /2<br>旧事<br><a class="qz-jump"/);
  assert.equal(md.match(/class="qz-jump"/g).length, 1);
  assert.equal(md.match(/ id="qz-2002-04-02"/g).length, 1);
  assert.ok(md.includes('href="#/docs/idea/2002年历及月总结?id=qz-2002-04-02"'));
  assert.ok(md.indexOf(post.date) < md.indexOf(blog.date));
  assert.ok(md.includes('&lt;em&gt;保留原文&lt;/em&gt;'));
  assert.match(md, /<details>.*春天 &amp; 夏天.*第一行<br>第二行.*<\/details>/);
  assert.ok(md.includes('**月记**　保留'));
  assert.ok(md.indexOf(blog.date) < md.indexOf('## 5 月'));
});

test('only original entries and their media are added on local routes, including public-year overlays', async t => {
  const root = await mkdtemp(path.join(tmpdir(),'local-qq-'));
  t.after(() => rm(root,{force:true,recursive:true}));
  const local = path.join(root,'private'), folder = path.join(local,'QQ空间');
  const route = '/docs/idea/2002年历.md', original = path.join(root, route);
  await mkdir(folder,{recursive:true});
  await mkdir(path.dirname(original),{recursive:true});
  const md = month.replace('4 月','4月');
  await writeFile(original,md);
  await writeFile(path.join(local,'face.png'),'thumb');
  await writeFile(path.join(folder,'年历记录.json'),JSON.stringify({
    entries:[{...post,comments:['comment-secret'],likes:['like-secret'],events:['event-secret']},
      {date:'2002-04-01 09:00:00',kind:'留言',text:'board-secret',image:'extra.jpg'}],
    emoji:{1:'face.png'}, mediaRoot:local, assets:{'face.png':'face.png','extra.jpg':'blocked.jpg'}
  }));
  const pages = new Map();
  const files = await attachQzone(root,local,pages);
  assert.equal(pages.size,1);
  assert.doesNotMatch(pages.get(route),/secret|extra.jpg|file:|\/private\//);
  assert.match(pages.get(route),/src="\/yearbook-qzone\/face.png"/);
  assert.equal(files.size,1);
  assert.equal(files.get('/yearbook-qzone/face.png'), await realpath(path.join(local,'face.png')));
  assert.equal(await readFile(original,'utf8'),md);
});
