// Domain Notes - Render Module
// DOM rendering and UI updates

import { SVG_ICONS, SAVE_DEBOUNCE_MS } from './constants.js';
import {
  getNotes, setNotes, getSettings, getCurrentDomain,
  getRenderEnabled, getEditingNoteId
} from './state.js';
import { saveNote } from './storage.js';
import { getVisibleNotes } from './domain.js';
import { createNewNote, getNoteTitle, getNoteExcerpt } from './notes.js';
import { renderMarkdown, renderMarkdownInline } from './markdown.js';
import { handleKeyboardShortcuts, transformCheckboxes } from './formatting.js';
import { setupDragDropHandlers } from './dragdrop.js';
import { openOptionsModal, openDeleteModal } from './modals.js';
import { escapeHtml, preserveLeadingWhitespace } from './utils.js';

// Main render functions
export function render() {
  renderCurrentDomain();
  renderNotes();
}

export function renderCurrentDomain() {
  const el = document.getElementById('currentDomain');
  el.textContent = getCurrentDomain() || '\u2014';
}

export function renderNotes() {
  const container = document.getElementById('notesContainer');
  const visibleNotes = getVisibleNotes();

  container.innerHTML = '';

  if (visibleNotes.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        ${SVG_ICONS.emptyNote}
        <p>No notes for this domain yet</p>
      </div>
    `;
  } else {
    const expandedCount = visibleNotes.filter(n => n.isExpanded).length;

    visibleNotes.forEach((note, index) => {
      const card = createNoteCard(note);

      if (note.isExpanded && note.expandedHeight && expandedCount > 1) {
        card.style.flex = 'none';
        card.style.height = note.expandedHeight + 'px';
      } else if (!note.isExpanded) {
        card.style.flex = '';
        card.style.height = '';
      }

      container.appendChild(card);

      if (note.isExpanded) {
        const remainingNotes = visibleNotes.slice(index + 1);
        const hasMoreExpandedAfter = remainingNotes.some(n => n.isExpanded);
        if (hasMoreExpandedAfter) {
          container.appendChild(createResizeHandle(note));
        }
      }
    });
  }

  container.appendChild(createNewNoteCard());
}

function createNoteCard(note) {
  const card = document.createElement('div');
  card.className = 'note-card' + (note.isExpanded ? ' expanded' : '');
  card.dataset.noteId = note.id;

  const title = getNoteTitle(note);
  const excerpt = getNoteExcerpt(note);
  const settings = getSettings();
  const renderEnabled = getRenderEnabled();

  const syncBadge = note.syncEnabled ? `
    <span class="sync-badge" title="Synced across devices">
      ${SVG_ICONS.sync}
    </span>
  ` : '';

  const showRendered = renderEnabled && note.isExpanded;

  const renderedTitle = renderEnabled && title
    ? renderMarkdownInline(title)
    : (title ? preserveLeadingWhitespace(escapeHtml(title)) : 'Untitled note');

  card.innerHTML = `
    <div class="note-card-header">
      <div class="drag-handle">
        ${SVG_ICONS.dragHandle}
      </div>
      <div class="note-preview">
        <div class="note-title ${!title ? 'empty' : ''}">${renderedTitle}${syncBadge}</div>
        ${excerpt ? `<div class="note-excerpt">${escapeHtml(excerpt)}</div>` : ''}
      </div>
      <div class="note-actions">
        <button class="icon-btn danger delete-btn" title="Delete">
          ${SVG_ICONS.trash}
        </button>
        <button class="icon-btn options-btn" title="Options">
          ${SVG_ICONS.options}
        </button>
      </div>
    </div>
    <div class="note-content">
      <textarea class="note-textarea" placeholder="Start typing..." style="${showRendered ? 'display: none;' : ''}">${escapeHtml(note.content || '')}</textarea>
      ${showRendered ? `<div class="note-rendered">${renderMarkdown(note.content || '')}</div>` : ''}
    </div>
  `;

  // Event listeners
  setupNoteCardEvents(card, note);

  return card;
}

function setupNoteCardEvents(card, note) {
  const header = card.querySelector('.note-card-header');

  header.addEventListener('click', (e) => {
    if (e.target.closest('.icon-btn') || e.target.closest('.drag-handle')) return;

    if (e.shiftKey) {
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

      if (!wasExpanded) {
        setTimeout(() => {
          const expandedCard = document.querySelector(`[data-note-id="${note.id}"]`);
          if (expandedCard) {
            expandedCard.querySelector('.note-textarea')?.focus();
          }
        }, 50);
      }
    } else {
      note.isExpanded = !note.isExpanded;
      saveNote(note);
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
    saveTimeout = setTimeout(async () => {
      const result = await saveNote(note);
      if (result && result.deleted) {
        render();
      }
    }, SAVE_DEBOUNCE_MS);
    updateNotePreview(card, note);
  });

  textarea.addEventListener('keydown', (e) => {
    handleKeyboardShortcuts(e, textarea);
  });

  // Handle focus/blur for rendered view toggle
  if (rendered) {
    rendered.addEventListener('click', (e) => {
      // Check if clicking a link - let it navigate without entering edit mode
      const link = e.target.closest('a');
      if (link) {
        e.stopPropagation();
        return; // Let default link behavior happen
      }

      // Check if clicking a checkbox toggle
      const checkbox = e.target.closest('.checkbox-toggle');
      if (checkbox) {
        e.stopPropagation();
        toggleCheckbox(note, checkbox, rendered, textarea, card);
        return;
      }

      // Check if clicking a strikethrough toggle icon
      const strikeIcon = e.target.closest('.strike-icon');
      if (strikeIcon) {
        e.stopPropagation();
        toggleStrikethrough(strikeIcon);
        return;
      }

      // Check if clicking a collapse toggle
      const collapseToggle = e.target.closest('.collapse-toggle');
      if (collapseToggle) {
        e.stopPropagation();
        toggleCollapsible(collapseToggle);
        return;
      }

      // Check if clicking a code copy button
      const codeCopyBtn = e.target.closest('.code-copy-btn');
      if (codeCopyBtn) {
        e.stopPropagation();
        copyCodeBlock(codeCopyBtn);
        return;
      }

      // Check if clicking a math copy button
      const mathCopyBtn = e.target.closest('.math-copy-btn');
      if (mathCopyBtn) {
        e.stopPropagation();
        copyMathLatex(mathCopyBtn);
        return;
      }

      // Check if clicking an image link (lightbox trigger)
      const imageLink = e.target.closest('.image-link');
      if (imageLink) {
        e.stopPropagation();
        openImageLightbox(imageLink.dataset.src);
        return;
      }

      // Otherwise, enter edit mode
      rendered.style.display = 'none';
      textarea.style.display = '';
      textarea.focus();
    });

    textarea.addEventListener('blur', () => {
      handleTextareaBlur(textarea, note, card, rendered);
    });
  } else {
    textarea.addEventListener('blur', () => {
      handleTextareaBlur(textarea, note, card, null);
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

  // Setup drag and drop
  setupDragDropHandlers(card, render);
}

async function handleTextareaBlur(textarea, note, card, rendered) {
  const settings = getSettings();

  // Transform checkboxes if enabled
  if (settings.checkboxEmoji) {
    const transformed = transformCheckboxes(textarea.value, settings);
    if (transformed !== textarea.value) {
      textarea.value = transformed;
      note.content = transformed;
      updateNotePreview(card, note);
    }
  }

  // Clear isNew flag on blur - if note is still empty, it will be deleted
  if (note.isNew) {
    delete note.isNew;
  }

  // Save and check if note was deleted (empty notes auto-delete)
  note.content = textarea.value;
  const result = await saveNote(note);
  if (result && result.deleted) {
    render();
    return;
  }

  // Show rendered view if enabled
  if (rendered && getRenderEnabled()) {
    textarea.style.display = 'none';
    rendered.innerHTML = renderMarkdown(textarea.value);
    rendered.style.display = '';
  }
}

// Toggle checkbox state when clicked in rendered view
async function toggleCheckbox(note, checkboxEl, rendered, textarea, card) {
  const isChecked = checkboxEl.dataset.checked === 'true';
  const index = parseInt(checkboxEl.dataset.index, 10);

  // Find the nth checkbox in raw content
  const content = note.content;
  let count = 0;
  let pos = -1;

  for (let i = 0; i < content.length; i++) {
    if (content[i] === '☐' || content[i] === '☑') {
      if (count === index) {
        pos = i;
        break;
      }
      count++;
    }
  }

  if (pos === -1) return; // Not found

  // Swap the character
  const newChar = isChecked ? '☐' : '☑';
  note.content = content.substring(0, pos) + newChar + content.substring(pos + 1);

  // Update textarea (in case user clicks into edit mode later)
  textarea.value = note.content;

  // Save without transform (already has Unicode checkboxes)
  await saveNote(note, { skipTransform: true });

  // Re-render the view
  rendered.innerHTML = renderMarkdown(note.content);

  // Update preview title/excerpt
  updateNotePreview(card, note);
}

// Toggle strikethrough visual state (ephemeral, not persisted)
function toggleStrikethrough(iconEl) {
  const container = iconEl.closest('.strikethrough-toggle');
  const isStruck = container.dataset.struck === 'true';
  container.dataset.struck = isStruck ? 'false' : 'true';
}

// Toggle collapsible section
function toggleCollapsible(toggleEl) {
  const container = toggleEl.closest('.collapsible');
  const isCollapsed = container.dataset.collapsed === 'true';
  container.dataset.collapsed = isCollapsed ? 'false' : 'true';
}

// Copy code block content to clipboard
async function copyCodeBlock(btn) {
  const wrapper = btn.closest('.code-block-wrapper');
  const code = wrapper.querySelector('code').textContent;
  try {
    await navigator.clipboard.writeText(code);
    btn.textContent = 'Copied!';
    setTimeout(() => btn.textContent = 'Copy', 1500);
  } catch (err) {
    console.error('Failed to copy code:', err);
  }
}

// Copy LaTeX source to clipboard
async function copyMathLatex(btn) {
  const container = btn.closest('[data-latex]');
  const latex = container.dataset.latex;
  try {
    await navigator.clipboard.writeText(latex);
    btn.textContent = '✓';
    setTimeout(() => btn.textContent = '📋', 1500);
  } catch (err) {
    console.error('Failed to copy LaTeX:', err);
  }
}

// Open image lightbox
function openImageLightbox(src) {
  const lightbox = document.getElementById('imageLightbox');
  if (!lightbox) return;
  const img = lightbox.querySelector('img');
  img.src = src;
  lightbox.classList.add('active');
}

// Close image lightbox (exported for use in index.js)
export function closeLightbox() {
  const lightbox = document.getElementById('imageLightbox');
  if (lightbox) {
    lightbox.classList.remove('active');
    const img = lightbox.querySelector('img');
    img.src = '';
  }
}

export function updateNotePreview(card, note) {
  const titleEl = card.querySelector('.note-title');
  const excerptEl = card.querySelector('.note-excerpt');
  const title = getNoteTitle(note);
  const excerpt = getNoteExcerpt(note);
  const renderEnabled = getRenderEnabled();

  const syncBadge = titleEl.querySelector('.sync-badge');

  const renderedTitle = renderEnabled && title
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
    ${SVG_ICONS.plus}
    <span>New Note</span>
  `;

  card.addEventListener('click', () => {
    const note = createNewNote();
    note.isExpanded = true;
    const notes = getNotes();
    notes.push(note);
    setNotes(notes);
    saveNote(note);
    render();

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
      noteAbove.expandedHeight = cardAbove.offsetHeight;
      saveNote(noteAbove);
    }
  }

  return handle;
}

// Apply settings (theme, font, size)
export function applySettings() {
  const settings = getSettings();
  const { theme, fontFamily, fontSize } = settings;

  document.body.classList.remove(
    'theme-light', 'theme-green', 'theme-yellow', 'theme-pink',
    'font-serif', 'font-mono',
    'size-small', 'size-large'
  );

  if (theme && theme !== 'dark') {
    document.body.classList.add(`theme-${theme}`);
  }

  if (fontFamily && fontFamily !== 'system') {
    document.body.classList.add(`font-${fontFamily}`);
  }

  if (fontSize && fontSize !== 'medium') {
    document.body.classList.add(`size-${fontSize}`);
  }
}
