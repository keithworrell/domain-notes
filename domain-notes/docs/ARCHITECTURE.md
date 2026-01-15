# Domain Notes - Architecture Documentation

## Overview

Domain Notes is a Chrome extension sidepanel that enables domain-specific note-taking. Notes are filtered by the current website's domain, creating a context-aware note-taking experience.

## Core Concepts

### Notes
- Markdown/LaTeX content with domain filters
- Can belong to one or multiple domains
- Stored in Chrome storage (local or sync)
- Support expand/collapse, drag-drop reordering

### Filters (Domain Patterns)
- **Exact match**: `example.com` matches `example.com` and `www.example.com`
- **Wildcard subdomain**: `*.example.com` matches all subdomains
- **Path-specific**: `github.com/myrepo` matches that path and children
- **Global notes**: Empty filters array = appears on all domains

### Storage
- `chrome.storage.local`: Non-synced notes + settings
- `chrome.storage.sync`: Synced notes (100KB limit)
- Notes with `syncEnabled: true` are stored in sync storage

---

## Module Structure

```
sidepanel/
├── index.html              Entry point
├── index.css               Styles (themes, components)
├── modules/
│   ├── index.js            Initialization & orchestration
│   ├── constants.js        DEFAULT_SETTINGS, icons, config
│   ├── state.js            Centralized state management
│   ├── storage.js          Chrome storage operations
│   ├── domain.js           URL parsing, filter matching
│   ├── notes.js            Note CRUD helpers
│   ├── render.js           DOM rendering, UI updates
│   ├── modals.js           Modal lifecycle & logic
│   ├── markdown.js         Markdown/LaTeX rendering
│   ├── formatting.js       Keyboard shortcuts, transforms
│   ├── dragdrop.js         Drag-and-drop handlers
│   ├── export.js           JSON export/import
│   └── utils.js            General utilities
└── lib/                    Third-party libraries
    ├── marked.min.js       Markdown parser
    ├── katex.min.js        LaTeX renderer
    ├── katex.min.css       KaTeX styles
    └── auto-render.min.js  KaTeX auto-render
```

---

## Module Dependencies

```
index.js (entry point)
    ├── state.js
    ├── storage.js ─────── state.js, formatting.js
    ├── domain.js ──────── state.js
    ├── notes.js ───────── state.js
    ├── render.js ──────── state.js, storage.js, domain.js, notes.js,
    │                       markdown.js, formatting.js, dragdrop.js, modals.js
    ├── modals.js ──────── state.js, storage.js, domain.js, notes.js, markdown.js
    └── export.js ──────── state.js, domain.js, storage.js

constants.js (no dependencies - base module)
utils.js (no dependencies - base module)
```

---

## Data Flow

### Page Load
```
1. DOMContentLoaded fires
2. init() in index.js runs
3. loadAllData() loads from Chrome storage
4. applySettings() applies theme/font/size
5. Chrome message requests current URL
6. render() displays filtered notes
```

### URL Change
```
1. Background script detects URL change
2. Sends URL_CHANGED message to sidepanel
3. handleUrlChange() updates state
4. render() re-filters and displays notes
5. If index modal open, re-renders with new context
```

### Note Edit
```
1. User types in textarea
2. Input event triggers debounced save (300ms)
3. saveNote() updates state and persists
4. updateNotePreview() updates card header
```

### Note Expansion
```
1. User clicks note header
2. note.isExpanded toggles
3. saveNote() persists state
4. render() rebuilds DOM with expand state
5. If expanded, focus textarea
```

---

## State Schema

```javascript
{
  currentUrl: string | null,
  currentDomain: string | null,
  notes: Note[],
  settings: Settings,
  editingNoteId: string | null,
  draggedNoteId: string | null,
  renderEnabled: boolean,
  expandedDomains: Set<string>
}
```

### Note Schema
```javascript
{
  id: string,              // Unique ID: "note_<timestamp>_<random>"
  content: string,         // Markdown/text content
  filters: string[],       // Domain patterns (empty = global)
  order: number,           // Sort order
  syncEnabled: boolean,    // Store in sync storage?
  isExpanded: boolean,     // UI state
  expandedHeight: number,  // Custom height (optional)
  createdAt: number,       // Timestamp
  updatedAt: number        // Timestamp
}
```

### Settings Schema
```javascript
{
  defaultSyncEnabled: boolean,  // New notes sync by default?
  theme: 'dark' | 'light' | 'green' | 'yellow' | 'pink',
  fontFamily: 'system' | 'serif' | 'mono',
  fontSize: 'small' | 'medium' | 'large',
  checkboxEmoji: boolean        // Convert [ ] to checkboxes?
}
```

---

## Key Functions

### Domain Matching
```javascript
// domain.js
noteMatchesUrl(note, url)  // Check if note appears on URL
matchesFilter(filter, url)  // Check single filter match
getBaseDomain(filter)       // Extract base domain for grouping
```

### Storage
```javascript
// storage.js
loadAllData()       // Load notes + settings from storage
saveNote(note)      // Save single note (debounced from UI)
persistNotes()      // Write all notes to storage
saveSettings()      // Write settings to storage
```

### Rendering
```javascript
// render.js
render()            // Full re-render (domain + notes)
renderNotes()       // Render note cards
applySettings()     // Apply theme/font/size classes
```

---

## Extension Architecture

```
manifest.json
├── background.js       URL detection, messaging
├── sidepanel/          Main UI
│   ├── index.html
│   ├── index.css
│   └── modules/
└── icons/              Extension icons
```

### Background Script Communication
```javascript
// Request current URL
chrome.runtime.sendMessage({ type: 'GET_CURRENT_URL' })
  // Response: { url: string }

// Listen for URL changes
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'URL_CHANGED') {
    // msg.url contains new URL
  }
})

// Open URL in new tab
chrome.runtime.sendMessage({ type: 'OPEN_URL', url: '...' })
```

---

## Theming

Themes are applied via CSS classes on `<body>`:
- `theme-light`, `theme-green`, `theme-yellow`, `theme-pink`
- Default (dark) has no class

CSS variables provide colors:
```css
--bg-primary, --bg-secondary, --bg-tertiary, --bg-hover
--text-primary, --text-secondary, --text-muted
--accent, --accent-hover
--border-color, --danger
```

---

## Testing Checklist

1. **Notes render correctly** on domain change
2. **Settings persist** across sessions
3. **Theme/font/size** apply correctly
4. **Search** filters notes properly
5. **Export/Import** works with valid JSON
6. **Markdown/LaTeX** renders (headers, bold, math)
7. **Drag/drop** reorders notes
8. **Global notes** (no filters) appear everywhere
9. **All modals** open/close correctly
10. **No console errors** in normal operation
