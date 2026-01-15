// Domain Notes - Utils Module
// General utility functions

export function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

export function preserveLeadingWhitespace(text) {
  // Convert leading spaces to &nbsp; so HTML doesn't collapse them
  return text.replace(/^(\s+)/, (match) => match.replace(/ /g, '&nbsp;'));
}
