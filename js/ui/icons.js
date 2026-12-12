// Inline SVG icons. The four tab icons and "account" are the colourful 32px
// originals from the design; the rest are 24px line icons in currentColor.

const TAB = {
  'tab-path': '<path d="M3 9l8-3v19l-8 3zM21 9l8-3v19l-8 3z" fill="#8FD95A" stroke="#8FD95A" stroke-width="2" stroke-linejoin="round"/><path d="M11 6l10 3v19l-10-3z" fill="#57B83E" stroke="#57B83E" stroke-width="2" stroke-linejoin="round"/><path d="M6 23c3-1 3-6 8-5s4 5 9 3" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 4.4"/><path d="M21 2c-4 0-7 3-7 6.8 0 4.7 7 10.2 7 10.2s7-5.5 7-10.2C28 5 25 2 21 2z" fill="#FF4B4B" stroke="#fff" stroke-width="1.6"/><circle cx="21" cy="9" r="2.6" fill="#fff"/>',
  'tab-practice': '<circle cx="15" cy="17" r="13" fill="#FF5C5C"/><circle cx="15" cy="17" r="9" fill="#fff"/><circle cx="15" cy="17" r="5" fill="#FF5C5C"/><path d="M15 17L25 7" stroke="#C5D3E2" stroke-width="2.8" stroke-linecap="round"/><path d="M22.5 9.5V4.5L27 1.5v4h4L28 10z" fill="#FFC21F" stroke="#E59A00" stroke-width="1.2" stroke-linejoin="round"/>',
  'tab-garden': '<path d="M2 24l9-9 4 8z" fill="#14877B" stroke="#14877B" stroke-width="2" stroke-linejoin="round"/><path d="M13 27v3.5M19 27v3.5" stroke="#E5760A" stroke-width="2.4" stroke-linecap="round"/><path d="M8 18C8 12 12 9 15 8c1-4 4-6 7-6 4.5 0 7 3.5 7 8v5c0 8-5 13-12 13-5.5 0-9-4-9-10z" fill="#25C2AE"/><path d="M11 17h12c0 5-3 8-7 8s-5-3.5-5-8z" fill="#FFC21F"/><path d="M27.5 9l3.7 2.5-3.7 2.8z" fill="#FF8A1F" stroke="#FF8A1F" stroke-width="1.2" stroke-linejoin="round"/><circle cx="23" cy="9.5" r="2.9" fill="#fff"/><circle cx="23.6" cy="9.5" r="1.6" fill="#1F2A37"/>',
  'tab-progress': '<rect x="2" y="16" width="8" height="14" rx="3" fill="#FF9F1C"/><rect x="12" y="3" width="8" height="27" rx="3" fill="#8B5CF6"/><rect x="22" y="10" width="8" height="20" rx="3" fill="#F0589E"/><path d="M4.5 20v5M14.5 7v7M24.5 14v6" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>',
  'account': '<circle cx="16" cy="16" r="14" fill="#8B5CF6"/><circle cx="16" cy="13" r="5.5" fill="#FFD9B0"/><path d="M6.5 26c1.5-5 5-7 9.5-7s8 2 9.5 7c-2.5 2.6-5.8 4-9.5 4s-7-1.4-9.5-4z" fill="#FFC21F"/>',
};

