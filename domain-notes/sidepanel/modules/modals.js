// Domain Notes - Modals Module
// Modal show/hide and modal-specific logic

import { CHROME_SYNC_MAX_BYTES } from './constants.js';
import {
  getState, getNotes, setNotes, getSettings, setSettings,
  getEditingNoteId, setEditingNoteId,
  getRenderEnabled, setRenderEnabled,
  getCurrentDomain, getExpandedDomains, toggleExpandedDomain
} from './state.js';
import { saveNote, deleteNote, saveSettings, getSyncStorageUsage } from './storage.js';
import { getBaseDomain, searchNotes, noteMatchesUrl, getFaviconUrl } from './domain.js';
import { getNoteTitle, findNoteById } from './notes.js';
import { renderMarkdownInline } from './markdown.js';
import { escapeHtml } from './utils.js';

// Store original settings for reverting on cancel
let originalSettings = null;

// Store pending domain addition info
let pendingDomainAddition = null;

export function showModal(id) {
  document.getElementById(id).classList.add('visible');
}

export function hideModal(id) {
  document.getElementById(id).classList.remove('visible');
}

// Options Modal
export function openOptionsModal(note) {
  setEditingNoteId(note.id);

  const filtersInput = document.getElementById('filtersInput');
  const syncCheckbox = document.getElementById('syncCheckbox');
  const resetSizeGroup = document.getElementById('resetSizeGroup');

  filtersInput.value = (note.filters || []).join(', ');
  syncCheckbox.checked = note.syncEnabled || false;

  // Show reset size button only if note has custom height
  resetSizeGroup.style.display = note.expandedHeight ? 'block' : 'none';

  showModal('optionsModal');
}

export async function saveOptions(render) {
  const note = findNoteById(getEditingNoteId());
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

  await saveNote(note);
  hideModal('optionsModal');
  render();
}

// Delete Modal
export function openDeleteModal(note) {
  setEditingNoteId(note.id);
  showModal('deleteModal');
}

export async function confirmDelete(render) {
  const editingNoteId = getEditingNoteId();
  if (editingNoteId) {
    await deleteNote(editingNoteId);
    setEditingNoteId(null);
    hideModal('deleteModal');
    hideModal('optionsModal');
    render();
  }
}

// Index Modal
export async function openIndexModal() {
  await renderIndexContent();
  showModal('indexModal');
}

