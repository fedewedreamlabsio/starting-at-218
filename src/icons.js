// Stroke icons inherit the current interface palette.
const paths = {
  panel:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  scout:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-5.3-3.7-5.4 2-2 5.4 5.4-2z',
  replies:'M9 5 3 11l6 6v-4h3q6.3 0 9 6c0-7.5-2.8-10.5-9-10.5H9Z',
  activity:'M2 12h5l3-9 4 18 3-9h5',
  breakouts:'M3 17 10 10l4 4 7-8M14 6h7v7',
  hooks:'M10 6H5a1 1 0 0 0-1 1v6h6V6Zm0 7q0 4-5 5M20 6h-5a1 1 0 0 0-1 1v6h6V6Zm0 7q0 4-5 5',
  reverse:'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM3 20v-1a5 5 0 0 1 5-5h2M20 16a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Zm-1 2.5 3 3',
  growth:'M4 20v-5M9 20V9M14 20V4M19 20V12',
  bookmarks:'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z',
  charts:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  sun:'M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon:'M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z',
  link:'M6 18 18 6M7 6h11v11',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  tick:'m5 12 4 4L19 6',
  skip:'M5 5v14l11-7zM19 5v14',
  verified:'m12 2 3 2 3.6.4 1 3.6 2 3.6-1.8 3.2-.8 3.7-3.4.8-3.6 2.4-3.6-2.4-3.4-.8-.8-3.7-1.8-3.2 2-3.6 1-3.6L9 4Zm-4 10 2.5 2.5 5-5',
  user:'M13.5 7.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2.5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M19 7v6m-3-3h6',
  scan:'M4 9V6a2 2 0 0 1 2-2h3m6 0h3a2 2 0 0 1 2 2v3M4 15v3a2 2 0 0 0 2 2h3m6 0h3a2 2 0 0 0 2-2v-3M2 12h20',
  close:'m6 6 12 12M6 18 18 6',
  focus:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  left:'m14 6-6 6 6 6',right:'m10 6 6 6-6 6',down:'m6 9 6 6 6-6',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.5',
  copy:'M9 9h11v12H9zM15 5V3H4v12h1',
  key:'M15.5 11A5.5 5.5 0 1 0 13 8.5L3 18.5V21h4v-3h3v-3h2Z',
  window:'M3 4h18v16H3zM3 9h18M6 6.5h.2M9 6.5h.2',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
};
export function icon(name,size=17) {
  return `<svg class="icon i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
export const logo = '<svg aria-hidden="true" class="logo" width="26" height="24" viewBox="0 0 26 24" fill="currentColor"><path d="M0 21 3.4 13H8l-3.4 8zm7.3 0L13 7.5h4.6L11.9 21zm7.3 0L22.5 2H27l-7.9 19z"/></svg>';
