(function () {
  'use strict';

  var pendingTimers = new WeakMap();
  var nodeOwners = new WeakMap();
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function currentRoute() {
    return (window.location.hash || '#/').split('?')[0];
  }

  function isFoldablePage() {
    return /^#\/docs\/(?:idea|letter|think)\//.test(currentRoute());
  }

  function sectionTitle(heading) {
    var clone = heading.cloneNode(true);
    clone.querySelectorAll('button').forEach(function (button) { button.remove(); });
    return (clone.textContent || '本节').trim();
  }

  function headingLevel(heading) {
    return /^H[1-6]$/.test(heading.tagName) ? Number(heading.tagName.slice(1)) : 0;
  }

  function sectionNodes(heading) {
    var nodes = [];
    var level = headingLevel(heading);
    var current = heading.nextElementSibling;
    while (current) {
      var currentLevel = headingLevel(current);
      if (currentLevel && currentLevel <= level) break;
      if (current.classList.contains('docsify-pagination-container') || current.classList.contains('pagination-item')) break;
      nodes.push(current);
      current = current.nextElementSibling;
    }
    return nodes;
  }

  function stateKey(heading, index) {
    return 'doc-ideas:fold:' + currentRoute() + ':' + (heading.id || index);
  }

  function savedCollapsed(key) {
    try { return window.sessionStorage.getItem(key) === '1'; }
    catch (error) { return false; }
  }

  function saveCollapsed(key, collapsed) {
    try { window.sessionStorage.setItem(key, collapsed ? '1' : '0'); }
    catch (error) { /* Folding still works without storage. */ }
  }

  function updateLabel(button, title, collapsed) {
    var action = collapsed ? '展开' : '折叠';
    button.setAttribute('aria-expanded', String(!collapsed));
    button.setAttribute('aria-label', action + '“' + title + '”');
    button.setAttribute('title', action + '本节');
  }

  function isNodeCollapsed(node) {
    var owners = nodeOwners.get(node);
    return owners && Array.from(owners).some(function (heading) {
      return heading.classList.contains('is-section-collapsed');
    });
  }

  function updateNode(node, animate) {
    // A node may belong to H2, H3 and H4 simultaneously. Cancel animation per
    // node so an older parent/child transition cannot overwrite the new state.
    var timer = pendingTimers.get(node);
    if (timer) window.clearTimeout(timer);
    pendingTimers.delete(node);
    node.classList.remove('is-fold-entering', 'is-fold-leaving');

    if (isNodeCollapsed(node)) {
      if (!animate || reduceMotion || node.hidden) {
        node.hidden = true;
        return;
      }
      node.classList.add('is-fold-leaving');
      timer = window.setTimeout(function () {
        node.hidden = Boolean(isNodeCollapsed(node));
        node.classList.remove('is-fold-leaving');
        pendingTimers.delete(node);
      }, 150);
      pendingTimers.set(node, timer);
      return;
    }

    var wasHidden = node.hidden;
    node.hidden = false;
    if (animate && !reduceMotion && wasHidden) {
      node.classList.add('is-fold-entering');
      window.requestAnimationFrame(function () {
        node.classList.remove('is-fold-entering');
      });
    }
  }

  function setCollapsed(heading, button, nodes, collapsed, options) {
    heading.classList.toggle('is-section-collapsed', collapsed);
    updateLabel(button, sectionTitle(heading), collapsed);
    // Persist only H2 preferences. Individual diary entries start expanded.
    if (options && options.persist && heading.tagName === 'H2') saveCollapsed(button.dataset.foldKey, collapsed);
    nodes.forEach(function (node) { updateNode(node, options && options.animate); });
  }

  function mountHeading(heading, index) {
    if (heading.querySelector('.section-fold-toggle')) return;
    var nodes = sectionNodes(heading);
    if (!nodes.length) return;
    nodes.forEach(function (node) {
      node.classList.add('section-fold-item');
      var owners = nodeOwners.get(node);
      if (!owners) { owners = new Set(); nodeOwners.set(node, owners); }
      owners.add(heading);
    });

    var key = stateKey(heading, index);
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'section-fold-toggle' + (heading.tagName === 'H2' ? '' : ' section-fold-toggle-compact');
    button.dataset.foldKey = key;
    button.innerHTML = '<span aria-hidden="true"></span>';
    heading.classList.add('has-section-fold');
    heading.insertBefore(button, heading.firstChild);

    setCollapsed(heading, button, nodes, heading.tagName === 'H2' && savedCollapsed(key), { animate: false, persist: false });
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      var collapsed = button.getAttribute('aria-expanded') === 'true';
      setCollapsed(heading, button, nodes, collapsed, { animate: true, persist: true });
    });
  }

  function revealTarget(article, target, options) {
    if (!target || !article.contains(target)) return;
    while (target.parentElement && target.parentElement !== article) target = target.parentElement;
    var current = target;
    var level = 7;
    while (current && current !== article) {
      var currentLevel = headingLevel(current);
      if (currentLevel && currentLevel < level) {
        level = currentLevel;
        var button = current.querySelector('.section-fold-toggle');
        if (button && button.getAttribute('aria-expanded') === 'false') {
          setCollapsed(current, button, sectionNodes(current), false, options);
        }
        if (level === 1) return;
      }
      current = current.previousElementSibling;
    }
  }

  function revealCurrentAnchor(article) {
    var query = (window.location.hash || '').split('?')[1] || '';
    var anchor = new URLSearchParams(query).get('id');
    if (!anchor) return;
    try { anchor = decodeURIComponent(anchor); } catch (error) { /* Keep the original anchor. */ }
    var target = document.getElementById(anchor);
    if (!target || !article.contains(target)) return;
    revealTarget(article, target, { animate: true, persist: true });
    window.setTimeout(function () {
      var previousBehavior = document.documentElement.style.scrollBehavior;
      document.documentElement.style.scrollBehavior = 'auto';
      target.scrollIntoView({ block: 'start' });
      document.documentElement.style.scrollBehavior = previousBehavior;
    }, 180);
  }

  function mount() {
    if (!isFoldablePage()) return;
    var article = document.querySelector('.markdown-section');
    if (!article) return;
    Array.from(article.children).filter(function (element) { return /^(?:H2|H3|H4)$/.test(element.tagName); }).forEach(mountHeading);
    window.setTimeout(function () { revealCurrentAnchor(article); }, 0);
  }

  // A second calendar click on the same date does not fire hashchange.
  window.DocIdeasSectionFold = {
    reveal: function (article, target) {
      revealTarget(article, target, { animate: false, persist: true });
    }
  };
  document.addEventListener('doc-ideas:rendered', mount);
  window.addEventListener('hashchange', function () { window.setTimeout(mount, 60); });
  document.addEventListener('DOMContentLoaded', mount);
}());
