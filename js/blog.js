// js/blog.js — FINAL WORKING VERSION (Dec 2025)
const CLOUD_FUNCTIONS_URL = 'https://us-central1-pen-from-the-northwest-blog.cloudfunctions.net/api';

//import { DataConnectOperationError } from "firebase/data-connect";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, sendPasswordResetEmail, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import { formatPostHtml, escapeHtml } from "./format.js";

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
    notice(true, `Welcome, ${user.email.split('@')[0]}!`);
  } else {
    $('js-login-section').classList.remove('hidden');
    $('js-post-form-section').classList.add('hidden');
  }

  $('js-posts-section').classList.remove('hidden');

  displayPosts(); // refresh posts list
});

// Get fresh ID token
const getToken = async () => auth.currentUser ? await auth.currentUser.getIdToken() : null;

// Create post
 
// PASTE HANDLER: Supports rich text (links) + images
$('post-content').addEventListener('paste', async (e) => {
  e.preventDefault();
  const items = e.clipboardData.items;
  let hasImage = false;

  for (const item of items) {
    if (item.type.indexOf('image') !== -1) {
      hasImage = true;
      const blob = item.getAsFile();
      const url = URL.createObjectURL(blob);
      const img = document.createElement('img');
      img.src = url;
      img.style.maxWidth = '100%';
      img.style.borderRadius = '8px';
      img.style.margin = '10px 0';
      img.dataset.tempUrl = url; // mark as temp for upload later
      //img.dataset.blob = true;
      $('post-content').appendChild(img);
      $('post-content').appendChild(document.createElement('br'));
    }
  }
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

// Submit post with images
$('js-post-form').addEventListener('submit', async e => {
  e.preventDefault();

  const title = $('post-title').value.trim();
  const visibility = $('js-post-form').querySelector('[name="visibility"]').value;
  const contentEl = $('post-content');
  const token = await getToken();

  if (!token) return alert('Please log in');

  let finalHTML = contentEl.innerHTML;

  // blob 이미지 업로드 및 URL 교체
  const blobImgs = contentEl.querySelectorAll('img[src^="blob:"]');
  const uploadPromises = [];

  for (const img of blobImgs) {
    try {
      const res = await fetch(img.src);
      const blob = await res.blob();
      const fileName = `pasted-${Date.now()}-${Math.random().toString(36).substring(7)}.png`;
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
    title,
    content: contentToSave, //finalHTML,  // <-- 실제 URL로 교체된 HTML
    visibility
  };

  try {
    const res = await fetch(`${CLOUD_FUNCTIONS_URL}/createPost`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (res.ok) {
      e.target.reset();
      contentEl.innerHTML = '';
      alert('Post created successfully!');
      displayPosts();
    } else {
      const err = await res.json();
      alert('Error: ' + (err.error || 'Failed'));
    }
  } catch (err) {
    console.error(err);
    alert('Network error');
  }
});

// Display posts
async function displayPosts() {
  const token = await getToken();
  
  try {
    const res = await fetch(`${CLOUD_FUNCTIONS_URL}/getPosts`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error('Failed to fetch');

    const posts = await res.json();
    const container = $('js-posts');

    // posts가 없거나 배열이 아닐 때
    if (!Array.isArray(posts) || posts.length === 0) {
      container.innerHTML = '<div class="tile-item">No posts yet.</div>';
      return;
    }
    container.innerHTML = posts.map(p => {
      // The API sends Firestore timestamps as {_seconds, _nanoseconds}.
      const seconds = p.created_at?._seconds ?? p.created_at?.seconds;
      const postDate = new Date(seconds != null ? seconds * 1000 : p.created_at);
      const dateStr = p.created_at && !isNaN(postDate.getTime())
        ? postDate.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
        : 'Just now';

      const author = p.author || 'Unknown';
      const visibility = (p.visibility || 'private').toUpperCase();
      //const contentWithLinks = linkify(p.content || '');
      const finalContent = formatPostHtml(p.content);

      
      return `
        <article class="tile-item">
          <h3>${escapeHtml(p.title || 'Untitled')}</h3>
          <p class="post-meta">${escapeHtml(author.split('@')[0])} · ${escapeHtml(dateStr)}${visibility === 'PRIVATE' ? ' · Private' : ''}</p>
          <div class="post-content-preview">${finalContent}</div>
          <button type="button" class="post-more hidden">Read more</button>
        </article>
      `;
    }).join('');
    collapseLongPosts(container);
  } catch (err) {
    console.error('displayPosts 전체 오류:', err);
    $('js-posts').innerHTML = `
      <div class="tile-item" style="color:#c33; text-align:center; padding:20px;">
        포스트을 불러오지 못했습니다.<br>
        <small>새로고침하거나 나중에 다시 시도해주세요.</small>
      </div>`;
  }
}

// Long posts start folded so the list stays easy to scan.
function collapseLongPosts(container) {
  container.querySelectorAll('.tile-item').forEach(item => {
    const body = item.querySelector('.post-content-preview');
    const button = item.querySelector('.post-more');
    body.classList.add('folded');
    const update = () => {
      if (!body.classList.contains('folded')) return;
      button.classList.toggle('hidden', body.scrollHeight <= body.clientHeight + 1);
    };
    update();
    body.querySelectorAll('img').forEach(img => img.addEventListener('load', update));
    button.addEventListener('click', () => {
      const folded = body.classList.toggle('folded');
      button.textContent = folded ? 'Read more' : 'Show less';
      if (folded) item.scrollIntoView({ block: 'nearest' });
    });
  });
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
    geminiBtn.addEventListener('click', open_Gemini);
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

const open_Gemini = () => {
  // const jwt = localStorage.getItem('jwt');
  // if (!jwt) {
  // localStorage에 jwt 저장안함. Firebase - onAuthStateChanged로 로그인 상태 유지.
  if (!auth.currentUser){
     alert('로그인 후에 이용할 수 있습니다.');
    return;
  }
  window.open(
    'https://gemini-animator2.mickeyfromsd.workers.dev/'
    ,'_blank'
    ,'width=1200,height=800,scrollbars=yes,resizable=yes'
  );
};

