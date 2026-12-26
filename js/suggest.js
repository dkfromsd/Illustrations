// js/suggest.js: finds book and artist names in a draft and offers covers and links from Open Library.
// Covers are linked, not copied: Open Library allows hotlinking and asks sites not to bulk download.

const JOINERS = '(?:(?:of|the|and|a|in|on|to|for)\\s+)*';
const WORD = "[A-Z][A-Za-z'’.\\-]*";
const PATTERNS = [
  /[《『"“]\s*([A-Z][^》』"”\n]{2,60}?)\s*[》』"”]/g, // quoted titles
  /\(\s*([A-Z][A-Za-z'’.:\- ]{3,60}?)\s*(?:,[^)]*)?\)/g, // "(Chris Van Allsburg)"
  new RegExp(`\\b(${WORD}(?:[ \\t]+${JOINERS}${WORD})+)`, 'g'), // Capitalized Name Runs
];

export function extractTerms(text, max = 8) {
  const clean = text.replace(/https?:\/\/\S+/g, ' ');
  const found = [];
  for (const pattern of PATTERNS) {
    for (const match of clean.matchAll(pattern)) {
      const term = match[1].replace(/[.\s]+$/, '').trim();
      const lower = term.toLowerCase();
      // Skip repeats and pieces of a longer name already found.
      if (term.length < 4 || found.some(t => t.toLowerCase().includes(lower))) continue;
      found.push(term);
    }
  }
  return found.slice(0, max);
}

const cache = new Map();

export async function searchBooks(term) {
  if (!cache.has(term)) {
    const query = new URLSearchParams({ q: term, limit: '12', fields: 'key,title,author_name,cover_i' });
    const res = await fetch(`https://openlibrary.org/search.json?${query}`);
    if (!res.ok) throw new Error(`Open Library answered ${res.status}`);
    const { docs } = await res.json();
    cache.set(term, docs.filter(d => d.cover_i).slice(0, 6).map(d => ({
      title: d.title,
      author: d.author_name?.[0] || '',
      cover: id => `https://covers.openlibrary.org/b/id/${d.cover_i}-${id}.jpg`,
      page: `https://openlibrary.org${d.key}`,
    })));
  }
  return cache.get(term);
}

const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};

const label = book => (book.author ? `${book.title} — ${book.author}` : book.title);

export function initSuggestions({ form, editor, titleInput }) {
  const $ = id => document.getElementById(id);
  const panel = $('js-suggest');
  const terms = $('js-suggest-terms');
  const results = $('js-suggest-results');
  const search = $('js-suggest-query');
  let latest = 0;

  const addLink = book => editor.append(make('p', {}, make('a', { href: book.page, textContent: label(book) })));

  const addCover = book => editor.append(make('p', {},
    make('a', { href: book.page }, make('img', { src: book.cover('L'), alt: book.title })),
    make('br'),
    `${label(book)} (cover via Open Library)`,
  ));

  const button = (text, action) => make('button', {
    type: 'button',
    className: 'chip',
    textContent: text,
    onclick: e => {
      action();
      e.currentTarget.textContent = 'Added';
      e.currentTarget.disabled = true;
    },
  });

  async function show(term) {
    const request = ++latest;
    search.value = term;
    results.replaceChildren(make('p', { className: 'empty', textContent: 'Searching…' }));
    try {
      const books = await searchBooks(term);
      if (request !== latest) return;
      if (!books.length) {
        results.replaceChildren(make('p', { className: 'empty', textContent: 'Nothing found. Try the English title or name.' }));
        return;
      }
      results.replaceChildren(...books.map(book => make('figure', { className: 'suggestion' },
        make('img', { src: book.cover('M'), alt: book.title, loading: 'lazy' }),
        make('figcaption', { textContent: label(book) }),
        button('Add cover', () => addCover(book)),
        button('Add link', () => addLink(book)),
      )));
    } catch (err) {
      console.error('Suggestion error:', err);
      if (request === latest) results.replaceChildren(make('p', { className: 'empty', textContent: 'Search failed. Try again in a moment.' }));
    }
  }

  $('js-suggest-button').addEventListener('click', () => {
    const found = extractTerms(`${titleInput.value}\n${editor.innerText}`);
    panel.classList.remove('hidden');
    terms.replaceChildren(...found.map(term => make('button', {
      type: 'button', className: 'chip', textContent: term, onclick: () => show(term),
    })));
    if (found.length) return show(found[0]);
    search.value = '';
    results.replaceChildren(make('p', { className: 'empty', textContent: 'No English names found in the text. Type a title or artist above.' }));
  });

  const searchTyped = () => search.value.trim() && show(search.value.trim());
  $('js-suggest-search').addEventListener('click', searchTyped);
  search.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault(); // Enter here must not publish the post
    searchTyped();
  });

  form.addEventListener('reset', () => {
    latest++;
    panel.classList.add('hidden');
    terms.replaceChildren();
    results.replaceChildren();
  });
}
