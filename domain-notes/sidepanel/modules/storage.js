// Domain Notes - Storage Module
// Chrome storage operations for notes and settings

import { DEFAULT_SETTINGS } from './constants.js';
import { getNotes, setNotes, getSettings, setSettings } from './state.js';
import { transformCheckboxes } from './formatting.js';

export async function loadAllData() {
  try {
    // Load local notes and settings
    const local = await chrome.storage.local.get(['notes', 'settings']);
    const localNotes = local.notes || [];
    const settings = { ...DEFAULT_SETTINGS, ...local.settings };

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

    setNotes(mergedNotes);
    setSettings(settings);
  } catch (e) {
    console.error('Failed to load data:', e);
    setNotes([]);
    setSettings({ ...DEFAULT_SETTINGS });
  }
}

export async function saveNote(note, options = {}) {
  const notes = getNotes();
  const settings = getSettings();

  // Transform checkboxes if enabled (unless skipTransform is true)
  if (settings.checkboxEmoji && !options.skipTransform && note.content) {
    note.content = transformCheckboxes(note.content, settings);
  }

  // Delete empty notes instead of saving them (but preserve new notes until they lose focus)
  const isEmpty = !note.content || note.content.trim() === '';
  if (isEmpty && !note.isNew) {
    const filteredNotes = notes.filter(n => n.id !== note.id);
    if (filteredNotes.length !== notes.length) {
      setNotes(filteredNotes);
      await persistNotes();
    }
    return { deleted: true };
  }

  // Clear isNew flag once note has content
  if (!isEmpty && note.isNew) {
    delete note.isNew;
  }

  // Update timestamps
  note.updatedAt = Date.now();

  // Find and update in state
  const idx = notes.findIndex(n => n.id === note.id);
  if (idx >= 0) {
    notes[idx] = note;
  } else {
    notes.push(note);
  }
  setNotes(notes);

  await persistNotes();
  return { deleted: false };
}

export async function deleteNote(noteId) {
  const notes = getNotes().filter(n => n.id !== noteId);
  setNotes(notes);
  await persistNotes();
}

export async function persistNotes() {
  const notes = getNotes();
  const settings = getSettings();

  // Separate synced and local notes
  const syncedNotes = notes.filter(n => n.syncEnabled);
  const localNotes = notes.filter(n => !n.syncEnabled);

  try {
    await chrome.storage.local.set({
      notes: localNotes,
      settings: settings
    });
    await chrome.storage.sync.set({ syncedNotes });
  } catch (e) {
    console.error('Failed to save:', e);
  }
}

export async function saveSettings() {
  const settings = getSettings();
  try {
    await chrome.storage.local.set({ settings });
  } catch (e) {
    console.error('Failed to save settings:', e);
  }
}

export async function getSyncStorageUsage() {
  return new Promise((resolve) => {
    chrome.storage.sync.getBytesInUse(null, (bytes) => {
      resolve(bytes);
    });
  });
}
