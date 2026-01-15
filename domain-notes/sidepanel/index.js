// Domain Notes - Main Application

// ============================================================================
// STATE
// ============================================================================

let state = {
  currentUrl: null,
  currentDomain: null,
  notes: [],
  settings: {
    defaultSyncEnabled: false,
    theme: 'dark',
    fontFamily: 'system',
    fontSize: 'medium',
    checkboxEmoji: false
  },
  editingNoteId: null,
  draggedNoteId: null,
  renderEnabled: true,  // Enabled by default
  expandedDomains: new Set()  // Track which domains are expanded in the index modal
};

// ============================================================================
// STORAGE
// ============================================================================

async function loadAllData() {
  try {
    // Load local notes and settings
    const local = await chrome.storage.local.get(['notes', 'settings']);
    const localNotes = local.notes || [];
    const settings = local.settings || {
      defaultSyncEnabled: false,
      theme: 'dark',
      fontFamily: 'system',
      fontSize: 'medium',
      checkboxEmoji: false
    };
    
    // Load synced notes
    const sync = await chrome.storage.sync.get(['syncedNotes']);
    const syncedNotes = sync.syncedNotes || [];
    
    // Merge: synced notes override local if same ID exists
    const syncedIds = new Set(syncedNotes.map(n => n.id));
    const mergedNotes = [
      ...localNotes.filter(n => !syncedIds.has(n.id)),
      ...syncedNotes
    ];
    
    // Sort by order
    mergedNotes.sort((a, b) => (a.order || 0) - (b.order || 0));
    
    state.notes = mergedNotes;
    state.settings = settings;
  } catch (e) {
    console.error('Failed to load data:', e);
    state.notes = [];
    state.settings = {
      defaultSyncEnabled: false,
      theme: 'dark',
      fontFamily: 'system',
      fontSize: 'medium',
      checkboxEmoji: false
    };
  }
}

async function saveNote(note, options = {}) {
  // Update timestamps
  note.updatedAt = Date.now();

  // Transform checkboxes if enabled (unless skipTransform is true)
  if (state.settings.checkboxEmoji && !options.skipTransform && note.content) {
    note.content = transformCheckboxes(note.content);
  }

  // Find and update in state
  const idx = state.notes.findIndex(n => n.id === note.id);
  if (idx >= 0) {
    state.notes[idx] = note;
  } else {
    state.notes.push(note);
  }

  await persistNotes();
}

async function deleteNote(noteId) {
  state.notes = state.notes.filter(n => n.id !== noteId);
  await persistNotes();
}

async function persistNotes() {
  // Separate synced and local notes
  const syncedNotes = state.notes.filter(n => n.syncEnabled);
  const localNotes = state.notes.filter(n => !n.syncEnabled);
  
  try {
    await chrome.storage.local.set({ 
      notes: localNotes,
      settings: state.settings 
    });
    await chrome.storage.sync.set({ syncedNotes });
  } catch (e) {
    console.error('Failed to save:', e);
  }
}

async function saveSettings() {
  try {
    await chrome.storage.local.set({ settings: state.settings });
  } catch (e) {
    console.error('Failed to save settings:', e);
  }
}

function applySettings() {
  const { theme, fontFamily, fontSize } = state.settings;

  // Remove old theme/font/size classes
  document.body.classList.remove(
    'theme-light', 'theme-green', 'theme-yellow', 'theme-pink',
    'font-serif', 'font-mono',
    'size-small', 'size-large'
  );

  // Apply theme (dark is default, no class needed)
  if (theme && theme !== 'dark') {
    document.body.classList.add(`theme-${theme}`);
  }

  // Apply font
  if (fontFamily && fontFamily !== 'system') {
    document.body.classList.add(`font-${fontFamily}`);
  }

  // Apply size
  if (fontSize && fontSize !== 'medium') {
    document.body.classList.add(`size-${fontSize}`);
  }
}

async function getSyncStorageUsage() {
  return new Promise((resolve) => {
    chrome.storage.sync.getBytesInUse(null, (bytes) => {
      resolve(bytes);
    });
  });
}

// ============================================================================
// URL & FILTER MATCHING
// ============================================================================

function extractDomain(url) {
  try {
    const u = new URL(url);
    return u.hostname;
  } catch {
    return null;
  }
}

