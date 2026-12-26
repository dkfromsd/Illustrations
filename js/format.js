// js/format.js: turns stored or pasted post HTML into clean, safe HTML.
import DOMPurify from "https://cdn.jsdelivr.net/npm/dompurify@3.5.2/dist/purify.es.mjs";

const CONFIG = {
  ALLOWED_TAGS: [
    'div', 'p', 'br', 'hr', 'h2', 'h3', 'h4', 'blockquote', 'ul', 'ol', 'li',
    'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre', 'a', 'img',
  ],
  // No style or class: formatting copied from other sites is dropped.
  ALLOWED_ATTR: ['href', 'src', 'alt'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  // http(s) and mailto links, plus blob: for images pasted into the editor.
  ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|blob:)/i,
  RETURN_DOM_FRAGMENT: true,
};

const BLOCK = /^(DIV|P|H2|H3|H4|UL|OL|LI|BLOCKQUOTE|PRE|HR)$/;
const INLINE_MARK = /(\*\*[^*\n]+\*\*|https?:\/\/[^\s<>"]+)/;
// Left behind by an earlier broken link paste: url"</a> data-tooltip-position="top" style="...">
const PASTE_JUNK = /"?\s*data-tooltip-position="\w+"(\s*style="[^"]*")?\s*>/g;

const isBlock = node => !!node && BLOCK.test(node.nodeName);

function link(url) {
  const a = document.createElement('a');
  a.href = url;
  a.textContent = url;
  return a;
}

// Bare URLs and markdown bold inside one line of text.
function inline(line, inLink) {
  return line.split(INLINE_MARK).flatMap((part, i) => {
    if (i % 2 === 0) return part ? [part.replace(/\*\*/g, '')] : [];
    if (part.startsWith('**')) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      return [strong];
    }
    if (inLink) return [part];
    let url = part.replace(/[.,;:!?'\]]+$/, '');
    while (url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1);
    return [link(url), part.slice(url.length)];
  });
}

function formatTextNode(node) {
  if (node.parentElement?.closest('pre, code')) return;
  let text = node.nodeValue.replace(/\r\n?/g, '\n').replace(PASTE_JUNK, ' ');

  if (!text.trim()) {
    // Indentation between blocks means nothing; between words it is a space.
    if (isBlock(node.previousSibling) || isBlock(node.nextSibling)) node.remove();
    return;
  }
  // Newlines next to a block element are already a line break.
  if (isBlock(node.previousSibling)) text = text.replace(/^\s*\n/, '');
  if (isBlock(node.nextSibling)) text = text.replace(/\n\s*$/, '');

  const inLink = !!node.parentElement?.closest('a');
  const parts = text.split('\n').flatMap((line, i) => [
    ...(i ? [document.createElement('br')] : []),
    ...inline(line, inLink),
  ]);
  node.replaceWith(...parts);
}

export function formatPostHtml(html) {
  const root = document.createElement('div');
  root.append(DOMPurify.sanitize(String(html || ''), CONFIG));

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  texts.forEach(formatTextNode);

  // Empty wrappers left over from the source page only add blank space.
  [...root.querySelectorAll('div, p, li, h2, h3, h4, strong, b, a')].reverse().forEach(el => {
    if (!el.textContent.trim() && !el.querySelector('img, br, hr')) el.remove();
  });

  root.querySelectorAll('a').forEach(a => {
    // A broken paste can leave a stray quote at the end of a bare link.
    if (!a.children.length && /^https?:[^"]+"$/.test(a.textContent)) a.textContent = a.textContent.slice(0, -1);
    a.target = '_blank';
    a.rel = 'noopener noreferrer nofollow';
  });
  root.querySelectorAll('img').forEach(img => {
    img.loading = 'lazy';
  });

  return root.innerHTML
    .replace(/(?:<br>\s*){3,}/g, '<br><br>')
    .replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '');
}

export function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML;
}
