// Domain Notes - Drag and Drop Module
// Drag and drop handlers for note reordering

import { getNotes, setNotes, getDraggedNoteId, setDraggedNoteId } from './state.js';
import { getVisibleNotes } from './domain.js';
import { persistNotes } from './storage.js';

export function handleDragStart(e, render) {
  const card = e.target.closest('.note-card');
  if (!card) return;

  setDraggedNoteId(card.dataset.noteId);
  card.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';

  // Set note content for cross-page drag (e.g., to Google Docs)
  const notes = getNotes();
  const note = notes.find(n => n.id === card.dataset.noteId);
  if (note && note.content) {
    e.dataTransfer.setData('text/plain', note.content);
  }
}

export function handleDragEnd(e) {
  const card = e.target.closest('.note-card');
  if (card) card.classList.remove('dragging');
  setDraggedNoteId(null);

  document.querySelectorAll('.note-card').forEach(c => {
    c.classList.remove('drag-over');
  });
}

export function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';

  const card = e.target.closest('.note-card');
  const draggedNoteId = getDraggedNoteId();
  if (card && card.dataset.noteId !== draggedNoteId) {
    card.classList.add('drag-over');
  }
}

export function handleDragLeave(e) {
  const card = e.target.closest('.note-card');
  if (card) card.classList.remove('drag-over');
}

export function handleDrop(e, render) {
  e.preventDefault();

  const targetCard = e.target.closest('.note-card');
  const draggedNoteId = getDraggedNoteId();
  if (!targetCard || !draggedNoteId) return;

  const targetId = targetCard.dataset.noteId;
  if (targetId === draggedNoteId) return;

  // Reorder notes
  const visibleNotes = getVisibleNotes();
  const draggedIdx = visibleNotes.findIndex(n => n.id === draggedNoteId);
  const targetIdx = visibleNotes.findIndex(n => n.id === targetId);

  if (draggedIdx >= 0 && targetIdx >= 0) {
    // Swap orders
    const draggedOrder = visibleNotes[draggedIdx].order;
    const targetOrder = visibleNotes[targetIdx].order;

    visibleNotes[draggedIdx].order = targetOrder;
    visibleNotes[targetIdx].order = draggedOrder;

    // Re-sort all notes
    const notes = getNotes();
    notes.sort((a, b) => (a.order || 0) - (b.order || 0));
    setNotes(notes);

    persistNotes();
    render();
  }

  targetCard.classList.remove('drag-over');
}

export function setupDragDropHandlers(card, render) {
  const header = card.querySelector('.note-card-header');
  header.draggable = true;

  header.addEventListener('dragstart', (e) => handleDragStart(e, render));
  header.addEventListener('dragend', handleDragEnd);

  card.addEventListener('dragover', handleDragOver);
  card.addEventListener('drop', (e) => handleDrop(e, render));
  card.addEventListener('dragleave', handleDragLeave);
}