function normalizeFilter(filter) {
  // Remove leading/trailing whitespace
  filter = filter.trim().toLowerCase();
  // Remove protocol if present
  filter = filter.replace(/^https?:\/\//, '');
  // Remove trailing slash
  filter = filter.replace(/\/$/, '');
  return filter;
}

function matchesFilter(filter, url) {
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

function noteMatchesUrl(note, url) {
  // Global notes (no filters) appear everywhere
  if (!note.filters || note.filters.length === 0) return true;
  return note.filters.some(f => matchesFilter(f, url));
}

function getVisibleNotes() {
  if (!state.currentUrl) return [];
  return state.notes.filter(n => noteMatchesUrl(n, state.currentUrl));
}

function getBaseDomain(filter) {
  filter = normalizeFilter(filter);
  const [host] = filter.split('/');
  // Remove wildcard prefix
  let domain = host.startsWith('*.') ? host.slice(2) : host;
  // Remove www prefix for grouping
  domain = domain.replace(/^www\./, '');
  return domain;
}

function getAllDomainGroups() {
  const groups = {};
  
  for (const note of state.notes) {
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

function searchNotes(query) {
  if (!query || !query.trim()) return state.notes;

  const terms = query.toLowerCase().split(/\s+/).filter(t => t);

  return state.notes.filter(note => {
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

// ============================================================================
// NOTE HELPERS
// ============================================================================

function generateId() {
  return 'note_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

function createNewNote(content = '') {
  const maxOrder = Math.max(0, ...state.notes.map(n => n.order || 0));
  return {
    id: generateId(),
    content: content,
    filters: state.currentDomain ? [state.currentDomain] : [],
    order: maxOrder + 1,
    syncEnabled: state.settings.defaultSyncEnabled,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}

function getNoteTitle(note) {
  if (!note.content || !note.content.trim()) return '';
  const firstLine = note.content.split('\n')[0].trim();
  return firstLine || '';
}

function getNoteExcerpt(note) {
  if (!note.content || !note.content.trim()) return '';
  const lines = note.content.split('\n');
  if (lines.length <= 1) return '';
  return lines[1].trim();
}

function hasContent(note) {
  return note.content && note.content.trim().length > 0;
}

// ============================================================================
// UI RENDERING
// ============================================================================

function render() {
  renderCurrentDomain();
  renderNotes();
}

function renderCurrentDomain() {
  const el = document.getElementById('currentDomain');
  el.textContent = state.currentDomain || '—';
}

function renderNotes() {
  const container = document.getElementById('notesContainer');
  const visibleNotes = getVisibleNotes();
  
  container.innerHTML = '';
  
  if (visibleNotes.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M19 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2z"/>
          <path d="M8 10h8M8 14h5"/>
        </svg>
        <p>No notes for this domain yet</p>
      </div>
    `;
  } else {
    // Count expanded notes to determine if we should apply custom heights
    const expandedCount = visibleNotes.filter(n => n.isExpanded).length;

    visibleNotes.forEach((note, index) => {
      const card = createNoteCard(note);

      // Apply saved height only if note is expanded, has a custom height,
      // AND there's more than one expanded note (otherwise let it fill space)
      if (note.isExpanded && note.expandedHeight && expandedCount > 1) {
        card.style.flex = 'none';
        card.style.height = note.expandedHeight + 'px';
      } else if (!note.isExpanded) {
        // Ensure collapsed notes don't have fixed height
        card.style.flex = '';
        card.style.height = '';
      }

      container.appendChild(card);

      // Add resize handle after expanded notes (if there's another expanded note after)
      if (note.isExpanded) {
        const remainingNotes = visibleNotes.slice(index + 1);
        const hasMoreExpandedAfter = remainingNotes.some(n => n.isExpanded);
        if (hasMoreExpandedAfter) {
          container.appendChild(createResizeHandle(note));
        }
      }
    });
  }
  
  // Add new note card at the bottom
  container.appendChild(createNewNoteCard());
}

function createNoteCard(note) {
  const card = document.createElement('div');
  card.className = 'note-card' + (note.isExpanded ? ' expanded' : '');
  card.dataset.noteId = note.id;

  const title = getNoteTitle(note);
  const excerpt = getNoteExcerpt(note);
  const syncBadge = note.syncEnabled ? `
    <span class="sync-badge" title="Synced across devices">
      <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.66 0 3-4.03 3-9s-1.34-9-3-9m0 18c-1.66 0-3-4.03-3-9s1.34-9 3-9"/>
      </svg>
    </span>
  ` : '';

  // Determine if we should show rendered view
  const showRendered = state.renderEnabled && note.isExpanded;

  // Render title as markdown if rendering is enabled, otherwise escape HTML
  // Preserve leading whitespace by converting to &nbsp;
  const renderedTitle = state.renderEnabled && title
    ? renderMarkdownInline(title)
    : (title ? preserveLeadingWhitespace(escapeHtml(title)) : 'Untitled note');

  card.innerHTML = `
    <div class="note-card-header">
      <div class="drag-handle">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/>
          <circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/>
          <circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>
        </svg>
      </div>
      <div class="note-preview">
        <div class="note-title ${!title ? 'empty' : ''}">${renderedTitle}${syncBadge}</div>
        ${excerpt ? `<div class="note-excerpt">${escapeHtml(excerpt)}</div>` : ''}
      </div>
      <div class="note-actions">
        <button class="icon-btn danger delete-btn" title="Delete">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
          </svg>
        </button>
        <button class="icon-btn options-btn" title="Options">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="note-content">
      <textarea class="note-textarea" placeholder="Start typing..." style="${showRendered ? 'display: none;' : ''}">${escapeHtml(note.content || '')}</textarea>
      ${showRendered ? `<div class="note-rendered">${renderMarkdown(note.content || '')}</div>` : ''}
    </div>
  `;
  
  // Event listeners
  const header = card.querySelector('.note-card-header');
  header.draggable = true;

  header.addEventListener('click', (e) => {
    if (e.target.closest('.icon-btn') || e.target.closest('.drag-handle')) return;

    if (e.shiftKey) {
      // Shift-click: expand only this note, collapse all others
      // Edge case: if this note is already expanded, collapse all
      const wasExpanded = note.isExpanded;
      const visibleNotes = getVisibleNotes();

      visibleNotes.forEach(n => {
        if (wasExpanded || n.id !== note.id) {
          n.isExpanded = false;
        } else {
          n.isExpanded = true;
        }
        saveNote(n);
      });

      render();

      // Focus the expanded note if any
      if (!wasExpanded) {
        setTimeout(() => {
          const expandedCard = document.querySelector(`[data-note-id="${note.id}"]`);
          if (expandedCard) {
            expandedCard.querySelector('.note-textarea')?.focus();
          }
        }, 50);
      }
    } else {
      // Normal click: toggle this note
      note.isExpanded = !note.isExpanded;
      saveNote(note);

      // Re-render to properly handle heights and separators
      render();

      if (note.isExpanded) {
        setTimeout(() => {
          const expandedCard = document.querySelector(`[data-note-id="${note.id}"]`);
          if (expandedCard) {
            expandedCard.querySelector('.note-textarea')?.focus();
          }
        }, 50);
      }
    }
  });
  
  const textarea = card.querySelector('.note-textarea');
  const rendered = card.querySelector('.note-rendered');
  let saveTimeout;

  textarea.addEventListener('input', () => {
    clearTimeout(saveTimeout);
    note.content = textarea.value;
    saveTimeout = setTimeout(() => saveNote(note), 300);
    // Update preview
    updateNotePreview(card, note);
  });

  // Handle keyboard shortcuts
  textarea.addEventListener('keydown', (e) => {
    // Tab: insert tab character
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;

      // Insert tab at cursor position
      textarea.value = textarea.value.substring(0, start) + '\t' + textarea.value.substring(end);

      // Move cursor after the tab
      textarea.selectionStart = textarea.selectionEnd = start + 1;

      // Trigger input event for saving
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // Ctrl+B: Bold
    if (e.ctrlKey && e.key === 'b') {
      e.preventDefault();
      toggleMarkdownFormat(textarea, '**');
    }

    // Ctrl+I: Italic
    if (e.ctrlKey && e.key === 'i') {
      e.preventDefault();
      toggleMarkdownFormat(textarea, '*');
    }

    // Ctrl+L: Link
    if (e.ctrlKey && e.key === 'l') {
      e.preventDefault();
      insertLink(textarea);
    }

    // LaTeX shortcuts (Ctrl+Shift+key)
    if (e.ctrlKey && e.shiftKey) {
      switch (e.key.toLowerCase()) {
        case 'm': // Inline math
          e.preventDefault();
          insertLatexTemplate(textarea, '${placeholder}$', 1, 11);
          break;
        case 'e': // Display/block equation
          e.preventDefault();
          insertLatexTemplate(textarea, '$$\n{placeholder}\n$$', 3, 11);
          break;
        case 'f': // Fraction
          e.preventDefault();
          insertLatexTemplate(textarea, '\\frac{{num}}{{denom}}', 7, 3);
          break;
        case 's': // Square root
          e.preventDefault();
          insertLatexTemplate(textarea, '\\sqrt{{expr}}', 6, 4);
          break;
        case 'r': // Summation
          e.preventDefault();
          insertLatexTemplate(textarea, '\\sum_{{i=0}}^{{n}}', 6, 3);
          break;
        case 'i': // Integral
          e.preventDefault();
          insertLatexTemplate(textarea, '\\int_{{a}}^{{b}}', 6, 1);
          break;
        case '6': // Superscript (Shift+6 = ^)
          e.preventDefault();
          insertLatexTemplate(textarea, '^{{exp}}', 2, 3);
          break;
        case '-': // Subscript (Shift+- = _)
          e.preventDefault();
          insertLatexTemplate(textarea, '_{{sub}}', 2, 3);
          break;
      }
    }
  });

  // Handle focus/blur for rendered view toggle
  if (rendered) {
    // Click on rendered view to edit
    rendered.addEventListener('click', () => {
      rendered.style.display = 'none';
      textarea.style.display = '';
      textarea.focus();
    });

    // Blur from textarea to show rendered view
    textarea.addEventListener('blur', () => {
      // Transform checkboxes if enabled
      if (state.settings.checkboxEmoji) {
        const transformed = transformCheckboxes(textarea.value);
        if (transformed !== textarea.value) {
          textarea.value = transformed;
          note.content = transformed;
          updateNotePreview(card, note);
        }
      }

      if (state.renderEnabled) {
        textarea.style.display = 'none';
        rendered.innerHTML = renderMarkdown(textarea.value);
        rendered.style.display = '';
      }
    });
  } else {
    // No rendered view, but still handle checkbox transform on blur
    textarea.addEventListener('blur', () => {
      if (state.settings.checkboxEmoji) {
        const transformed = transformCheckboxes(textarea.value);
        if (transformed !== textarea.value) {
          textarea.value = transformed;
          note.content = transformed;
          updateNotePreview(card, note);
        }
      }
    });
  }

  const optionsBtn = card.querySelector('.options-btn');
  optionsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openOptionsModal(note);
  });

  const deleteBtn = card.querySelector('.delete-btn');
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openDeleteModal(note);
  });

  // Drag events (on header only to allow text selection in textarea)
  header.addEventListener('dragstart', handleDragStart);
  header.addEventListener('dragend', handleDragEnd);

  // Drop target events stay on card for reordering
  card.addEventListener('dragover', handleDragOver);
  card.addEventListener('drop', handleDrop);
  card.addEventListener('dragleave', handleDragLeave);

  return card;
}

function updateNotePreview(card, note) {
  const titleEl = card.querySelector('.note-title');
  const excerptEl = card.querySelector('.note-excerpt');
  const title = getNoteTitle(note);
  const excerpt = getNoteExcerpt(note);

  // Keep sync badge if present
  const syncBadge = titleEl.querySelector('.sync-badge');

  // Render title as markdown if rendering is enabled
  // Preserve leading whitespace by converting to &nbsp;
  const renderedTitle = state.renderEnabled && title
    ? renderMarkdownInline(title)
    : (title ? preserveLeadingWhitespace(title) : 'Untitled note');

  titleEl.innerHTML = renderedTitle;
  if (syncBadge) titleEl.appendChild(syncBadge);
  titleEl.classList.toggle('empty', !title);

  if (excerptEl) {
    excerptEl.textContent = excerpt;
    excerptEl.style.display = excerpt ? '' : 'none';
  } else if (excerpt) {
    const newExcerpt = document.createElement('div');
    newExcerpt.className = 'note-excerpt';
    newExcerpt.textContent = excerpt;
    card.querySelector('.note-preview').appendChild(newExcerpt);
  }
}

function createNewNoteCard() {
  const card = document.createElement('div');
  card.className = 'new-note-card';
  card.innerHTML = `
    <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M12 5v14M5 12h14"/>
    </svg>
    <span>New Note</span>
  `;
  
  card.addEventListener('click', () => {
    const note = createNewNote();
    note.isExpanded = true;
    state.notes.push(note);
    saveNote(note);
    render();

    // Focus the new note's textarea
    setTimeout(() => {
      const newCard = document.querySelector(`[data-note-id="${note.id}"]`);
      if (newCard) {
        newCard.querySelector('.note-textarea').focus();
      }
    }, 50);
  });
  
  return card;
}

function createResizeHandle(noteAbove) {
  const handle = document.createElement('div');
  handle.className = 'resize-handle';
  handle.dataset.noteAboveId = noteAbove.id;
  handle.innerHTML = '<div class="resize-handle-bar"></div>';

  let startY = 0;
  let startHeight = 0;
  let cardAbove = null;

  handle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    startY = e.clientY;
    cardAbove = document.querySelector(`[data-note-id="${noteAbove.id}"]`);
    if (cardAbove) {
      startHeight = cardAbove.offsetHeight;
      document.body.classList.add('resizing');
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    }
  });

  function onMouseMove(e) {
    if (!cardAbove) return;
    const delta = e.clientY - startY;
    const newHeight = Math.max(100, startHeight + delta);
    cardAbove.style.flex = 'none';
    cardAbove.style.height = newHeight + 'px';
  }

  function onMouseUp(e) {
    document.body.classList.remove('resizing');
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);

    if (cardAbove) {
      // Save the height
      noteAbove.expandedHeight = cardAbove.offsetHeight;
      saveNote(noteAbove);
    }
  }

  return handle;
}

// ============================================================================
// DRAG AND DROP
// ============================================================================

function handleDragStart(e) {
  const card = e.target.closest('.note-card');
  if (!card) return;

  state.draggedNoteId = card.dataset.noteId;
  card.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';

  // Set note content for cross-page drag (e.g., to Google Docs)
  const note = state.notes.find(n => n.id === card.dataset.noteId);
  if (note && note.content) {
    e.dataTransfer.setData('text/plain', note.content);
  }
}

function handleDragEnd(e) {
  const card = e.target.closest('.note-card');
  if (card) card.classList.remove('dragging');
  state.draggedNoteId = null;
  
  document.querySelectorAll('.note-card').forEach(c => {
    c.classList.remove('drag-over');
  });
}

function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  
  const card = e.target.closest('.note-card');
  if (card && card.dataset.noteId !== state.draggedNoteId) {
    card.classList.add('drag-over');
  }
}

function handleDragLeave(e) {
  const card = e.target.closest('.note-card');
  if (card) card.classList.remove('drag-over');
}

function handleDrop(e) {
  e.preventDefault();
  
  const targetCard = e.target.closest('.note-card');
  if (!targetCard || !state.draggedNoteId) return;
  
  const targetId = targetCard.dataset.noteId;
  if (targetId === state.draggedNoteId) return;
  
  // Reorder notes
  const visibleNotes = getVisibleNotes();
  const draggedIdx = visibleNotes.findIndex(n => n.id === state.draggedNoteId);
  const targetIdx = visibleNotes.findIndex(n => n.id === targetId);
  
  if (draggedIdx >= 0 && targetIdx >= 0) {
    // Swap orders
    const draggedOrder = visibleNotes[draggedIdx].order;
    const targetOrder = visibleNotes[targetIdx].order;
    
    visibleNotes[draggedIdx].order = targetOrder;
    visibleNotes[targetIdx].order = draggedOrder;
    
    // Re-sort all notes
    state.notes.sort((a, b) => (a.order || 0) - (b.order || 0));
    
    persistNotes();
    render();
  }
  
  targetCard.classList.remove('drag-over');
}

// ============================================================================
// MODALS
// ============================================================================

function showModal(id) {
  document.getElementById(id).classList.add('visible');
}

function hideModal(id) {
  document.getElementById(id).classList.remove('visible');
}

function openOptionsModal(note) {
  state.editingNoteId = note.id;

  const filtersInput = document.getElementById('filtersInput');
  const syncCheckbox = document.getElementById('syncCheckbox');
  const resetSizeGroup = document.getElementById('resetSizeGroup');

  filtersInput.value = (note.filters || []).join(', ');
  syncCheckbox.checked = note.syncEnabled || false;

  // Show reset size button only if note has custom height
  resetSizeGroup.style.display = note.expandedHeight ? 'block' : 'none';

  showModal('optionsModal');
}

function saveOptions() {
  const note = state.notes.find(n => n.id === state.editingNoteId);
  if (!note) return;

  const filtersInput = document.getElementById('filtersInput');
  const syncCheckbox = document.getElementById('syncCheckbox');

  // Parse filters
  const filters = filtersInput.value
    .split(',')
    .map(f => f.trim())
    .filter(f => f.length > 0);

  note.filters = filters;
  note.syncEnabled = syncCheckbox.checked;

  saveNote(note);
  hideModal('optionsModal');
  render();
}

function openDeleteModal(note) {
  state.editingNoteId = note.id;
  showModal('deleteModal');
}

function confirmDelete() {
  if (state.editingNoteId) {
    deleteNote(state.editingNoteId);
    state.editingNoteId = null;
    hideModal('deleteModal');
    hideModal('optionsModal');
    render();
  }
}

async function openIndexModal() {
  await renderIndexContent();
  showModal('indexModal');
}

async function renderIndexContent(searchQuery = '') {
  const content = document.getElementById('indexContent');

  // Get notes filtered by search query
  const filteredNotes = searchNotes(searchQuery);

  // Separate global notes (no filters) from domain-specific notes
  const globalNotes = filteredNotes.filter(n => !n.filters || n.filters.length === 0);
  const domainNotes = filteredNotes.filter(n => n.filters && n.filters.length > 0);

  // Build domain groups from domain-specific notes
  const groups = {};
  for (const note of domainNotes) {
    for (const filter of note.filters || []) {
      const baseDomain = getBaseDomain(filter);
      if (!groups[baseDomain]) {
        groups[baseDomain] = {
          domain: baseDomain,
          notes: [],
          isGlobal: false
        };
      }

      // Only add note once per domain group
      if (!groups[baseDomain].notes.some(n => n.id === note.id)) {
        groups[baseDomain].notes.push(note);
      }
    }
  }

  // Build final group list with global notes first
  const groupList = [];

  // Add global notes group if any exist
  if (globalNotes.length > 0) {
    groupList.push({
      domain: '__global__',
      displayName: 'All Domains',
      notes: globalNotes,
      isGlobal: true
    });
  }

  // Add sorted domain groups
  groupList.push(...Object.values(groups).sort((a, b) =>
    a.domain.localeCompare(b.domain)
  ));

  if (groupList.length === 0) {
    content.innerHTML = searchQuery
      ? '<div class="index-empty">No matching notes</div>'
      : '<div class="index-empty">No notes yet</div>';
  } else {
    content.innerHTML = groupList.map(group => {
      const noteCount = group.notes.length;
      // Check if this domain should be expanded (persisted state)
      const isExpanded = state.expandedDomains.has(group.domain);
      const displayName = group.displayName || group.domain;

      // Icon: globe for global, favicon for domain
      const groupIcon = group.isGlobal
        ? `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
             <circle cx="12" cy="12" r="10"/>
             <path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
           </svg>`
        : `<img class="index-domain-favicon" src="${getFaviconUrl(group.domain)}" alt="">`;

      // Visit button only for non-global groups
      const visitBtn = group.isGlobal ? '' : `
        <button class="icon-btn visit-btn" title="Visit">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3"/>
          </svg>
        </button>
      `;

      return `
      <div class="index-domain${isExpanded ? ' expanded' : ''}${group.isGlobal ? ' global' : ''}" data-domain="${escapeHtml(group.domain)}">
        <div class="index-domain-header">
          <div class="index-domain-info">
            ${groupIcon}
            <span class="index-domain-name">${escapeHtml(displayName)}</span>
            <span class="index-domain-count">${noteCount} note${noteCount !== 1 ? 's' : ''}</span>
          </div>
          <div class="index-domain-actions">
            ${visitBtn}
          </div>
        </div>
        <div class="index-domain-notes">
          ${group.notes.map(note => {
            const rawTitle = getNoteTitle(note) || 'Untitled note';
            // Render title as markdown if rendering is enabled
            const title = state.renderEnabled ? renderMarkdownInline(rawTitle) : escapeHtml(rawTitle);

            return `
            <div class="index-note" data-note-id="${note.id}">
              <span class="index-note-title">${title}</span>
              <div class="index-note-actions">
                <button class="icon-btn index-note-menu-btn" title="Domain options" data-group-domain="${escapeHtml(group.domain)}">
                  <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/>
                  </svg>
                </button>
              </div>
            </div>
            `;
          }).join('')}
        </div>
      </div>
    `}).join('');

    // Add click handlers
    content.querySelectorAll('.index-domain-header').forEach(header => {
      header.addEventListener('click', (e) => {
        if (e.target.closest('.icon-btn')) return;
        const domainEl = header.closest('.index-domain');
        const domain = domainEl.dataset.domain;
        domainEl.classList.toggle('expanded');

        // Persist expansion state
        if (domainEl.classList.contains('expanded')) {
          state.expandedDomains.add(domain);
        } else {
          state.expandedDomains.delete(domain);
        }
      });
    });

    content.querySelectorAll('.visit-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const domain = btn.closest('.index-domain').dataset.domain;
        chrome.runtime.sendMessage({ type: 'OPEN_URL', url: `https://${domain}` });
      });
    });

    content.querySelectorAll('.index-note-menu-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const noteEl = btn.closest('.index-note');
        const noteId = noteEl.dataset.noteId;
        const groupDomain = btn.dataset.groupDomain;
        showNoteDropdown(noteId, groupDomain, btn);
      });
    });
  }

  // Update storage indicator
  await updateStorageIndicator();
}

async function updateStorageIndicator() {
  const bytes = await getSyncStorageUsage();
  const maxBytes = 102400; // 100KB
  const percentage = Math.min(100, (bytes / maxBytes) * 100);
  const kb = (bytes / 1024).toFixed(1);
  
  const fill = document.getElementById('storageFill');
  const text = document.getElementById('storageText');
  
  fill.style.width = percentage + '%';
  fill.classList.remove('warning', 'danger');
  if (percentage > 90) {
    fill.classList.add('danger');
  } else if (percentage > 70) {
    fill.classList.add('warning');
  }
  
  text.textContent = `${kb}KB / 100KB`;
}

// Store original settings for reverting on cancel
let originalSettings = null;

function openSettingsModal() {
  // Save original settings for potential revert
  originalSettings = {
    theme: state.settings.theme || 'dark',
    fontFamily: state.settings.fontFamily || 'system',
    fontSize: state.settings.fontSize || 'medium'
  };

  // Set sync checkbox
  document.getElementById('defaultSyncCheckbox').checked = state.settings.defaultSyncEnabled;

  // Set render checkbox
  document.getElementById('renderCheckbox').checked = state.renderEnabled;

  // Set checkbox emoji setting
  document.getElementById('checkboxEmojiCheckbox').checked = state.settings.checkboxEmoji || false;

  // Set theme buttons
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.theme === (state.settings.theme || 'dark'));
  });

  // Set font and size selects
  document.getElementById('fontSelect').value = state.settings.fontFamily || 'system';
  document.getElementById('sizeSelect').value = state.settings.fontSize || 'medium';

  showModal('settingsModal');
}

