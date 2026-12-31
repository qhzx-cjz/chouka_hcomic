const icons = {
  ring:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  resize:'<path d="M5 12V5h7m0 14h7v-7M5 5l14 14"/>',
  cards:'<path d="M8 5 4 6a2 2 0 0 0-1.5 2.5L5.7 20a2 2 0 0 0 2.4 1.5l4-1"/><rect x="9" y="3" width="12" height="16" rx="2" transform="rotate(8 15 11)"/><path d="m15 8 1 2 2 1-2 1-1 2-1-2-2-1 2-1z" fill="currentColor" stroke-width=".8"/>',
  one:'<rect x="5" y="3" width="14" height="18" rx="2" transform="rotate(10 12 12)"/><path d="m12 8 1.2 2.8L16 12l-2.8 1.2L12 16l-1.2-2.8L8 12l2.8-1.2z" fill="currentColor" stroke-width=".6"/>',
  book:'<path d="M3 4q5-2 9 1 4-3 9-1v16q-5-2-9 1-4-3-9-1zM12 5v16"/>',
  heart:'<path d="M20.5 5.5a5.5 5.5 0 0 0-7.8 0l-.7.8-.7-.8a5.5 5.5 0 0 0-7.8 7.8L12 21l8.5-7.7a5.5 5.5 0 0 0 0-7.8Z"/>',
  clock:'<path d="M3 11a9 9 0 1 1 2.2 7M3 5v6h6m3-4v5l3 2"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  gear:'<circle cx="12" cy="12" r="3.2"/><path d="m10 2-.8 2.4L7 5.6 4.7 5 2.5 8.8l1.7 1.9v2.6l-1.7 1.9L4.7 19l2.3-.6 2.2 1.2L10 22h4l.8-2.4 2.2-1.2 2.3.6 2.2-3.8-1.7-1.9v-2.6l1.7-1.9L19.3 5l-2.3.6-2.2-1.2L14 2Z"/>',
  right:'<path d="m9 5 7 7-7 7"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/>',
  shuffle:'<path d="M20 10a8 8 0 0 0-14-4L3 10m0-5v5h5m-4 4a8 8 0 0 0 14 4l3-4m0 5v-5h-5"/>',
  next:'<path d="m4 5 10 7-10 7zM18 5v14"/>',
  edit:'<path d="m16 4 4 4M3 21l5-1L21 7a2 2 0 0 0-4-4L4 16z"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/>',
  upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  star:'<path fill="currentColor" stroke="none" d="M11 1C10 8 8 10 1 11c7 1 9 4 10 12 1-8 3-11 11-12C14 10 12 8 11 1ZM20 1l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'
};
export const icon = (name, size=20) => '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
