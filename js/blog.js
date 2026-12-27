// js/blog.js — FINAL WORKING VERSION (Dec 2025)
const CLOUD_FUNCTIONS_URL = 'https://us-central1-pen-from-the-northwest-blog.cloudfunctions.net/api';

//import { DataConnectOperationError } from "firebase/data-connect";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, sendPasswordResetEmail, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import { formatPostHtml, escapeHtml } from "./format.js?v=20261226";
import { initSuggestions } from "./suggest.js?v=20261226";
import { drawnCover, formatDate } from "./cover.js?v=20261226";

// Firebase Storage 초기화 (firebaseConfig 위에 추가)
import { getStorage, ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";


// THIS IS SAFE TO BE PUBLIC — Google designed it this way
const firebaseConfig = {
  apiKey: "AIzaSyACJE6BZz3Cvfaahra5U1b-nPY9u-1JG-A",
  authDomain: "pen-from-the-northwest-blog.firebaseapp.com",
  projectId: "pen-from-the-northwest-blog",
  storageBucket: "pen-from-the-northwest-blog.firebasestorage.app",
  messagingSenderId: "1035792858321",
  appId: "1:1035792858321:web:8c8f65c8e8e8e8e8e8e8e8"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const storage = getStorage(app);

// DOM shortcuts
const $ = id => document.getElementById(id);

// Show notice
let noticeTimer;
const notice = (success, msg) => {
  $('js-login-success').textContent = success ? msg : '';
  $('js-login-err').textContent = success ? '' : msg;
  $('js-login-success').classList.toggle('hidden', !success);
  $('js-login-err').classList.toggle('hidden', success);
  clearTimeout(noticeTimer); // an older timer must not hide a newer message
  noticeTimer = setTimeout(() => {
    $('js-login-success').classList.add('hidden');
    $('js-login-err').classList.add('hidden');
  }, 6000);
};

// Login form
$('js-login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('username').value.trim();
  const password = $('password').value;

  try {
    await signInWithEmailAndPassword(auth, email, password);
    notice(true, 'Login successful!');
  } catch (err) {
    notice(false, 'Invalid email or password');
    console.error(err);
  }
});

// Sign-in expires 12 hours after the password was entered. The server checks the same limit.
const MAX_SESSION_MS = 12 * 60 * 60 * 1000;
let expiryTimer;

// Returns how long the sign-in is still valid, in milliseconds.
const sessionTimeLeft = async user => {
  const { authTime } = await user.getIdTokenResult();
  return new Date(authTime).getTime() + MAX_SESSION_MS - Date.now();
};

const expireSession = () => auth.signOut().then(() => notice(false, 'Session expired. Please log in again.'));

// A sleeping laptop delays timers, so check again when the tab comes back.
document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && auth.currentUser && await sessionTimeLeft(auth.currentUser) <= 0) expireSession();
});

// Send a password reset link to the address in the Email field
$('js-reset-password').addEventListener('click', async e => {
  const email = $('username').value.trim();
  if (!email) {
    $('username').focus();
    return notice(false, 'Enter your email first.');
  }

  const button = e.currentTarget;
  button.disabled = true; // no duplicate mails from double clicks
  try {
    await sendPasswordResetEmail(auth, email);
    // The same message whether or not the account exists.
    notice(true, 'If that account exists, a reset link is on its way. Check spam too.');
  } catch (err) {
    console.error(err);
    notice(false, err.code === 'auth/invalid-email' ? 'That email address is not valid.' : 'Could not send the email. Try again later.');
  } finally {
    button.disabled = false;
  }
});

// React to login state
onAuthStateChanged(auth, async user => {
  clearTimeout(expiryTimer);
  if (user) {
    const timeLeft = await sessionTimeLeft(user);
    if (timeLeft <= 0) return expireSession(); // runs this listener again, signed out
    expiryTimer = setTimeout(expireSession, timeLeft);
    $('js-login-section').classList.add('hidden');
    $('js-post-form-section').classList.remove('hidden');
    $('js-member-label').textContent = 'Write a story';
    $('logout-menu').classList.remove('hidden');
    notice(true, `Welcome, ${user.email.split('@')[0]}!`);
  } else {
    endEdit();
    $('js-login-section').classList.remove('hidden');
    $('js-post-form-section').classList.add('hidden');
    $('js-member-label').textContent = 'Member sign in';
    $('logout-menu').classList.add('hidden');
  }

  $('js-posts-section').classList.remove('hidden');

  displayPosts(); // refresh posts list
});