const S = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const LINE = {
  'flame': '<path d="M12.5 2c.8 3.8 6.5 6.3 6.5 12.2A7 7 0 0 1 5 14.5c0-2.8 1.3-4.6 3-6.2 0 1.9.9 3 2.1 3.2C11.3 8.3 9.8 5.2 12.5 2z" fill="#FF7A1A"/><path d="M12 12.5c2 2 3 3.2 3 5a3 3 0 0 1-6 0c0-1.8 1.3-2.8 3-5z" fill="#FFC629"/>',
  'coin': '<circle cx="12" cy="12" r="10" fill="#FFC629" stroke="#C98F00" stroke-width="2.5"/><circle cx="12" cy="12" r="4.5" fill="none" stroke="#C98F00" stroke-width="2.2"/>',
  'check': `<path d="M5 12.5l4.5 4.5L19 7.5" ${S} stroke-width="4"/>`,
  'cross': `<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" ${S} stroke-width="4"/>`,
  'close': `<path d="M6 6l12 12M18 6L6 18" ${S} stroke-width="3.2"/>`,
  'chevron-left': `<path d="M14.5 5l-7 7 7 7" ${S} stroke-width="3.2"/>`,
  'chevron-right': `<path d="M9.5 5l7 7-7 7" ${S} stroke-width="3.2"/>`,
  'chevron-down': `<path d="M5 9.5l7 7 7-7" ${S} stroke-width="3.2"/>`,
  'play': '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>',
  'star': '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" fill="currentColor"/>',
  'crown': '<path d="M3.5 8l4.5 4.2L12 5l4 7.2L20.5 8 19 18.5H5z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  'book': `<path d="M5 17.5V6.5a3 3 0 0 1 3-3h11v14H8a3 3 0 0 0-3 3 3 3 0 0 0 3 3h11" ${S} stroke-width="2.3"/>`,
  'list': `<path d="M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01" ${S} stroke-width="2.6"/>`,
  'info': `<circle cx="12" cy="12" r="9.5" ${S} stroke-width="2.2"/><path d="M12 11v6M12 7.5h.01" ${S} stroke-width="2.6"/>`,
  'plus': `<path d="M12 5v14M5 12h14" ${S} stroke-width="3"/>`,
  'shop': `<path d="M4 9l1.5-5h13L20 9M4 9h16M5 9v11h14V9M10 20v-5h4v5" ${S} stroke-width="2.3"/>`,
  'birdbook': `<path d="M4 5.5c3-1.5 5.5-1 8 1 2.5-2 5-2.5 8-1v13c-3-1.5-5.5-1-8 1-2.5-2-5-2.5-8-1zM12 6.5v13" ${S} stroke-width="2.3"/>`,
  'feed': '<g fill="currentColor"><ellipse cx="8" cy="9" rx="2.6" ry="4" transform="rotate(-30 8 9)"/><ellipse cx="16" cy="8" rx="2.6" ry="4" transform="rotate(35 16 8)"/><ellipse cx="12.5" cy="17" rx="2.6" ry="4" transform="rotate(8 12.5 17)"/></g>',
  'design': `<path d="M4 20l1-4.5L16 4.5 19.5 8 8.5 19zM14 6.5l3.5 3.5" ${S} stroke-width="2.3"/>`,
  'brain': `<path d="M11 5.5a3 3 0 0 0-5.5 1.2A3.2 3.2 0 0 0 3.8 12a3.2 3.2 0 0 0 1.7 5.2A3 3 0 0 0 11 18.5zM13 5.5a3 3 0 0 1 5.5 1.2 3.2 3.2 0 0 1 1.7 5.3 3.2 3.2 0 0 1-1.7 5.2 3 3 0 0 1-5.5 1.3zM11 5.5v13M13 5.5v13M7.5 10.5c1.2 0 2 .6 2.3 1.6M16.5 10.5c-1.2 0-2 .6-2.3 1.6" ${S} stroke-width="2"/>`,
  'wash': `<path d="M9.5 3.5h8v4.5h-8zM9.5 5.8H5.5M11.5 8l-1.5 3.5M13 8v3M10.5 11h6l1.5 2.5v7.5h-9v-7.5z" ${S} stroke-width="2.1"/><path d="M2.5 3.5h.01M2 6h.01M3 8.5h.01" ${S} stroke-width="2.4"/>`,
  'zoom': `<circle cx="10.5" cy="10.5" r="6.5" ${S} stroke-width="2.4"/><path d="M15.5 15.5L20.5 20.5M10.5 7.8v5.4M7.8 10.5h5.4" ${S} stroke-width="2.4"/>`,
};

// → inline <svg> string, hidden from screen readers (label the control instead).
export function icon(name, size = 24) {
  const s = Number(size) || 24;
  if (TAB[name]) return `<svg class="ico ico-${name}" width="${s}" height="${s}" viewBox="0 0 32 32" aria-hidden="true" focusable="false">${TAB[name]}</svg>`;
  const body = LINE[name];
  if (!body) { console.warn('[icons] unknown icon', name); return ''; }
  return `<svg class="ico ico-${name}" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
}
