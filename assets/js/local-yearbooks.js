// Use the rendered posts so the calendar and the private search index store each text just once.
(() => {
  'use strict';
  const tip = document.createElement('div');
  tip.className = 'qz-tooltip';
  tip.setAttribute('aria-hidden', 'true');
  let timer;
  const keep = () => clearTimeout(timer);
  const hide = () => { keep(); tip.remove(); };
  // Allow the pointer to cross the gap between a title and its scrollable article.
  const leave = () => { keep(); timer = setTimeout(hide, 200); };
  tip.addEventListener('pointerenter', keep);
  tip.addEventListener('pointerleave', leave);

  function show(link, source, title) {
    keep();
    tip.classList.toggle('qz-log', !!title);
    tip.style.maxHeight = '';
    tip.replaceChildren(source.cloneNode(true));
    if (title) tip.prepend(title.cloneNode(true));
    document.body.append(tip);
    tip.scrollTop = 0;
    const r = link.getBoundingClientRect();
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const edge = 12, gap = 8;
    const clamp = (n, limit) => Math.max(edge, Math.min(n, limit - edge));
    const width = document.documentElement.clientWidth;
    const beside = Math.max(r.left, width - r.right) - gap - edge;
    const above = r.top - gap - edge, below = innerHeight - r.bottom - gap - edge;
    let left, top;
    if (beside >= w && (title || h > Math.max(above, below))) {
      left = r.left > width - r.right ? r.left - w - gap : r.right + gap;
      top = r.top + (r.height - h) / 2;
    } else {
      left = r.left + (r.width - w) / 2;
      if (title && h > Math.max(above, below)) tip.style.maxHeight = Math.max(above, below) + 'px';
      top = h <= below || below >= above ? r.bottom + gap : r.top - gap - tip.offsetHeight;
    }
    tip.style.left = clamp(left, width - w) + 'px';
    tip.style.top = clamp(top, innerHeight - tip.offsetHeight) + 'px';
  }

  function preview(jump, post) {
    const text = post.querySelector('.qz-text');
    const title = post.querySelector('.qz-title');
    const link = jump.cloneNode(false);
    if (!post.id) post.id = 'qz-' + post.dataset.date.replace(' ', '-').replaceAll(':', '');
    link.href = jump.getAttribute('href').split('?')[0] + '?id=' + post.id;
    link.classList.add('qz-preview');
    link.removeAttribute('aria-label');
    if (title) {
      link.classList.add('qz-log');
      link.setAttribute('aria-label', '阅读日志 ' + title.textContent);
    }
    const excerpt = document.createElement('span');
    excerpt.append(...(title || text).cloneNode(true).childNodes);
    excerpt.querySelectorAll('br').forEach(br => br.replaceWith(' '));
    link.append(excerpt);
    link.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'touch') show(link, text, title);
    });
    link.addEventListener('focus', () => { if (link.matches(':focus-visible')) show(link, text, title); });
    link.addEventListener('pointerleave', title ? leave : hide);
    link.addEventListener('blur', hide);
    link.addEventListener('click', e => {
      hide();
      if (title && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        post.querySelector('details').open = true;
      }
    });
    return link;
  }

  function mount() {
    hide();
    const days = new Map();
    for (const post of document.querySelectorAll('.qz-post')) {
      const day = 'qz-' + post.dataset.date.slice(0, 10);
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(post);
    }
    for (const jump of document.querySelectorAll('a.qz-jump:not([data-ready])')) {
      const posts = days.get(jump.getAttribute('href').split('?id=')[1]);
      if (!posts?.length) continue;
      jump.dataset.ready = 'true';
      jump.replaceWith(...posts.map(post => preview(jump, post)));
    }
  }
  document.addEventListener('doc-ideas:rendered', mount);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  window.addEventListener('resize', hide);
  window.addEventListener('scroll', hide, { passive: true });
  mount();
})();