export async function renderIndexContent(searchQuery = '') {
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
    const expandedDomains = getExpandedDomains();
    const renderEnabled = getRenderEnabled();

    content.innerHTML = groupList.map(group => {
      const noteCount = group.notes.length;
      const isExpanded = expandedDomains.has(group.domain);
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
            const title = renderEnabled ? renderMarkdownInline(rawTitle) : escapeHtml(rawTitle);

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
        toggleExpandedDomain(domain);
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
  const percentage = Math.min(100, (bytes / CHROME_SYNC_MAX_BYTES) * 100);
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

// Note Dropdown (in Index Modal)
export function showNoteDropdown(noteId, groupDomain, buttonEl) {
  const note = findNoteById(noteId);
  if (!note) return;

  hideNoteDropdown();

  const dropdown = document.getElementById('indexNoteDropdown');
  dropdown.innerHTML = '';

  const isGlobal = !note.filters || note.filters.length === 0;
  const currentDomain = getCurrentDomain();
  const currentBaseDomain = currentDomain ? getBaseDomain(currentDomain) : null;
  const noteHasCurrentDomain = !isGlobal && currentBaseDomain && (note.filters || []).some(f =>
    f === currentDomain || getBaseDomain(f) === currentBaseDomain
  );

  if (currentDomain && (isGlobal || !noteHasCurrentDomain)) {
    const addItem = document.createElement('button');
    addItem.className = 'dropdown-item add-current-domain';
    addItem.innerHTML = `
      <img class="dropdown-favicon" src="${getFaviconUrl(currentDomain)}" alt="">
      <span>Add <strong>${escapeHtml(currentDomain)}</strong></span>
    `;
    addItem.addEventListener('click', async () => {
      if (!note.filters) note.filters = [];
      note.filters.push(currentDomain);
      await saveNote(note);
      hideNoteDropdown();
      renderIndexContent(document.getElementById('indexSearch').value);
    });
    dropdown.appendChild(addItem);
  }

  if (!isGlobal) {
    const noteDomains = new Set();
    for (const filter of note.filters || []) {
      noteDomains.add(getBaseDomain(filter));
    }

    for (const domain of noteDomains) {
      const removeItem = document.createElement('button');
      removeItem.className = 'dropdown-item remove-group-domain danger';
      removeItem.innerHTML = `
        <img class="dropdown-favicon" src="${getFaviconUrl(domain)}" alt="">
        <span>Remove <strong>${escapeHtml(domain)}</strong></span>
      `;
      removeItem.addEventListener('click', async () => {
        note.filters = note.filters.filter(f => getBaseDomain(f) !== domain);
        await saveNote(note);
        hideNoteDropdown();
        renderIndexContent(document.getElementById('indexSearch').value);
      });
      dropdown.appendChild(removeItem);
    }
  }

  const rect = buttonEl.getBoundingClientRect();
  dropdown.style.top = rect.bottom + 4 + 'px';
  dropdown.style.left = Math.min(rect.left, window.innerWidth - 200) + 'px';

  dropdown.classList.add('visible');

  setTimeout(() => {
    document.addEventListener('click', handleDropdownOutsideClick);
  }, 0);
}

export function hideNoteDropdown() {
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

// Settings Modal
export function openSettingsModal() {
  const settings = getSettings();

  originalSettings = {
    theme: settings.theme || 'dark',
    fontFamily: settings.fontFamily || 'system',
    fontSize: settings.fontSize || 'medium'
  };

  document.getElementById('defaultSyncCheckbox').checked = settings.defaultSyncEnabled;
  document.getElementById('renderCheckbox').checked = getRenderEnabled();
  document.getElementById('checkboxEmojiCheckbox').checked = settings.checkboxEmoji || false;
  document.getElementById('mathConversionCheckbox').checked = settings.mathConversion || false;

  // Precision settings
  const mathEnabled = settings.mathConversion || false;
  const precisionGroup = document.getElementById('precisionGroup');
  const decimalPrecisionCheckbox = document.getElementById('decimalPrecisionCheckbox');
  const decimalPlacesInput = document.getElementById('decimalPlacesInput');

  precisionGroup.style.display = mathEnabled ? 'flex' : 'none';
  decimalPrecisionCheckbox.checked = settings.decimalPrecision || false;
  decimalPlacesInput.value = settings.decimalPlaces ?? 2;
  decimalPlacesInput.disabled = !settings.decimalPrecision;

  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.theme === (settings.theme || 'dark'));
  });

  document.getElementById('fontSelect').value = settings.fontFamily || 'system';
  document.getElementById('sizeSelect').value = settings.fontSize || 'medium';

  showModal('settingsModal');
}

export function closeSettingsModal(save, applySettings) {
  if (!save && originalSettings) {
    const settings = getSettings();
    settings.theme = originalSettings.theme;
    settings.fontFamily = originalSettings.fontFamily;
    settings.fontSize = originalSettings.fontSize;
    setSettings(settings);
    applySettings();
  }
  originalSettings = null;
  hideModal('settingsModal');
}

export function previewSettings(applySettings) {
  const settings = getSettings();
  const selectedTheme = document.querySelector('.theme-btn.selected');
  if (selectedTheme) {
    settings.theme = selectedTheme.dataset.theme;
  }
  settings.fontFamily = document.getElementById('fontSelect').value;
  settings.fontSize = document.getElementById('sizeSelect').value;
  setSettings(settings);
  applySettings();
}

export async function saveSettingsModal(applySettings, render) {
  const settings = getSettings();
  settings.defaultSyncEnabled = document.getElementById('defaultSyncCheckbox').checked;
  settings.fontFamily = document.getElementById('fontSelect').value;
  settings.fontSize = document.getElementById('sizeSelect').value;
  settings.checkboxEmoji = document.getElementById('checkboxEmojiCheckbox').checked;
  settings.mathConversion = document.getElementById('mathConversionCheckbox').checked;
  settings.decimalPrecision = document.getElementById('decimalPrecisionCheckbox').checked;
  settings.decimalPlaces = parseInt(document.getElementById('decimalPlacesInput').value, 10) || 2;
  setSettings(settings);

  setRenderEnabled(document.getElementById('renderCheckbox').checked);

  await saveSettings();
  applySettings();
  closeSettingsModal(true, applySettings);
  render();
}

// Add Domain Confirmation Modal
export function showAddDomainConfirmation(domain, note) {
  pendingDomainAddition = { domain, noteId: note.id };
  document.getElementById('addDomainName').textContent = domain;
  showModal('addDomainModal');
}

export async function confirmAddDomain(render) {
  if (pendingDomainAddition) {
    const note = findNoteById(pendingDomainAddition.noteId);
    if (note && !note.filters.includes(pendingDomainAddition.domain)) {
      note.filters.push(pendingDomainAddition.domain);
      await saveNote(note);

      const optionsModal = document.getElementById('optionsModal');
      if (optionsModal && optionsModal.classList.contains('visible') && getEditingNoteId() === note.id) {
        document.getElementById('filtersInput').value = note.filters.join(', ');
      }

      render();
    }
  }
  pendingDomainAddition = null;
  hideModal('addDomainModal');
}

export function cancelAddDomain() {
  pendingDomainAddition = null;
  hideModal('addDomainModal');
}
