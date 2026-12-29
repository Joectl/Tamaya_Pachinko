const paths={
  online:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5.5 5.4 5.5 12.6 0 18-5.5-5.4-5.5-12.6 0-18Z"/>',
  book:'<path d="M12 6c-3-2-6-2.4-10-1.5v14c4-1 7-.5 10 1.5 3-2 6-2.5 10-1.5v-14c-4-1-7-.5-10 1.5Zm0 0v14"/>',
  bug:'<path d="M6.5 12a5.5 5.5 0 0 1 11 0v4a5.5 5.5 0 0 1-11 0zM12 12v9M6.5 12h11M8.5 7V6a3.5 3.5 0 0 1 7 0v1M6 10 3 7m15 3 3-3M6.5 14H2m15.5 0H22M7 17l-4 3m14-3 4 3"/>',
  gear:'<path d="M10 2h4l.7 2.8 1.9.9 2.5-1.2 2.4 3.4-1.9 2.2v3.1l2 2.1-2.3 3.6-2.7-.7-2 .9L14 22h-4l-.7-2.8-2-.9-2.6.7-2.3-3.6 1.9-2.2v-3.1L2.5 8 5 4.5l2.4 1.2 1.9-.9Z"/><circle cx="12" cy="12" r="3.3"/>',
  full:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  smaller:'<path d="M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4"/>',
  pause:'<path d="M8.3 5.3v13.4m7.4-13.4v13.4" stroke-width="3.4"/>',
  play:'<path d="M6.5 4.5 19 12 6.5 19.5Z" fill="currentColor"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3ZM15.5 8.5a5 5 0 0 1 0 7M18.6 5.4a9.4 9.4 0 0 1 0 13.2"/>',
  silent:'<path d="M3 9h4l5-4v14l-5-4H3Zm13 0 6 6m0-6-6 6"/>',
  minus:'<path d="M5 12h14"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9q0 2 2 2"/>',
  trophy:'<path d="M7 3h10v6a5 5 0 0 1-10 0Zm0 2H3v1q0 5 4.5 5M17 5h4v1q0 5-4.5 5M12 14v5m-4 2h8"/>',
  check:'<path d="m4 12 5 5L20 6" stroke-width="2.5"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/>',
  return:'<path d="M3 12a9 9 0 1 1 2 6M3 12V5m0 7h7"/>',
  keys:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 10h.3M10 10h.3M14 10h.3M18 10h.3M8 15h8"/>',
  signal:'<path d="M3 18v-3m6 3v-7m6 7V7m6 11V3" stroke-width="2.6"/>'
};
export function icon(name){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';
}
export function paintIcons(root=document){
  for(const i of root.querySelectorAll('[data-icon]'))i.innerHTML=icon(i.dataset.icon);
}

