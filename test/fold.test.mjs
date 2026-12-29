import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../assets/js/section-fold.js', import.meta.url), 'utf8');

function element(tagName, id) {
  const classes = new Set();
  const attrs = new Map();
  return {
    tagName, id, hidden: false, dataset: {},
    classList: {
      add: name => classes.add(name),
      remove: (...names) => names.forEach(name => classes.delete(name)),
      contains: name => classes.has(name),
      toggle: (name, on) => on ? classes.add(name) : classes.delete(name)
    },
    cloneNode() { return { textContent: id, querySelectorAll: () => [] }; },
    querySelector(selector) { return selector === '.section-fold-toggle' ? this.button : null; },
    insertBefore(button) { this.button = button; },
    setAttribute(name, value) { attrs.set(name, String(value)); },
    getAttribute(name) { return attrs.get(name); },
    addEventListener(type, fn) { this['on' + type] = fn; },
    click() { this.onclick({ preventDefault() {}, stopPropagation() {} }); },
    scrollIntoView() { this.scrolled = true; }
  };
}

function fixture() {
  const month = element('H2', '12月');
  const day = element('H3', '29日');
  const topic = element('H4', '阅读');
  const text = element('P', '笔记');
  const sibling = element('H3', '28日');
  const other = element('P', '日记');
  const footer = element('DIV', '翻页');
  footer.classList.add('docsify-pagination-container');
  const children = [month, day, topic, text, sibling, other, footer];
  const article = { children, contains: node => children.includes(node) };
  children.forEach((node, i) => {
    node.parentElement = article;
    node.previousElementSibling = children[i - 1];
    node.nextElementSibling = children[i + 1];
  });
  const document = {
    ...element('DOCUMENT'), documentElement: { style: {} },
    createElement: element,
    getElementById: id => children.find(node => node.id === id),
    querySelector: selector => selector === '.markdown-section' ? article : null
  };
  const window = {
    location: { hash: '#/docs/idea/2026年的只言片语' },
    matchMedia: () => ({ matches: true }),
    addEventListener(type, fn) { this['on' + type] = fn; },
    setTimeout: fn => fn()
  };
  vm.runInNewContext(source, { document, window, URLSearchParams });
  document['ondoc-ideas:rendered']();
  return { window, month, day, topic, text, sibling, other, footer };
}

test('opening a parent preserves nested folds and leaves pagination visible', () => {
  const { month, day, topic, text, sibling, other, footer } = fixture();
  topic.button.click();
  assert.ok(text.hidden && !topic.hidden && !other.hidden);
  day.button.click();
  assert.ok(topic.hidden && !sibling.hidden);
  month.button.click();
  assert.ok(day.hidden && sibling.hidden && other.hidden && !footer.hidden);
  month.button.click();
  assert.ok(!day.hidden && topic.hidden && !other.hidden);
  day.button.click();
  assert.ok(!topic.hidden && text.hidden);
  topic.button.click();
  assert.equal(text.hidden, false);
});

test('an encoded anchor reveals the heading and its parents without opening siblings', () => {
  const { window, month, day, topic, text, sibling, other } = fixture();
  for (const heading of [topic, sibling, day, month]) heading.button.click();
  window.location.hash += '?id=' + encodeURIComponent(topic.id);
  window.onhashchange();
  for (const heading of [month, day, topic]) {
    assert.equal(heading.button.getAttribute('aria-expanded'), 'true');
  }
  assert.ok(topic.scrolled && !topic.hidden && !text.hidden);
  assert.equal(other.hidden, true);
});
