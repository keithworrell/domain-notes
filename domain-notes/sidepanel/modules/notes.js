// Domain Notes - Notes Module
// Note CRUD operations and helpers

import { getNotes, getCurrentDomain, getSettings } from './state.js';

export function generateId() {
  return 'note_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

export function createNewNote(content = '') {
  const notes = getNotes();
  const settings = getSettings();
  const currentDomain = getCurrentDomain();

  const maxOrder = Math.max(0, ...notes.map(n => n.order || 0));
  return {
    id: generateId(),
    content: content,
    filters: currentDomain ? [currentDomain] : [],
    order: maxOrder + 1,
    syncEnabled: settings.defaultSyncEnabled,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    isNew: true  // Prevents immediate deletion of empty new notes
  };
}

export function getNoteTitle(note) {
  if (!note.content || !note.content.trim()) return '';
  const firstLine = note.content.split('\n')[0].trim();
  return firstLine || '';
}

export function getNoteExcerpt(note) {
  if (!note.content || !note.content.trim()) return '';
  const lines = note.content.split('\n');
  if (lines.length <= 1) return '';
  return lines[1].trim();
}

export function hasContent(note) {
  return note.content && note.content.trim().length > 0;
}

export function findNoteById(noteId) {
  return getNotes().find(n => n.id === noteId);
}