function closeSettingsModal(save = false) {
  if (!save && originalSettings) {
    // Revert to original settings
    state.settings.theme = originalSettings.theme;
    state.settings.fontFamily = originalSettings.fontFamily;
    state.settings.fontSize = originalSettings.fontSize;
    applySettings();
  }
  originalSettings = null;
  hideModal('settingsModal');
}

function previewSettings() {
  // Apply current UI selections as preview
  const selectedTheme = document.querySelector('.theme-btn.selected');
  if (selectedTheme) {
    state.settings.theme = selectedTheme.dataset.theme;
  }
  state.settings.fontFamily = document.getElementById('fontSelect').value;
  state.settings.fontSize = document.getElementById('sizeSelect').value;
  applySettings();
}

function saveSettingsModal() {
  state.settings.defaultSyncEnabled = document.getElementById('defaultSyncCheckbox').checked;
  state.settings.fontFamily = document.getElementById('fontSelect').value;
  state.settings.fontSize = document.getElementById('sizeSelect').value;
  state.settings.checkboxEmoji = document.getElementById('checkboxEmojiCheckbox').checked;
  // Theme is already set via button clicks (and previewed)

  // Update render state
  state.renderEnabled = document.getElementById('renderCheckbox').checked;

  saveSettings();
  applySettings();
  closeSettingsModal(true);  // Close with save=true (no revert)
  render();  // Re-render to apply rendering changes
}

