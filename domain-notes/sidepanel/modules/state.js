// Domain Notes - State Module
// Centralized application state management

import { DEFAULT_SETTINGS } from './constants.js';

// Application state
const state = {
  currentUrl: null,
  currentDomain: null,
  notes: [],
  settings: { ...DEFAULT_SETTINGS },
  editingNoteId: null,
  draggedNoteId: null,
  renderEnabled: true,
  expandedDomains: new Set()
};

// State accessors
export function getState() {
  return state;
}

export function getNotes() {
  return state.notes;
}

export function setNotes(notes) {
  state.notes = notes;
}

export function getSettings() {
  return state.settings;
}

export function setSettings(settings) {
  state.settings = { ...DEFAULT_SETTINGS, ...settings };
}

export function getCurrentUrl() {
  return state.currentUrl;
}

export function setCurrentUrl(url) {
  state.currentUrl = url;
}

export function getCurrentDomain() {
  return state.currentDomain;
}

export function setCurrentDomain(domain) {
  state.currentDomain = domain;
}

export function getEditingNoteId() {
  return state.editingNoteId;
}

export function setEditingNoteId(id) {
  state.editingNoteId = id;
}

export function getDraggedNoteId() {
  return state.draggedNoteId;
}

export function setDraggedNoteId(id) {
  state.draggedNoteId = id;
}

export function getRenderEnabled() {
  return state.renderEnabled;
}

export function setRenderEnabled(enabled) {
  state.renderEnabled = enabled;
}

export function getExpandedDomains() {
  return state.expandedDomains;
}

export function toggleExpandedDomain(domain) {
  if (state.expandedDomains.has(domain)) {
    state.expandedDomains.delete(domain);
  } else {
    state.expandedDomains.add(domain);
  }
}

// Reset state to defaults
export function resetState() {
  state.currentUrl = null;
  state.currentDomain = null;
  state.notes = [];
  state.settings = { ...DEFAULT_SETTINGS };
  state.editingNoteId = null;
  state.draggedNoteId = null;
  state.renderEnabled = true;
  state.expandedDomains.clear();
}
