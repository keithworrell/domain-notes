// Domain Notes - Export Module
// Export and import functionality

import { getNotes, setNotes } from './state.js';
import { getVisibleNotes } from './domain.js';
import { persistNotes } from './storage.js';

export function exportNotes(scope = 'all') {
  let notesToExport;

  if (scope === 'current') {
    notesToExport = getVisibleNotes();
  } else {
    notesToExport = getNotes();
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

export async function importNotes(file, onComplete) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);

    if (!data.notes || !Array.isArray(data.notes)) {
      alert('Invalid notes file');
      return;
    }

    const notes = getNotes();
    const existingIds = new Set(notes.map(n => n.id));
    let imported = 0;

    for (const note of data.notes) {
      if (!existingIds.has(note.id)) {
        notes.push(note);
        imported++;
      }
    }

    if (imported > 0) {
      setNotes(notes);
      await persistNotes();
      if (onComplete) onComplete();
    }

    alert(`Imported ${imported} new notes (${data.notes.length - imported} duplicates skipped)`);
  } catch (e) {
    console.error('Import failed:', e);
    alert('Failed to import notes. Please check the file format.');
  }
}