// Store pending domain addition info
let pendingDomainAddition = null;

function showAddDomainConfirmation(domain, note) {
  pendingDomainAddition = { domain, noteId: note.id };
  document.getElementById('addDomainName').textContent = domain;
  showModal('addDomainModal');
}

async function confirmAddDomain() {
  if (pendingDomainAddition) {
    const note = state.notes.find(n => n.id === pendingDomainAddition.noteId);
    if (note && !note.filters.includes(pendingDomainAddition.domain)) {
      note.filters.push(pendingDomainAddition.domain);
      await saveNote(note);

      // Update the Options modal filters input if still open
      const optionsModal = document.getElementById('optionsModal');
      if (optionsModal && optionsModal.classList.contains('visible') && state.editingNoteId === note.id) {
        document.getElementById('filtersInput').value = note.filters.join(', ');
      }

      render();
    }
  }
  pendingDomainAddition = null;
  hideModal('addDomainModal');
}

function cancelAddDomain() {
  pendingDomainAddition = null;
  hideModal('addDomainModal');
}

// ============================================================================
// EXPORT/IMPORT
// ============================================================================

function exportNotes(scope = 'all') {
  let notesToExport;

  if (scope === 'current' && state.currentDomain) {
    notesToExport = getVisibleNotes();
  } else {
    notesToExport = state.notes;
  }

  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    notes: notesToExport
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `domain-notes-${scope}-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function importNotes(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);

    if (!data.notes || !Array.isArray(data.notes)) {
      alert('Invalid notes file');
      return;
    }

    const existingIds = new Set(state.notes.map(n => n.id));
    let imported = 0;

    for (const note of data.notes) {
      if (!existingIds.has(note.id)) {
        state.notes.push(note);
        imported++;
      }
    }

    if (imported > 0) {
      await persistNotes();
      await renderIndexContent();
    }

    alert(`Imported ${imported} new notes (${data.notes.length - imported} duplicates skipped)`);
  } catch (e) {
    console.error('Import failed:', e);
    alert('Failed to import notes. Please check the file format.');
  }
}

// ============================================================================
// MARKDOWN/LATEX RENDERING
// ============================================================================

function renderMarkdown(content) {
  if (!content) return '';

  // Check if marked is available
  if (typeof marked === 'undefined') {
    return escapeHtml(content).replace(/\n/g, '<br>');
  }

  // Parse markdown
  const html = marked.parse(content, { breaks: true });

  // Create temp element to render KaTeX if available
  const temp = document.createElement('div');
  temp.innerHTML = html;

  // Render LaTeX with KaTeX if available
  if (typeof renderMathInElement !== 'undefined') {
    renderMathInElement(temp, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false
    });
  }

  return temp.innerHTML;
}

function renderMarkdownInline(content) {
  if (!content) return '';

  // Check if marked is available
  if (typeof marked === 'undefined') {
    return escapeHtml(content);
  }

  // Capture leading whitespace before processing
  const leadingWhitespace = content.match(/^(\s*)/)[1];

  // Strip markdown header prefixes (# ## ### etc.) for cleaner title display
  let processedContent = content.replace(/^#{1,6}\s+/, '');

  // If we stripped a header, recalculate leading whitespace
  const finalLeadingWhitespace = processedContent.match(/^(\s*)/)[1];

  // Parse as inline markdown (no block elements)
  const html = marked.parseInline(processedContent.trim());

  // Create temp element to render KaTeX if available
  const temp = document.createElement('span');
  temp.innerHTML = html;

  // Render LaTeX with KaTeX if available
  if (typeof renderMathInElement !== 'undefined') {
    renderMathInElement(temp, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false
    });
  }

  // Restore leading whitespace (convert spaces to &nbsp; for HTML)
  const preservedWhitespace = finalLeadingWhitespace.replace(/ /g, '&nbsp;');
  return preservedWhitespace + temp.innerHTML;
}

// ============================================================================
// FORMATTING SHORTCUTS
// ============================================================================

function toggleMarkdownFormat(textarea, marker) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const value = textarea.value;

  if (start === end) {
    // No selection - apply to current line
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = value.indexOf('\n', start);
    if (lineEnd === -1) lineEnd = value.length;

    const line = value.substring(lineStart, lineEnd);
    const markerLen = marker.length;

    // Check if line is already wrapped
    if (line.startsWith(marker) && line.endsWith(marker) && line.length >= markerLen * 2) {
      // Remove markers
      const unwrapped = line.slice(markerLen, -markerLen);
      textarea.value = value.substring(0, lineStart) + unwrapped + value.substring(lineEnd);
      textarea.selectionStart = textarea.selectionEnd = Math.max(lineStart, start - markerLen);
    } else {
      // Add markers
      const wrapped = marker + line + marker;
      textarea.value = value.substring(0, lineStart) + wrapped + value.substring(lineEnd);
      textarea.selectionStart = textarea.selectionEnd = start + markerLen;
    }
  } else {
    // Has selection
    const selected = value.substring(start, end);
    const markerLen = marker.length;

    // Check if selection is already wrapped
    if (selected.startsWith(marker) && selected.endsWith(marker) && selected.length >= markerLen * 2) {
      // Remove markers
      const unwrapped = selected.slice(markerLen, -markerLen);
      textarea.value = value.substring(0, start) + unwrapped + value.substring(end);
      textarea.selectionStart = start;
      textarea.selectionEnd = end - markerLen * 2;
    } else {
      // Add markers
      const wrapped = marker + selected + marker;
      textarea.value = value.substring(0, start) + wrapped + value.substring(end);
      textarea.selectionStart = start;
      textarea.selectionEnd = end + markerLen * 2;
    }
  }

  // Trigger input event for saving
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function insertLink(textarea) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const value = textarea.value;

  if (start === end) {
    // No selection - insert template with cursor in brackets
    const template = '[](url)';
    textarea.value = value.substring(0, start) + template + value.substring(end);
    // Position cursor inside the brackets
    textarea.selectionStart = textarea.selectionEnd = start + 1;
  } else {
    // Has selection - wrap selection as link text
    const selected = value.substring(start, end);
    const link = '[' + selected + '](url)';
    textarea.value = value.substring(0, start) + link + value.substring(end);
    // Position cursor inside (url), selecting "url"
    const urlStart = start + selected.length + 3; // after ](
    textarea.selectionStart = urlStart;
    textarea.selectionEnd = urlStart + 3; // select "url"
  }

  // Trigger input event for saving
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function insertLatexTemplate(textarea, template, selectStart, selectLen) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const value = textarea.value;
  const selected = value.substring(start, end);

  // If there's selected text and template has a placeholder, replace first placeholder
  let finalTemplate = template;
  let finalSelectStart = selectStart;
  let finalSelectLen = selectLen;

  if (selected && template.includes('{placeholder}')) {
    // Replace first placeholder with selection
    finalTemplate = template.replace('{placeholder}', selected);
    // Adjust selection to next placeholder or end
    const nextPlaceholder = finalTemplate.indexOf('{');
    if (nextPlaceholder !== -1) {
      const nextEnd = finalTemplate.indexOf('}', nextPlaceholder);
      finalSelectStart = nextPlaceholder + 1;
      finalSelectLen = nextEnd - nextPlaceholder - 1;
    } else {
      finalSelectStart = finalTemplate.length;
      finalSelectLen = 0;
    }
  }

  textarea.value = value.substring(0, start) + finalTemplate + value.substring(end);
  textarea.selectionStart = start + finalSelectStart;
  textarea.selectionEnd = start + finalSelectStart + finalSelectLen;

  // Trigger input event for saving
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

// ============================================================================
// UTILITIES
// ============================================================================

function getFaviconUrl(domain) {
  return `https://www.google.com/s2/favicons?domain=${domain}&sz=16`;
}

