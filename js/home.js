// js/home.js: the three newest public stories on the landing page.
import { formatPostHtml, escapeHtml } from "./format.js?v=20261226";
import { drawnCover, formatDate } from "./cover.js?v=20261226";

const API = 'https://us-central1-pen-from-the-northwest-blog.cloudfunctions.net/api';

function card(post) {
  const title = post.title || 'Untitled';
  const doc = new DOMParser().parseFromString(formatPostHtml(post.content), 'text/html');
  const image = doc.querySelector('img')?.getAttribute('src');

  const link = document.createElement('a');
  link.className = 'card';
  link.href = './blog.html';
  link.innerHTML = `
    ${image ? '<span class="cover"><img alt="" loading="lazy"></span>' : drawnCover(title)}
    <span class="card-text">
      <span class="card-title">${escapeHtml(title)}</span>
      <span class="meta">${escapeHtml(formatDate(post.created_at))}</span>
    </span>`;
  if (image) {
    const img = link.querySelector('img');
    img.addEventListener('error', () => { img.parentElement.outerHTML = drawnCover(title); });
    img.src = image;
  }
  return link;
}

async function showLatest() {
  const section = document.getElementById('latest');
  try {
    const res = await fetch(`${API}/getPosts`);
    if (!res.ok) throw new Error(`getPosts answered ${res.status}`);
    const posts = await res.json();
    if (!posts.length) return;
    document.getElementById('js-latest').replaceChildren(...posts.slice(0, 3).map(card));
    section.classList.remove('hidden');
  } catch (err) {
    console.error(err); // the section simply stays hidden
  }
}

showLatest();
