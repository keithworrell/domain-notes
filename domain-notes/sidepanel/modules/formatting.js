// Domain Notes - Formatting Module
// Keyboard shortcuts and text transforms

export function toggleMarkdownFormat(textarea, marker) {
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

export function insertLink(textarea) {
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

export function insertLatexTemplate(textarea, template, selectStart, selectLen) {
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

// Safe math expression evaluator - CSP-compliant (no eval/Function)
// Uses recursive descent parsing
function evaluateMath(expr, settings = {}) {
  // Easter egg: skip 6+7 so it becomes vomit emoji instead of 13
  if (expr.replace(/\s+/g, '') === '6+7') return null;

  // Only allow: digits, +, -, *, /, ^, %, ., (, ), spaces
  const validPattern = /^[0-9\s\+\-\*\/\^\%\(\)\.]+$/;
  if (!validPattern.test(expr)) return null;
  if (expr.length > 50) return null;

  // Remove whitespace
  const tokens = expr.replace(/\s+/g, '');
  let pos = 0;

  function peek() {
    return tokens[pos];
  }

  function consume() {
    return tokens[pos++];
  }

  function parseNumber() {
    let numStr = '';
    // Handle negative numbers
    if (peek() === '-') {
      numStr += consume();
    }
    while (pos < tokens.length && /[0-9.]/.test(peek())) {
      numStr += consume();
    }
    if (numStr === '' || numStr === '-') return NaN;
    return parseFloat(numStr);
  }

  function parseFactor() {
    if (peek() === '(') {
      consume(); // eat '('
      const result = parseExpression();
      if (peek() === ')') consume(); // eat ')'
      return result;
    }
    return parseNumber();
  }

  function parsePower() {
    let left = parseFactor();
    while (peek() === '^') {
      consume();
      const right = parseFactor();
      left = Math.pow(left, right);
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') left /= right;
      else if (op === '%') left %= right;
    }
    return left;
  }

  function parseExpression() {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      if (op === '+') left += right;
      else left -= right;
    }
    return left;
  }

  try {
    const result = parseExpression();

    // Validate result is a finite number
    if (typeof result !== 'number' || !isFinite(result)) {
      return null;
    }

    // Apply decimal precision if enabled
    if (settings.decimalPrecision && settings.decimalPlaces !== undefined) {
      return Number(result.toFixed(settings.decimalPlaces)).toString();
    }

    // Default: use toPrecision(10) to avoid floating point weirdness
    return Number(result.toPrecision(10)).toString();
  } catch {
    return null;
  }
}

// Format current date
function formatDate() {
  return new Date().toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric'
  });
}

// Format current time
function formatTime() {
  return new Date().toLocaleTimeString('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true
  });
}