// ============================================================================
// INDEX NOTE DROPDOWN
// ============================================================================

function showNoteDropdown(noteId, groupDomain, buttonEl) {
  const note = state.notes.find(n => n.id === noteId);
  if (!note) return;

  // Close any existing dropdown
  hideNoteDropdown();

  const dropdown = document.getElementById('indexNoteDropdown');
  dropdown.innerHTML = '';

  // Check if this is a global note (no filters)
  const isGlobal = !note.filters || note.filters.length === 0;

  // "Add current domain" option
  // For global notes: always show if we have a current domain
  // For domain notes: only if note doesn't already have current domain
  const currentBaseDomain = state.currentDomain ? getBaseDomain(state.currentDomain) : null;
  const noteHasCurrentDomain = !isGlobal && currentBaseDomain && (note.filters || []).some(f =>
    f === state.currentDomain || getBaseDomain(f) === currentBaseDomain
  );

  if (state.currentDomain && (isGlobal || !noteHasCurrentDomain)) {
    const addItem = document.createElement('button');
    addItem.className = 'dropdown-item add-current-domain';
    addItem.innerHTML = `
      <img class="dropdown-favicon" src="${getFaviconUrl(state.currentDomain)}" alt="">
      <span>Add <strong>${escapeHtml(state.currentDomain)}</strong></span>
    `;
    addItem.addEventListener('click', async () => {
      if (!note.filters) note.filters = [];
      note.filters.push(state.currentDomain);
      await saveNote(note);
      hideNoteDropdown();
      renderIndexContent(document.getElementById('indexSearch').value);
    });
    dropdown.appendChild(addItem);
  }

  // "Remove" options only for non-global notes
  // (Global notes have no domains to remove)
  if (!isGlobal) {
    // Get unique base domains from the note's filters
    const noteDomains = new Set();
    for (const filter of note.filters || []) {
      noteDomains.add(getBaseDomain(filter));
    }

    // Add a remove option for each domain
    for (const domain of noteDomains) {
      const removeItem = document.createElement('button');
      removeItem.className = 'dropdown-item remove-group-domain danger';
      removeItem.innerHTML = `
        <img class="dropdown-favicon" src="${getFaviconUrl(domain)}" alt="">
        <span>Remove <strong>${escapeHtml(domain)}</strong></span>
      `;
      removeItem.addEventListener('click', async () => {
        // Remove all filters matching this domain
        note.filters = note.filters.filter(f => getBaseDomain(f) !== domain);
        await saveNote(note);
        hideNoteDropdown();
        renderIndexContent(document.getElementById('indexSearch').value);
      });
      dropdown.appendChild(removeItem);
    }
  }

  // Position dropdown near button
  const rect = buttonEl.getBoundingClientRect();
  dropdown.style.top = rect.bottom + 4 + 'px';
  dropdown.style.left = Math.min(rect.left, window.innerWidth - 200) + 'px';

  dropdown.classList.add('visible');

  // Close on outside click
  setTimeout(() => {
    document.addEventListener('click', handleDropdownOutsideClick);
  }, 0);
}

