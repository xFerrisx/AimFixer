const ICONS: Record<string, string> = {
  logo: `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M16 2.5v8M16 21.5v8M2.5 16h8M21.5 16h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="16" cy="16" r="6.5" stroke="currentColor" stroke-width="2.2"/>
    <circle cx="16" cy="16" r="1.7" fill="currentColor"/>
  </svg>`,
  arrow: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 10h11M10.5 4.5 16 10l-5.5 5.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  arrowUpRight: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M5.5 14.5 14.5 5.5M7 5.5h7.5V13" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  play: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m7 4.5 8 5.5-8 5.5v-11Z" fill="currentColor"/></svg>`,
  pause: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M7 4.5v11M13 4.5v11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  target: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.5"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  mouse: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="5" stroke="currentColor" stroke-width="1.6"/><path d="M12 6.5v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  chart: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 19V5M4 19h16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="m7 15 4-4 3 2.5 5-6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  sliders: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h6M14 7h6M4 17h10M18 17h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="7" r="2.2" stroke="currentColor" stroke-width="1.6"/><circle cx="16" cy="17" r="2.2" stroke="currentColor" stroke-width="1.6"/></svg>`,
  history: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4.5V10h5.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 7.5V12l3 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  check: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m4 10.5 4 4 8-9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  info: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7.3" stroke="currentColor" stroke-width="1.4"/><path d="M10 9v4.5M10 6.4v.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2.7 19 6v5.5c0 4.7-3.1 7.8-7 9.8-3.9-2-7-5.1-7-9.8V6l7-3.3Z" stroke="currentColor" stroke-width="1.5"/><path d="m8.7 11.7 2.2 2.2 4.5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  download: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 3v9M6.2 8.5 10 12.3l3.8-3.8M4 16h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  trash: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 5.5h12M8 5.5V3.8h4v1.7M6 5.5l.7 10.2h6.6L14 5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  lock: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="4.5" y="8.5" width="11" height="8" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M7 8.5V6.7a3 3 0 0 1 6 0v1.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  trend: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m3.5 13 4-4 3 2.5 5.8-6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.5 5.5h4v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  spark: `<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 2.5c.5 4.6 2.9 7 7.5 7.5-4.6.5-7 2.9-7.5 7.5-.5-4.6-2.9-7-7.5-7.5 4.6-.5 7-2.9 7.5-7.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
};

export function icon(name: string, className = 'icon'): string {
  return `<span class="${className}" aria-hidden="true">${ICONS[name] ?? ''}</span>`;
}