export function transformCheckboxes(content, settings = {}) {
  if (!content) return content;

  // Checkboxes
  // [ ] or [] -> unchecked
  // [x] or [X] -> checked

  // Status/markers
  // [*] -> star/priority
  // [-] -> rejected/cancelled
  // [>] -> arrow/next
  // [!] -> important/warning
  // [?] -> question

  // Arrows
  // [<] -> left arrow
  // [^] -> up arrow
  // [v] -> down arrow

  // Emoji shortcuts
  // [:)] -> happy
  // [:(] -> sad
  // [ok] -> thumbs up
  // [no] -> thumbs down

  // Symbols
  // [b] -> bullet (middle dot)
  // [inf] -> infinity
  // [deg] -> degree
  // [tm] -> trademark
  // [c] -> copyright
  // [r] -> registered

  // Date/Time
  // [date] -> current date
  // [time] -> current time

  let result = content;

  // Math evaluation FIRST (if enabled) - must run before other replacements
  // to avoid conflicts with Markdown (e.g., [3*5] shouldn't become [3<em>5])
  if (settings.mathConversion) {
    // Match brackets containing math expressions: starts with digit, contains only math chars
    result = result.replace(/\[([0-9][0-9+\-*/^%().\s]*)\]/g, (match, expr) => {
      const evaluated = evaluateMath(expr, settings);
      return evaluated !== null ? evaluated : match;
    });
  }

  // Now apply symbol conversions
  result = result
    // Checkboxes
    .replace(/\[\s?\]/g, '\u2610')      // [ ] → ☐
    .replace(/\[[xX]\]/g, '\u2611')     // [x] → ☑
    // Status markers
    .replace(/\[\*\]/g, '\u2B50')       // [*] → ⭐
    .replace(/\[-\]/g, '\u2717')        // [-] → ✗
    .replace(/\[>\]/g, '\u2192')        // [>] → →
    .replace(/\[!\]/g, '\u26A0')        // [!] → ⚠
    .replace(/\[\?\]/g, '\u2753')       // [?] → ❓
    // Arrows
    .replace(/\[<\]/g, '\u2190')        // [<] → ←
    .replace(/\[\^\]/g, '\u2191')       // [^] → ↑
    .replace(/\[v\]/gi, '\u2193')       // [v] → ↓
    // Emoji
    .replace(/\[:\)\]/g, '\uD83D\uDE0A') // [:)] → 😊
    .replace(/\[:\(\]/g, '\uD83D\uDE1E') // [:(] → 😞
    .replace(/\[ok\]/gi, '\uD83D\uDC4D') // [ok] → 👍
    .replace(/\[no\]/gi, '\uD83D\uDC4E') // [no] → 👎
    // Bullet and symbols
    .replace(/\[b\]/g, '\u00B7')        // [b] → · (middle dot)
    .replace(/\[B\]/g, '\u2022')        // [B] → • (bullet)
    .replace(/\[inf\]/gi, '\u221E')     // [inf] → ∞
    .replace(/\[deg\]/gi, '\u00B0')     // [deg] → °
    .replace(/\[tm\]/gi, '\u2122')      // [tm] → ™
    .replace(/\[c\]/g, '\u00A9')        // [c] → © (case sensitive)
    .replace(/\[r\]/g, '\u00AE')        // [r] → ® (case sensitive)
    // Date/time stamps
    .replace(/\[date\]/gi, formatDate())
    .replace(/\[time\]/gi, formatTime())
    // Easter eggs
    .replace(/\[gpt\]/gi, '\u2014')     // [gpt] → — (em dash)
    .replace(/\[claude\]/gi, "You're Absolutely Right!")
    .replace(/\[6\+7\]/g, '\uD83E\uDD2E'); // [6+7] → 🤮

  return result;
}

export function handleKeyboardShortcuts(e, textarea) {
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
    return true;
  }

  // Ctrl+B: Bold
  if (e.ctrlKey && e.key === 'b') {
    e.preventDefault();
    toggleMarkdownFormat(textarea, '**');
    return true;
  }

  // Ctrl+I: Italic
  if (e.ctrlKey && e.key === 'i') {
    e.preventDefault();
    toggleMarkdownFormat(textarea, '*');
    return true;
  }

  // Ctrl+L: Link
  if (e.ctrlKey && e.key === 'l') {
    e.preventDefault();
    insertLink(textarea);
    return true;
  }

  // LaTeX shortcuts (Ctrl+Shift+key)
  if (e.ctrlKey && e.shiftKey) {
    switch (e.key.toLowerCase()) {
      case 'm': // Inline math
        e.preventDefault();
        insertLatexTemplate(textarea, '${placeholder}$', 1, 11);
        return true;
      case 'e': // Display/block equation
        e.preventDefault();
        insertLatexTemplate(textarea, '$$\n{placeholder}\n$$', 3, 11);
        return true;
      case 'f': // Fraction
        e.preventDefault();
        insertLatexTemplate(textarea, '\\frac{{num}}{{denom}}', 7, 3);
        return true;
      case 's': // Square root
        e.preventDefault();
        insertLatexTemplate(textarea, '\\sqrt{{expr}}', 6, 4);
        return true;
      case 'r': // Summation
        e.preventDefault();
        insertLatexTemplate(textarea, '\\sum_{{i=0}}^{{n}}', 6, 3);
        return true;
      case 'i': // Integral
        e.preventDefault();
        insertLatexTemplate(textarea, '\\int_{{a}}^{{b}}', 6, 1);
        return true;
      case '6': // Superscript (Shift+6 = ^)
        e.preventDefault();
        insertLatexTemplate(textarea, '^{{exp}}', 2, 3);
        return true;
      case '-': // Subscript (Shift+- = _)
        e.preventDefault();
        insertLatexTemplate(textarea, '_{{sub}}', 2, 3);
        return true;
    }
  }

  return false;
}