function hideNoteDropdown() {
  const dropdown = document.getElementById('indexNoteDropdown');
  if (dropdown) {
    dropdown.classList.remove('visible');
  }
  document.removeEventListener('click', handleDropdownOutsideClick);
}

function handleDropdownOutsideClick(e) {
  const dropdown = document.getElementById('indexNoteDropdown');
  if (dropdown && !dropdown.contains(e.target) && !e.target.closest('.index-note-menu-btn')) {
    hideNoteDropdown();
  }
}

// ============================================================================
// SYMBOL/EMOJI TRANSFORMS
// ============================================================================

function transformCheckboxes(content) {
  if (!content) return content;

  // Checkboxes
  // [ ] or [] → ☐ (unchecked)
  // [x] or [X] → ☑ (checked)

  // Status/markers
  // [*] → ⭐ (star/priority)
  // [-] → ✗ (rejected/cancelled)
  // [>] → → (arrow/next)
  // [!] → ⚠ (important/warning)
  // [?] → ❓ (question)

  // Emoji shortcuts
  // [:)] → 😊 (happy)
  // [:(] → 😞 (sad)
  // [ok] → 👍 (thumbs up)
  // [no] → 👎 (thumbs down)

  return content
    .replace(/\[\s?\]/g, '☐')
    .replace(/\[[xX]\]/g, '☑')
    .replace(/\[\*\]/g, '⭐')
    .replace(/\[-\]/g, '✗')
    .replace(/\[>\]/g, '→')
    .replace(/\[!\]/g, '⚠')
    .replace(/\[\?\]/g, '❓')
    .replace(/\[:\)\]/g, '😊')
    .replace(/\[:\(\]/g, '😞')
    .replace(/\[ok\]/gi, '👍')
    .replace(/\[no\]/gi, '👎');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function preserveLeadingWhitespace(text) {
  // Convert leading spaces to &nbsp; so HTML doesn't collapse them
  return text.replace(/^(\s+)/, (match) => match.replace(/ /g, '&nbsp;'));
}

// ============================================================================
// INITIALIZATION
// ============================================================================

async function init() {
  // Load data
  await loadAllData();

  // Apply saved settings (theme, font, size)
  applySettings();

  // Get current URL
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_CURRENT_URL' });
    if (response?.url) {
      state.currentUrl = response.url;
      state.currentDomain = extractDomain(response.url);
    }
  } catch (e) {
    console.error('Failed to get current URL:', e);
  }

  // Initial render
  render();

  // Listen for URL changes
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'URL_CHANGED') {
      const newDomain = extractDomain(message.url);
      const oldDomain = state.currentDomain;

      // Check if Options modal is open and the note wouldn't appear on the new domain
      const optionsModal = document.getElementById('optionsModal');
      if (optionsModal && optionsModal.classList.contains('visible') && state.editingNoteId) {
        const note = state.notes.find(n => n.id === state.editingNoteId);
        if (note && newDomain && newDomain !== oldDomain) {
          // Check if this note would NOT appear on the new domain
          const wouldAppear = noteMatchesUrl(note, message.url);
          if (!wouldAppear) {
            // Show confirmation modal to add the new domain
            showAddDomainConfirmation(newDomain, note);
          }
        }
      }

      state.currentUrl = message.url;
      state.currentDomain = newDomain;
      render();

      // Re-render index modal if it's open (to update add/remove domain buttons)
      const indexModal = document.getElementById('indexModal');
      if (indexModal && indexModal.classList.contains('visible')) {
        renderIndexContent(document.getElementById('indexSearch').value);
      }
    }
  });

  // Set up modal event listeners
  setupModalListeners();

  // Set up external drop zone (for dragging text from web pages into sidebar)
  setupExternalDropZone();
}

