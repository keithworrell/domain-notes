// Domain Notes - Markdown Module
// Markdown and LaTeX rendering

import { escapeHtml } from './utils.js';

// Wrap checkbox characters in clickable spans for toggle functionality
function wrapCheckboxes(html) {
  let index = 0;
  return html
    .replace(/☐/g, () => `<span class="checkbox-toggle" data-checked="false" data-index="${index++}">☐</span>`)
    .replace(/☑/g, () => `<span class="checkbox-toggle" data-checked="true" data-index="${index++}">☑</span>`);
}

// Wrap ✗ and following text for strikethrough toggle functionality
function wrapStrikethroughToggle(html) {
  let index = 0;
  // Match ✗ followed by text until newline, tag, or next checkbox character
  return html.replace(/(✗)([^☐☑✗\n<]*)/g, (match, cross, text) => {
    return `<span class="strikethrough-toggle" data-struck="false" data-index="${index++}">` +
           `<span class="strike-icon">${cross}</span>` +
           `<span class="strike-text">${text}</span></span>`;
  });
}

// Wrap → and following text for collapsible sections
function wrapCollapsible(html) {
  let index = 0;
  // Match → followed by rest of text until end of line or tag
  return html.replace(/(→)([^<\n]+)/g, (match, arrow, text) => {
    return `<span class="collapsible" data-collapsed="true" data-index="${index++}">` +
           `<span class="collapse-toggle">${arrow}</span>` +
           `<span class="collapse-content">${text}</span></span>`;
  });
}

// Enhance links with classes and attributes for external links
function enhanceLinks(container) {
  container.querySelectorAll('a').forEach(link => {
    link.classList.add('enhanced-link');
    const href = link.getAttribute('href') || '';
    if (href.startsWith('http://') || href.startsWith('https://')) {
      link.classList.add('external');
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

// Add copy buttons to code blocks
function addCodeCopyButtons(html) {
  return html.replace(/<pre><code([^>]*)>([\s\S]*?)<\/code><\/pre>/g,
    (match, attrs, code) => {
      return `<div class="code-block-wrapper">` +
             `<button class="code-copy-btn" title="Copy code">Copy</button>` +
             `<pre><code${attrs}>${code}</code></pre></div>`;
    });
}

// Convert images to clickable links for lightbox
function convertImagesToLinks(html) {
  // Match img tags and extract src and alt
  return html.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*>/gi, (match, src) => {
    // Try to extract alt text
    const altMatch = match.match(/alt=["']([^"']*)["']/i);
    const alt = altMatch ? altMatch[1] : '';
    const displayText = alt || src.split('/').pop() || 'image';
    return `<span class="image-link" data-src="${escapeHtml(src)}" title="Click to view image">[📷 ${escapeHtml(displayText)}]</span>`;
  });
}

// Preserve LaTeX source in data attributes before KaTeX renders
function preserveLatexSource(html) {
  // Display math ($$...$$)
  let result = html.replace(/\$\$([^$]+)\$\$/g, (match, latex) => {
    const escaped = escapeHtml(latex);
    return `<span class="math-block" data-latex="$$${escaped}$$">$$${latex}$$</span>`;
  });
  // Inline math ($...$) - be careful not to match $$
  result = result.replace(/\$([^$\n]+)\$/g, (match, latex) => {
    const escaped = escapeHtml(latex);
    return `<span class="math-inline" data-latex="$${escaped}$">$${latex}$</span>`;
  });
  return result;
}

// Add copy buttons to rendered math elements
function addMathCopyButtons(container) {
  container.querySelectorAll('[data-latex]').forEach(el => {
    if (!el.querySelector('.math-copy-btn')) {
      const btn = document.createElement('button');
      btn.className = 'math-copy-btn';
      btn.textContent = '📋';
      btn.title = 'Copy LaTeX';
      el.appendChild(btn);
    }
  });
}

export function renderMarkdown(content) {
  if (!content) return '';

  // Check if marked is available
  if (typeof marked === 'undefined') {
    return wrapCheckboxes(escapeHtml(content).replace(/\n/g, '<br>'));
  }

  // Parse markdown
  let html = marked.parse(content, { breaks: true });

  // Convert images to clickable links (before creating DOM element)
  html = convertImagesToLinks(html);

  // Add copy buttons to code blocks
  html = addCodeCopyButtons(html);

  // Preserve LaTeX source before KaTeX renders (for copy functionality)
  html = preserveLatexSource(html);

  // Create temp element to render KaTeX if available
  const temp = document.createElement('div');
  temp.innerHTML = html;

  // Render LaTeX with KaTeX if available
  if (typeof renderMathInElement !== 'undefined') {
    renderMathInElement(temp, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false
    });
  }

  // Add copy buttons to math elements after KaTeX renders
  addMathCopyButtons(temp);

  // Enhance links with classes and external link handling
  enhanceLinks(temp);

  // Get final HTML and apply text-based transformations
  let finalHtml = temp.innerHTML;

  // Wrap checkboxes for click-to-toggle functionality
  finalHtml = wrapCheckboxes(finalHtml);

  // Wrap strikethrough toggles (✗)
  finalHtml = wrapStrikethroughToggle(finalHtml);

  // Wrap collapsible sections (→)
  finalHtml = wrapCollapsible(finalHtml);

  return finalHtml;
}

export function renderMarkdownInline(content) {
  if (!content) return '';

  // Check if marked is available
  if (typeof marked === 'undefined') {
    return escapeHtml(content);
  }

  // Capture leading whitespace before processing
  const leadingWhitespace = content.match(/^(\s*)/)[1];

  // Strip markdown header prefixes (# ## ### etc.) for cleaner title display
  let processedContent = content.replace(/^#{1,6}\s+/, '');

  // If we stripped a header, recalculate leading whitespace
  const finalLeadingWhitespace = processedContent.match(/^(\s*)/)[1];

  // Parse as inline markdown (no block elements)
  const html = marked.parseInline(processedContent.trim());

  // Create temp element to render KaTeX if available
  const temp = document.createElement('span');
  temp.innerHTML = html;

  // Render LaTeX with KaTeX if available
  if (typeof renderMathInElement !== 'undefined') {
    renderMathInElement(temp, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false
    });
  }

  // Restore leading whitespace (convert spaces to &nbsp; for HTML)
  const preservedWhitespace = finalLeadingWhitespace.replace(/ /g, '&nbsp;');
  return preservedWhitespace + temp.innerHTML;
}
