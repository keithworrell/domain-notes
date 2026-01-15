// Domain Notes - Domain Module
// URL parsing, filter matching, and domain grouping

import { getNotes, getCurrentUrl } from './state.js';

export function extractDomain(url) {
  try {
    const u = new URL(url);
    return u.hostname;
  } catch {
    return null;
  }
}

export function normalizeFilter(filter) {
  // Remove leading/trailing whitespace
  filter = filter.trim().toLowerCase();
  // Remove protocol if present
  filter = filter.replace(/^https?:\/\//, '');
  // Remove trailing slash
  filter = filter.replace(/\/$/, '');
  return filter;
}

export function matchesFilter(filter, url) {
  try {
    const u = new URL(url);
    filter = normalizeFilter(filter);

    // Parse filter into hostname and path parts
    const [filterHost, ...filterPathParts] = filter.split('/');
    const filterPath = filterPathParts.join('/');

    // Check hostname match
    let hostMatches = false;

    if (filterHost.startsWith('*.')) {
      // Wildcard subdomain match
      const baseDomain = filterHost.slice(2);
      hostMatches = u.hostname === baseDomain ||
                    u.hostname.endsWith('.' + baseDomain);
    } else {
      // Exact or subdomain match (example.com matches www.example.com)
      hostMatches = u.hostname === filterHost ||
                    u.hostname.endsWith('.' + filterHost);
    }

    if (!hostMatches) return false;

    // If no path filter, match all paths
    if (!filterPath) return true;

    // Path matching
    const urlPath = u.pathname.replace(/^\//, '').toLowerCase();
    const cleanFilterPath = filterPath.replace(/^\*|\*$/g, '');

    if (filterPath.endsWith('*')) {
      return urlPath.startsWith(cleanFilterPath);
    }

    return urlPath === filterPath || urlPath.startsWith(filterPath + '/');
  } catch {
    return false;
  }
}

export function noteMatchesUrl(note, url) {
  // Global notes (no filters) appear everywhere
  if (!note.filters || note.filters.length === 0) return true;
  return note.filters.some(f => matchesFilter(f, url));
}

export function getVisibleNotes() {
  const currentUrl = getCurrentUrl();
  if (!currentUrl) return [];
  return getNotes().filter(n => noteMatchesUrl(n, currentUrl));
}

export function getBaseDomain(filter) {
  filter = normalizeFilter(filter);
  const [host] = filter.split('/');
  // Remove wildcard prefix
  let domain = host.startsWith('*.') ? host.slice(2) : host;
  // Remove www prefix for grouping
  domain = domain.replace(/^www\./, '');
  return domain;
}

export function getAllDomainGroups() {
  const groups = {};
  const notes = getNotes();

  for (const note of notes) {
    for (const filter of note.filters || []) {
      const baseDomain = getBaseDomain(filter);
      if (!groups[baseDomain]) {
        groups[baseDomain] = {
          domain: baseDomain,
          noteCount: 0,
          noteIds: new Set(),
          filters: {}
        };
      }

      if (!groups[baseDomain].noteIds.has(note.id)) {
        groups[baseDomain].noteCount++;
        groups[baseDomain].noteIds.add(note.id);
      }

      const normalizedFilter = normalizeFilter(filter);
      if (!groups[baseDomain].filters[normalizedFilter]) {
        groups[baseDomain].filters[normalizedFilter] = 0;
      }
      groups[baseDomain].filters[normalizedFilter]++;
    }
  }

  return Object.values(groups).sort((a, b) =>
    a.domain.localeCompare(b.domain)
  );
}

export function searchNotes(query) {
  const notes = getNotes();
  if (!query || !query.trim()) return notes;

  const terms = query.toLowerCase().split(/\s+/).filter(t => t);

  return notes.filter(note => {
    // Combine content and filters (domains) for searching
    const content = (note.content || '').toLowerCase();
    const filters = (note.filters || []).join(' ').toLowerCase();
    const searchText = content + ' ' + filters;
    const words = searchText.split(/\s+/);

    // Every term must match at least one word (greedy match)
    return terms.every(term =>
      words.some(word => word.includes(term))
    );
  });
}

export function getFaviconUrl(domain) {
  return `https://www.google.com/s2/favicons?domain=${domain}&sz=16`;
}