function setupModalListeners() {
  // Options modal
  document.getElementById('optionsModalClose').addEventListener('click', () => hideModal('optionsModal'));
  document.getElementById('saveOptionsBtn').addEventListener('click', saveOptions);
  document.getElementById('deleteNoteBtn').addEventListener('click', () => {
    hideModal('optionsModal');
    showModal('deleteModal');
  });
  document.getElementById('resetSizeBtn').addEventListener('click', () => {
    const note = state.notes.find(n => n.id === state.editingNoteId);
    if (note) {
      delete note.expandedHeight;
      saveNote(note);
      document.getElementById('resetSizeGroup').style.display = 'none';
      render();
    }
  });
  
  // Delete modal
  document.getElementById('deleteModalClose').addEventListener('click', () => hideModal('deleteModal'));
  document.getElementById('cancelDeleteBtn').addEventListener('click', () => hideModal('deleteModal'));
  document.getElementById('confirmDeleteBtn').addEventListener('click', confirmDelete);
  
  // Index modal
  document.getElementById('indexButton').addEventListener('click', openIndexModal);
  document.getElementById('indexModalClose').addEventListener('click', () => {
    hideModal('indexModal');
    document.getElementById('indexSearch').value = '';  // Clear search on close
  });

  // Search in index modal
  document.getElementById('indexSearch').addEventListener('input', (e) => {
    renderIndexContent(e.target.value);
  });

  // Export/Import buttons
  document.getElementById('exportBtn').addEventListener('click', () => {
    hideModal('indexModal');
    showModal('exportModal');
  });

  document.getElementById('importBtn').addEventListener('click', () => {
    document.getElementById('importFileInput').click();
  });

  document.getElementById('importFileInput').addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      importNotes(e.target.files[0]);
      e.target.value = '';  // Reset for next import
    }
  });

  // Export modal
  document.getElementById('exportModalClose').addEventListener('click', () => hideModal('exportModal'));
  document.getElementById('exportAllBtn').addEventListener('click', () => {
    exportNotes('all');
    hideModal('exportModal');
  });
  document.getElementById('exportCurrentBtn').addEventListener('click', () => {
    exportNotes('current');
    hideModal('exportModal');
  });

  // Footer settings button
  document.getElementById('footerSettingsBtn').addEventListener('click', openSettingsModal);

  // Settings modal
  document.getElementById('settingsModalClose').addEventListener('click', () => closeSettingsModal(false));
  document.getElementById('saveSettingsBtn').addEventListener('click', saveSettingsModal);

  // Shortcuts toggle
  document.getElementById('shortcutsToggle').addEventListener('click', () => {
    document.querySelector('.shortcuts-section').classList.toggle('open');
  });

  // Emoji key toggle
  document.getElementById('emojiToggleLabel').addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('emojiKey').classList.toggle('open');
  });

  // Theme button selection with live preview
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      previewSettings();
    });
  });

  // Font and size selection with live preview
  document.getElementById('fontSelect').addEventListener('change', previewSettings);
  document.getElementById('sizeSelect').addEventListener('change', previewSettings);

  // About modal
  document.getElementById('footerAboutBtn').addEventListener('click', () => showModal('aboutModal'));
  document.getElementById('aboutModalClose').addEventListener('click', () => hideModal('aboutModal'));

  // Add Domain confirmation modal
  document.getElementById('addDomainModalClose').addEventListener('click', cancelAddDomain);
  document.getElementById('cancelAddDomainBtn').addEventListener('click', cancelAddDomain);
  document.getElementById('confirmAddDomainBtn').addEventListener('click', confirmAddDomain);

  // Close modals on overlay click
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        // Special handling for settings modal to revert preview
        if (overlay.id === 'settingsModal') {
          closeSettingsModal(false);
        } else {
          overlay.classList.remove('visible');
        }
      }
    });
  });

  // Close modals on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      // Special handling for settings modal to revert preview
      const settingsModal = document.getElementById('settingsModal');
      if (settingsModal && settingsModal.classList.contains('visible')) {
        closeSettingsModal(false);
      }
      document.querySelectorAll('.modal-overlay.visible').forEach(modal => {
        if (modal.id !== 'settingsModal') {  // Already handled above
          modal.classList.remove('visible');
        }
      });
    }
  });
}

