// Domain Notes - Main Application Entry Point
// Orchestration and initialization only

import { setCurrentUrl, setCurrentDomain, getCurrentDomain, getEditingNoteId, getDraggedNoteId, setDraggedNoteId, getNotes, setNotes } from './state.js';
import { loadAllData, saveNote } from './storage.js';
import { extractDomain, noteMatchesUrl } from './domain.js';
import { createNewNote, findNoteById } from './notes.js';
import { exportNotes, importNotes } from './export.js';
import { render, applySettings, closeLightbox } from './render.js';
import {
  showModal, hideModal,
  openIndexModal, renderIndexContent,
  openSettingsModal, closeSettingsModal, previewSettings, saveSettingsModal,
  saveOptions, confirmDelete,
  showAddDomainConfirmation, confirmAddDomain, cancelAddDomain
} from './modals.js';

// Initialize the application
async function init() {
  // Load data from storage
  await loadAllData();

  // Apply saved settings (theme, font, size)
  applySettings();

  // Get current URL from background script
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_CURRENT_URL' });
    if (response?.url) {
      setCurrentUrl(response.url);
      setCurrentDomain(extractDomain(response.url));
    }
  } catch (e) {
    console.error('Failed to get current URL:', e);
  }

  // Initial render
  render();

  // Listen for URL changes from background script
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'URL_CHANGED') {
      handleUrlChange(message.url);
    }
  });

  // Set up event listeners
  setupModalListeners();
  setupExternalDropZone();
  setupLightbox();
}

function handleUrlChange(newUrl) {
  const newDomain = extractDomain(newUrl);
  const oldDomain = getCurrentDomain();

  // Check if Options modal is open and note wouldn't appear on new domain
  const optionsModal = document.getElementById('optionsModal');
  const editingNoteId = getEditingNoteId();

  if (optionsModal && optionsModal.classList.contains('visible') && editingNoteId) {
    const note = findNoteById(editingNoteId);
    if (note && newDomain && newDomain !== oldDomain) {
      const wouldAppear = noteMatchesUrl(note, newUrl);
      if (!wouldAppear) {
        showAddDomainConfirmation(newDomain, note);
      }
    }
  }

  setCurrentUrl(newUrl);
  setCurrentDomain(newDomain);
  render();

  // Re-render index modal if open
  const indexModal = document.getElementById('indexModal');
  if (indexModal && indexModal.classList.contains('visible')) {
    renderIndexContent(document.getElementById('indexSearch').value);
  }
}

function setupModalListeners() {
  // Options modal
  document.getElementById('optionsModalClose').addEventListener('click', () => hideModal('optionsModal'));
  document.getElementById('saveOptionsBtn').addEventListener('click', () => saveOptions(render));
  document.getElementById('deleteNoteBtn').addEventListener('click', () => {
    hideModal('optionsModal');
    showModal('deleteModal');
  });
  document.getElementById('resetSizeBtn').addEventListener('click', () => {
    const note = findNoteById(getEditingNoteId());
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
  document.getElementById('confirmDeleteBtn').addEventListener('click', () => confirmDelete(render));

  // Index modal
  document.getElementById('indexButton').addEventListener('click', openIndexModal);
  document.getElementById('indexModalClose').addEventListener('click', () => {
    hideModal('indexModal');
    document.getElementById('indexSearch').value = '';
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
      importNotes(e.target.files[0], () => renderIndexContent());
      e.target.value = '';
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
  document.getElementById('settingsModalClose').addEventListener('click', () => closeSettingsModal(false, applySettings));
  document.getElementById('saveSettingsBtn').addEventListener('click', () => saveSettingsModal(applySettings, render));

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
      previewSettings(applySettings);
    });
  });

  // Font and size selection with live preview
  document.getElementById('fontSelect').addEventListener('change', () => previewSettings(applySettings));
  document.getElementById('sizeSelect').addEventListener('change', () => previewSettings(applySettings));

  // Math conversion checkbox toggles precision setting visibility
  document.getElementById('mathConversionCheckbox').addEventListener('change', (e) => {
    document.getElementById('precisionGroup').style.display = e.target.checked ? 'flex' : 'none';
  });

  // Decimal precision checkbox toggles input enabled state
  document.getElementById('decimalPrecisionCheckbox').addEventListener('change', (e) => {
    document.getElementById('decimalPlacesInput').disabled = !e.target.checked;
  });

  // About modal
  document.getElementById('footerAboutBtn').addEventListener('click', () => showModal('aboutModal'));
  document.getElementById('aboutModalClose').addEventListener('click', () => hideModal('aboutModal'));

  // Add Domain confirmation modal
  document.getElementById('addDomainModalClose').addEventListener('click', cancelAddDomain);
  document.getElementById('cancelAddDomainBtn').addEventListener('click', cancelAddDomain);
  document.getElementById('confirmAddDomainBtn').addEventListener('click', () => confirmAddDomain(render));

  // Close modals on overlay click
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        if (overlay.id === 'settingsModal') {
          closeSettingsModal(false, applySettings);
        } else {
          overlay.classList.remove('visible');
        }
      }
    });
  });

  // Close modals on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const settingsModal = document.getElementById('settingsModal');
      if (settingsModal && settingsModal.classList.contains('visible')) {
        closeSettingsModal(false, applySettings);
      }
      document.querySelectorAll('.modal-overlay.visible').forEach(modal => {
        if (modal.id !== 'settingsModal') {
          modal.classList.remove('visible');
        }
      });
    }
  });
}

function setupExternalDropZone() {
  const container = document.getElementById('notesContainer');

  container.addEventListener('dragover', (e) => {
    if (!getDraggedNoteId()) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      container.classList.add('external-drag-over');
    }
  });

  container.addEventListener('dragleave', (e) => {
    if (!container.contains(e.relatedTarget)) {
      container.classList.remove('external-drag-over');
    }
  });

  container.addEventListener('drop', (e) => {
    container.classList.remove('external-drag-over');

    if (getDraggedNoteId()) return;

    const text = e.dataTransfer.getData('text/plain');
    if (text && text.trim()) {
      const notes = getNotes();
      const isDuplicate = notes.some(n => n.content === text || n.content === text.trim());
      if (isDuplicate) return;

      e.preventDefault();

      const note = createNewNote(text.trim());
      note.isExpanded = true;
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
    }
  });
}

function setupLightbox() {
  const lightbox = document.getElementById('imageLightbox');
  if (!lightbox) return;

  // Close on X button click
  const closeBtn = lightbox.querySelector('.lightbox-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', closeLightbox);
  }

  // Close on background click
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) {
      closeLightbox();
    }
  });

  // Close on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightbox.classList.contains('active')) {
      closeLightbox();
    }
  });
}

// Start the app
document.addEventListener('DOMContentLoaded', init);
