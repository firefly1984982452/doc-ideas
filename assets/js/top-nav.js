(function () {
  'use strict';

  const toggle = document.getElementById('top-menu-toggle');
  const compact = window.matchMedia('(max-width: 920px)');
  let nav;
  let openItem;
  let closeTimer;
  let years;

  // Use the index served to this visitor. Local yearbooks are absent on the public site.
  function yearMenus(data) {
    const entries = data.entries.slice().sort((a, b) => b.year - a.year);
    function annual(pattern) {
      return entries.filter(entry => pattern.test(entry.file))
        .map(entry => [String(entry.year), window.DocIdeas.entryHref(entry)]);
    }
    const calendars = annual(/^docs\/idea\/\d{4}年历(?:及月总结)?\.md$/);
    const overview = entries.find(entry => entry.file === 'docs/idea/各阶段年历.md');
    const album = entries.find(entry => entry.file === 'docs/idea/未定年照片.md');
    if (overview) calendars.unshift(['各阶段年历', window.DocIdeas.entryHref(overview)]);
    if (album) calendars.push(['未定年照片', window.DocIdeas.entryHref(album)]);
    return new Map([
      ['只言片语', annual(/^docs\/idea\/\d{4}年的只言片语\.md$/)],
      ['成长年历', calendars],
      ['年度归档', data.years.slice().reverse().map(({year}) => [String(year), '#/docs/archive?year=' + year])]
    ]);
  }

  function menuList(rows) {
    const list = document.createElement('ul');
    rows.forEach(([label, href]) => {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = label;
      const row = document.createElement('li');
      row.append(link);
      list.append(row);
    });
    return list;
  }

  function highlight() {
    if (!nav) return;
    const route = window.DocIdeas.normalizeRoute(location.hash);
    const year = new URLSearchParams(location.hash.split('?')[1]).get('year');
    nav.querySelectorAll('a').forEach(link => {
      const matches = window.DocIdeas.normalizeRoute(link.hash) === route &&
        (route !== '/docs/archive' || year === new URLSearchParams(link.hash.split('?')[1]).get('year'));
      if (matches) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    nav.querySelectorAll('.nav-group').forEach(item => {
      item.classList.toggle('is-current', !!item.querySelector('a[aria-current]'));
    });
  }

  function expand(item) {
    clearTimeout(closeTimer);
    if (openItem === item) return;
    if (openItem) {
      openItem.querySelector('button').setAttribute('aria-expanded', 'false');
      openItem.querySelector('ul').hidden = true;
    }
    openItem = item;
    if (!item) return;
    item.querySelector('button').setAttribute('aria-expanded', 'true');
    const panel = item.querySelector('ul');
    panel.hidden = false;
    if (!compact.matches) {
      const active = panel.querySelector('[aria-current]');
      panel.scrollTop = active ? active.offsetTop - (panel.clientHeight - active.offsetHeight) / 2 : 0;
    }
  }

  function close() {
    expand(null);
    toggle.setAttribute('aria-expanded', 'false');
    nav?.classList.remove('menu-open');
  }

  function bindGroup(item, link, panel, i) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = link.textContent;
    panel.id = 'top-group-' + i;
    panel.hidden = true;
    button.setAttribute('aria-controls', panel.id);
    button.setAttribute('aria-expanded', 'false');
    item.classList.add('nav-group');
    link.replaceWith(button);
    item.addEventListener('pointerenter', event => {
      if (!compact.matches && event.pointerType === 'mouse') expand(item);
    });
    item.addEventListener('pointerleave', event => {
      if (compact.matches || event.pointerType !== 'mouse') return;
      closeTimer = setTimeout(() => {
        if (openItem === item && !panel.contains(document.activeElement)) expand(null);
      }, 120);
    });
    button.addEventListener('click', event => {
      // A mouse click following hover should leave the choices visible.
      const hoverClick = !compact.matches && event.pointerType === 'mouse' && button.matches(':hover');
      expand(openItem === item && !hoverClick ? null : item);
    });
    item.addEventListener('keydown', event => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      expand(item);
      const links = Array.from(panel.querySelectorAll('a'));
      const pos = links.indexOf(event.target);
      let next = pos + (event.key === 'ArrowDown' ? 1 : -1);
      if (event.key === 'Home' || (pos < 0 && event.key === 'ArrowDown')) next = 0;
      if (event.key === 'End' || (pos < 0 && event.key === 'ArrowUp')) next = links.length - 1;
      links[(next + links.length) % links.length].focus();
    });
  }

  function render() {
    const list = nav.querySelector(':scope > ul');
    if (!list) return;
    list.id = 'top-menu';
    Array.from(list.children).forEach((item, i) => {
      const link = item.querySelector(':scope > a');
      if (!link) return;
      let panel = item.querySelector(':scope > ul');
      const rows = years?.get(link.textContent.trim());
      if (rows?.length) {
        panel = menuList(rows);
        item.append(panel);
      }
      if (panel) bindGroup(item, link, panel, i);
    });
    highlight();
  }

  function mount() {
    if (nav) return;
    nav = document.querySelector('.app-nav');
    if (!nav) return;
    nav.setAttribute('aria-label', '手札导航');
    // Navbar and article requests finish independently on every Docsify navigation.
    new MutationObserver(() => { close(); render(); }).observe(nav, {childList: true});
    render();
    window.DocIdeas.data().then(data => {
      years = yearMenus(data);
      render();
    }).catch(() => { /* Static links and the sidebar still work without the index. */ });

    toggle.addEventListener('click', event => {
      const opening = !nav.classList.contains('menu-open');
      close();
      if (!opening) return;
      document.body.classList.remove('close');
      toggle.setAttribute('aria-expanded', 'true');
      nav.classList.add('menu-open');
      nav.querySelector('ul')?.scrollTo(0, 0);
      if (event.detail === 0) nav.querySelector('a')?.focus({preventScroll: true});
    });
    nav.addEventListener('click', event => {
      if (!event.target.closest('a')) return;
      close();
      document.body.classList.remove('close');
    });
    function dismiss(event) {
      if (!nav.contains(event.target) && !toggle.contains(event.target)) close();
      // On touch screens, keep the tapped button in place until the click fires.
      else if (!compact.matches && openItem && !openItem.contains(event.target)) expand(null);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      if (openItem) {
        if (openItem.contains(document.activeElement)) openItem.querySelector('button').focus();
        expand(null);
      } else if (nav.classList.contains('menu-open')) {
        close();
        toggle.focus();
      }
    });
    compact.addEventListener('change', close);
    window.addEventListener('hashchange', () => { close(); highlight(); });
    document.addEventListener('doc-ideas:archive-filter', highlight);
  }

  document.addEventListener('DOMContentLoaded', mount);
  document.addEventListener('doc-ideas:rendered', () => { mount(); highlight(); });
}());