function setupExternalDropZone() {
  const container = document.getElementById('notesContainer');

  // Allow drops on the notes container
  container.addEventListener('dragover', (e) => {
    // Only show drop indicator for external drags (not internal reordering)
    if (!state.draggedNoteId) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      container.classList.add('external-drag-over');
    }
  });

  container.addEventListener('dragleave', (e) => {
    // Only remove if leaving the container entirely
    if (!container.contains(e.relatedTarget)) {
      container.classList.remove('external-drag-over');
    }
  });

  container.addEventListener('drop', (e) => {
    container.classList.remove('external-drag-over');

    // Only handle external drops (not internal reordering)
    if (state.draggedNoteId) return;

    const text = e.dataTransfer.getData('text/plain');
    if (text && text.trim()) {
      // Skip if this text matches an existing note's content (prevents duplicates from internal drags)
      const isDuplicate = state.notes.some(n => n.content === text || n.content === text.trim());
      if (isDuplicate) return;

      e.preventDefault();

      // Create a new note with the dropped text
      const note = createNewNote(text.trim());
      note.isExpanded = true;
      state.notes.push(note);
      saveNote(note);
      render();

      // Focus the new note's textarea
      setTimeout(() => {
        const newCard = document.querySelector(`[data-note-id="${note.id}"]`);
        if (newCard) {
          newCard.querySelector('.note-textarea').focus();
        }
      }, 50);
    }
  });
}

// Start the app
document.addEventListener('DOMContentLoaded', init);
