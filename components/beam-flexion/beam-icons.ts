function icon(paths: string) {
  return `<svg class="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
}

export const beamIcons = {
  reset: icon('<path d="M3 12a9 9 0 1 1 9 9 9 9 0 0 1-6.7-3M3 12V6m0 6h6"/>'),
  print: icon('<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 9V3h12v6"/><rect x="6" y="14" width="12" height="7" rx="1"/><path d="M6 12h.01"/>'),
  play: icon('<path d="M7 4.5a1 1 0 0 0-1 1v13a1 1 0 0 0 1.5.9l10-6.5a1 1 0 0 0 0-1.8l-10-6.5z"/>'),
  stop: icon('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  remove: icon('<path d="m18 6-12 12M6 6l12 12"/>'),
  warning: icon('<path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4m0 4h.01"/>'),
  chevron: icon('<path d="m9 18 6-6-6-6"/>'),
}