// Get fresh ID token
const getToken = async () => auth.currentUser ? await auth.currentUser.getIdToken() : null;

// Create post
 
// Pictures: paste, drop or pick. Large ones are shrunk so pages stay fast.
const MAX_IMAGE_SIDE = 1600;
const pendingImages = new Map(); // blob URL -> Blob waiting for upload

async function shrinkImage(file) {
  if (file.type === 'image/gif') return file; // drawing it would lose the animation
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const small = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.86));
  return small && (scale < 1 || small.size < file.size) ? small : file;
}

async function addImages(files) {
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    try {
      const blob = await shrinkImage(file);
      const url = URL.createObjectURL(blob);
      pendingImages.set(url, blob);
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      $('post-content').append(img, document.createElement('br'));
    } catch (err) {
      console.error('Image error:', err);
      notice(false, `Could not read ${file.name}.`);
    }
  }
}

$('js-image-input').addEventListener('change', e => {
  addImages([...e.target.files]);
  e.target.value = '';
});

const editor = $('post-content');
editor.addEventListener('dragover', e => {
  e.preventDefault();
  editor.classList.add('dragging');
});
editor.addEventListener('dragleave', () => editor.classList.remove('dragging'));
editor.addEventListener('drop', e => {
  e.preventDefault();
  editor.classList.remove('dragging');
  addImages([...e.dataTransfer.files]);
});

editor.addEventListener('paste', e => {
  e.preventDefault();
  const files = [...e.clipboardData.files].filter(f => f.type.startsWith('image/'));
  const hasImage = files.length > 0;
  if (hasImage) addImages(files);
  // If no image, insert rich text (preserves <a>, <b>, etc.)
  if (!hasImage) {
    const html = e.clipboardData.getData('text/html');
    if (html) {
      document.execCommand('insertHTML', false, formatPostHtml(html));
    } else {
      const text = e.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, text);
    }
  }
});

// Editing reuses the writing form. A half-written new story is set aside and brought back.
let editing = null; // { id, story, draft } while an existing story is in the form

const readForm = () => ({
  title: $('post-title').value,
  html: $('post-content').innerHTML,
  visibility: $('js-post-form').querySelector('[name="visibility"]').value,
});

function fillForm({ title, html, visibility }) {
  $('js-post-form').reset(); // also closes the picture suggestions
  $('post-title').value = title;
  $('post-content').innerHTML = html;
  $('js-post-form').querySelector('[name="visibility"]').value = visibility;
}

function showEditState() {
  $('js-edit-note').textContent = editing ? 'Editing a published story' : '';
  $('js-edit-note').classList.toggle('hidden', !editing);
  $('js-cancel-edit').classList.toggle('hidden', !editing);
  $('js-save-copy').classList.toggle('hidden', !editing);
  $('js-publish').textContent = editing ? 'Save changes' : 'Publish';
}

function startEdit(story) {
  const draft = editing ? editing.draft : readForm();
  editing = { id: story.id, story, draft };
  fillForm(story);
  showEditState();
  $('js-reader').close();
  $('js-member').open = true;
  $('js-member').scrollIntoView({ behavior: 'smooth' });
  $('post-title').focus({ preventScroll: true });
}

function endEdit() {
  if (!editing) return;
  const { draft } = editing;
  editing = null;
  fillForm(draft);
  showEditState();
}

$('js-cancel-edit').addEventListener('click', () => {
  endEdit();
  $('js-member').open = false;
});

// Submit post with images
$('js-post-form').addEventListener('submit', async e => {
  e.preventDefault();

  const title = $('post-title').value.trim();
  const visibility = $('js-post-form').querySelector('[name="visibility"]').value;
  const contentEl = $('post-content');
  const token = await getToken();

  if (!token) return alert('Please log in');

  const id = editing?.id; // the form may change while pictures upload
  const copy = Boolean(id) && e.submitter?.id === 'js-save-copy';
  const buttons = [$('js-publish'), $('js-save-copy')];
  buttons.forEach(b => { b.disabled = true; }); // no double posts
  try {
    await savePost(e.target, contentEl, { id, copy, title, visibility, token });
  } finally {
    buttons.forEach(b => { b.disabled = false; });
  }
});

