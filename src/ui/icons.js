// أيقونات خطية بسيطة (SVG) مرسومة يدويًا، بلا مكتبات خارجية.
const PATHS = {
  home: 'M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9',
  plus: 'M12 5v14M5 12h14',
  flask: 'M9 3h6M10 3v6L4.5 18.5A1.5 1.5 0 0 0 5.8 21h12.4a1.5 1.5 0 0 0 1.3-2.5L14 9V3M7.5 15h9',
  map: 'M10 6h10M10 12h10M10 18h10M4 4.5h1.5V8M4 8h3M4 11h2.5a1 1 0 0 1 .5 1.8L4 14.5h3M4 17h2.5a1 1 0 0 1 0 2H5m1.5 0a1 1 0 0 1 0 2H4',
  archive: 'M3 4h18v4H3zM5 8v11h14V8M10 12h4',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z',
  folderPlus: 'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM12 10v6M9 13h6',
  upload: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15',
  split: 'M6 3v6a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v4M6 21v-8M18 3v6M15 6l3-3 3 3M3 18l3 3 3-3',
  play: 'M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z',
  search: 'M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM21 21l-5.2-5.2M7.5 10.5l2 2 3.5-3.5',
  report: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6M12 9.5v.01',
  shield: 'M12 3 4.5 6v5.5c0 4.6 3.2 8.3 7.5 9.5 4.3-1.2 7.5-4.9 7.5-9.5V6zM9 12l2 2 4-4',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  x: 'M6 6l12 12M18 6 6 18',
  sparkle: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8zM5 15.5l.6 1.4 1.4.6-1.4.6L5 19.5l-.6-1.4L3 17.5l1.4-.6z',
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.6a7.5 7.5 0 0 1-2.1 1.2L14.8 20.4h-3.6l-.4-2a7.5 7.5 0 0 1-2.1-1.2l-1.9.6-1.8-3.1 1.6-1.2a7.6 7.6 0 0 1 0-2.4L5 9.9l1.8-3.1 1.9.6a7.5 7.5 0 0 1 2.1-1.2l.4-2h3.6l.4 2a7.5 7.5 0 0 1 2.1 1.2l1.9-.6 1.8 3.1-1.6 1.2a7.6 7.6 0 0 1 0 2.4z',
};

export function icon(name, size = 22) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('fill', name === 'play' ? 'currentColor' : 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.classList.add('ico', `ico-${name}`);
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', PATHS[name] || PATHS.plus);
  s.appendChild(p);
  return s;
}
