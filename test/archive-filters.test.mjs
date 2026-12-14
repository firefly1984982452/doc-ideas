import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

test('archive follows hash-only navigation without stale favorite listeners rewriting the route', async () => {
  const source = await readFile(new URL('../assets/js/ideas.js', import.meta.url), 'utf8');
  const entries = [2023, 2024].map(year => ({ year, title: '记录' + year, route: '/docs/' + year }));
  const dataset = { entries, years: entries, categories: [], summary: { entries: entries.length } };
  const node = () => Object.assign(new EventTarget(), {
    dataset: {}, setAttribute(key, value) { this[key] = value; }, querySelector() { return null; }
  });
  const document = new EventTarget();
  const elements = { 'favorite-idea': node(), 'copy-idea-link': node(), 'idea-tools': node() };
  document.getElementById = id => elements[id] || null;
  document.querySelectorAll = () => [];
  const window = new EventTarget();
  window.location = { hash: '#/docs/archive?year=2023' };
  window.history = { replaceState(_, title, hash) { window.location.hash = hash; } };
  window.DocIdeasResources = { json: async () => dataset };
  const storage = new Map();
  window.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  vm.runInNewContext(source, { window, document, URLSearchParams, CustomEvent: Event });
  const changes = [];
  document.addEventListener('doc-ideas:archive-filter', () => changes.push(window.location.hash));

  async function mount() {
    const fields = { 'input[type="search"]': node(), select: node(), '.archive-list': node(),
      '.archive-summary': node(), '[data-favorites-only]': node() };
    elements['ideas-archive'] = { querySelector: key => fields[key], querySelectorAll: () => [] };
    document.dispatchEvent(new Event('doc-ideas:rendered'));
    await new Promise(resolve => setImmediate(resolve));
    return { select: fields.select, list: fields['.archive-list'], favorites: fields['[data-favorites-only]'] };
  }
  function navigate(hash) {
    window.location.hash = hash;
    window.dispatchEvent(new Event('hashchange'));
  }

  const first = await mount();
  assert.match(first.list.innerHTML, /记录2023/);
  navigate('#/docs/archive?year=2024');
  assert.equal(first.select.value, '2024');
  assert.match(first.list.innerHTML, /记录2024/);
  assert.doesNotMatch(first.list.innerHTML, /记录2023/);
  navigate('#/docs/archive');
  assert.equal(first.select.value, '全部');
  assert.match(first.list.innerHTML, /记录2023.*记录2024/);
  navigate('#/docs/archive.md?year=2023');
  assert.equal(first.select.value, '2023');

  const next = await mount();
  next.select.value = '2024';
  next.select.dispatchEvent(new Event('change'));
  next.list.closest = () => ({ dataset: { favoriteRoute: '/docs/2024' } });
  next.list.dispatchEvent(new Event('click'));
  next.favorites.dispatchEvent(new Event('click'));
  assert.match(next.list.innerHTML, /取消收藏《记录2024》/);
  assert.deepEqual(changes, ['#/docs/archive.md?year=2024', '#/docs/archive.md?year=2024&favorites=1']);
  navigate('#/docs/2026');
  document.dispatchEvent(new Event('doc-ideas:favorites-changed'));
  assert.equal(window.location.hash, '#/docs/2026');
});
