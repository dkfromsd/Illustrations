// js/cover.js: card pieces shared by the home page and the blog.

// Drawn cover for stories without a picture: sun and hills, varied by title.
const hills = sunX => `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <circle cx="${sunX}" cy="112" r="38" fill="var(--sun)"/>
  <path d="M0 208 Q90 146 190 200 T400 184 V300 H0Z" fill="var(--far)"/>
  <path d="M0 246 Q120 192 240 244 T400 230 V300 H0Z" fill="var(--near)"/>
</svg>`;

const TONES = 5;

export function drawnCover(title) {
  const hash = [...title].reduce((sum, c) => sum + c.codePointAt(0), 0);
  return `<span class="cover drawn tone-${hash % TONES}">${hills(90 + (hash % 5) * 55)}</span>`;
}

export function formatDate(value) {
  // The API sends Firestore timestamps as {_seconds, _nanoseconds}.
  const seconds = value?._seconds ?? value?.seconds;
  const date = new Date(seconds != null ? seconds * 1000 : value);
  return value && !isNaN(date.getTime())
    ? date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : 'Just now';
}