async function savePost(form, contentEl, { id, copy, title, visibility, token }) {
  let finalHTML = contentEl.innerHTML;

  // blob 이미지 업로드 및 URL 교체
  const blobImgs = contentEl.querySelectorAll('img[src^="blob:"]');
  const uploadPromises = [];

  for (const img of blobImgs) {
    try {
      const blob = pendingImages.get(img.src) || await (await fetch(img.src)).blob();
      const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
      const fileName = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
      const storageRef = ref(storage, `posts/${fileName}`);

      const task = uploadBytes(storageRef, blob).then(async snapshot => {
        const url = await getDownloadURL(snapshot.ref);
        finalHTML = finalHTML.replace(img.src, url);
      });

      uploadPromises.push(task);
    } catch (err) {
      console.error('Upload error:', err);
    }
  }

  try {
    await Promise.all(uploadPromises);
  } catch (err) {
    console.error('Upload error:', err);
    return alert('Image upload failed. The post was not saved.');
  }
  // 저장 전에 HTML 정리
  const contentToSave = formatPostHtml(finalHTML);

  // JSON으로 보내기 (백엔드에서 req.body로 받음)
  const body = {
    id: copy ? undefined : id, // updating this story
    sameDateAs: copy ? id : undefined, // or splitting a new one off it
    title,
    content: contentToSave, //finalHTML,  // <-- 실제 URL로 교체된 HTML
    visibility
  };

  try {
    const res = await fetch(`${CLOUD_FUNCTIONS_URL}/${id && !copy ? 'updatePost' : 'createPost'}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (res.ok) {
      if (copy) {
        // Bring the whole original back, ready to trim for the next one.
        if (editing?.id === id) {
          fillForm(editing.story);
          $('js-edit-note').textContent = `Saved “${title}” as a new story. The original is back in the form.`;
        }
      } else if (id) {
        endEdit();
        $('js-member').open = false;
      } else {
        form.reset();
        contentEl.innerHTML = '';
      }
      pendingImages.clear();
      notice(true, copy ? 'New story saved.' : id ? 'Changes saved.' : 'Story published.');
      displayPosts();
    } else {
      const err = await res.json();
      alert('Error: ' + (err.error || 'Failed'));
    }
  } catch (err) {
    console.error(err);
    alert('Network error');
  }
}

// Everything a card and the reading view need, from one stored post
function toStory(post) {
  const html = formatPostHtml(post.content);
  const doc = new DOMParser().parseFromString(html.replace(/<br>/g, ' '), 'text/html');
  const cover = doc.querySelector('img')?.getAttribute('src');
  doc.querySelectorAll('a').forEach(a => {
    if (a.textContent.startsWith('http')) a.remove(); // bare links make poor summaries
  });
  const text = [...doc.body.childNodes].map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
  const author = (post.author || 'Unknown').split('@')[0];
  const members = post.visibility === 'private' ? ' · Members only' : '';
  return {
    id: post.id,
    visibility: post.visibility,
    title: post.title || 'Untitled',
    html,
    cover,
    excerpt: text.slice(0, 220),
    meta: `${author} · ${formatDate(post.created_at)}${members}`,
  };
}

let openedStory = null;
$('js-reader-edit').addEventListener('click', () => startEdit(openedStory));
$('js-reader-delete').addEventListener('click', () => deleteStory(openedStory, $('js-reader-delete')));

async function deleteStory({ id, title }, button) {
  if (!confirm(`Delete “${title}”?`)) return;
  const token = await getToken();
  if (!token) return alert('Please log in');

  button.disabled = true;
  try {
    const res = await fetch(`${CLOUD_FUNCTIONS_URL}/deletePost`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Failed');
    if (editing?.id === id) endEdit();
    $('js-reader').close();
    notice(true, 'Story deleted.');
    displayPosts();
  } catch (err) {
    console.error(err);
    alert(`Could not delete: ${err.message}`);
  } finally {
    button.disabled = false;
  }
}

function openStory(story) {
  openedStory = story;
  $('js-reader-actions').classList.toggle('hidden', !auth.currentUser);
  $('js-reader-title').textContent = story.title;
  $('js-reader-meta').textContent = story.meta;
  $('js-reader-body').innerHTML = story.html;
  $('js-reader').showModal();
  $('js-reader').scrollTop = 0;
}

$('js-reader-close').addEventListener('click', () => $('js-reader').close());
// A click on the dimmed background closes the story.
$('js-reader').addEventListener('click', e => {
  if (e.target === $('js-reader')) $('js-reader').close();
});

function storyCard(story) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'card';
  card.innerHTML = `
    ${story.cover ? `<span class="cover"><img src="${escapeHtml(story.cover).replace(/"/g, '&quot;')}" alt="" loading="lazy"></span>` : drawnCover(story.title)}
    <span class="card-text">
      <span class="card-title">${escapeHtml(story.title)}</span>
      <span class="excerpt">${escapeHtml(story.excerpt)}</span>
      <span class="meta">${escapeHtml(story.meta)}</span>
    </span>`;
  // A picture that no longer loads is replaced by a drawn cover.
  card.querySelector('.cover img')?.addEventListener('error', () => {
    card.querySelector('.cover').outerHTML = drawnCover(story.title);
  });
  card.addEventListener('click', () => openStory(story));
  return card;
}

initSuggestions({ form: $('js-post-form'), editor: $('post-content'), titleInput: $('post-title') });

// The introduction sits above the member panel, not in the list. Editing it keeps the same id.
const INTRO_ID = '50q2693PxA7MExKBw647';

// Display posts
let latestRequest = 0;
async function displayPosts() {
  const request = ++latestRequest;
  const container = $('js-posts');
  try {
    const token = await getToken();
    const res = await fetch(`${CLOUD_FUNCTIONS_URL}/getPosts`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error('Failed to fetch');

    const posts = await res.json();
    if (request !== latestRequest) return; // a newer sign-in state has taken over

    if (!Array.isArray(posts) || posts.length === 0) {
      container.innerHTML = '<p class="empty">No stories yet.</p>';
      return;
    }
    const card = post => storyCard(toStory(post));
    $('js-intro').replaceChildren(...posts.filter(post => post.id === INTRO_ID).map(card));
    container.replaceChildren(...posts.filter(post => post.id !== INTRO_ID).map(card));
  } catch (err) {
    console.error('displayPosts error:', err);
    container.innerHTML = '<p class="empty">포스트를 불러오지 못했습니다. 새로고침해 주세요.</p>';
  }
}

// DOM 로드 후 이벤트 바인딩 (이게 핵심! module에서도 완벽 동작)
document.addEventListener('DOMContentLoaded', () => {
  // Home 버튼 이벤트
  const homeBtn = document.getElementById('home-menu');
  if (homeBtn) {
    homeBtn.addEventListener('click', goto_Home);
  }

  // Blog 버튼 이벤트
  const blogBtn = document.getElementById('blog-menu');
  if (blogBtn) {
    blogBtn.addEventListener('click', goto_Blog);
  }

  // Gemini 버튼 이벤트
  const geminiBtn = document.getElementById('gemini-menu');
  if (geminiBtn) {
    geminiBtn.addEventListener('click', openVideoMaker);
  }

  //log out 
  const logoutBtn = document.getElementById('logout-menu');
  if(logoutBtn){
    logoutBtn.addEventListener('click', async()=>{
      try{
        await auth.signOut();
        localStorage.clear();//removeItem('jwt');
        sessionStorage.clear();
        document.cookie.split(";").forEach(c =>{
          document.cookie= c
          .replace(/^ +/, "")
          .replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
        });

      //location.reload(); 
      // 문제는 Firebase Auth의 자동 로그인 기능 .
      // onAuthStateChanged 리스너가 Firebase가 저장한 세션(쿠키)을 보고 자동으로 로그인 상태 복구하기 때문에,
      // signOut()을 해도 바로 다시 로그인돼서 blog.html이 유지.
    
        alert('Log-out-success');
        window.location.href = './blog.html';  // 무조건 blog.html로 강제 이동
      }
      catch(err){
        console.error('Logout error:', err);
      alert('Logout -failed, refresh and retry');
      }
    })
  }
});

const goto_Home = () => {
  window.location.href = './index.html';
}

const goto_Blog = () => {
  window.location.href = './blog.html';
}

const openVideoMaker = () => {
  if (!auth.currentUser) {
    alert('로그인 후에 이용할 수 있습니다.');
    return;
  }
  window.open('https://gemini-animator2.mickeyfromsd.workers.dev/', '_blank', 'noopener');
};

