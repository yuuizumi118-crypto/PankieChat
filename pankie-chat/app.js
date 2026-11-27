// Pankie Chat — Liquid Glass Telegram-Style App with Firebase Email Auth + Firestore
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { FIREBASE_CONFIG, isFirebaseConfigured } from './firebase-config.js';

const STORAGE_KEY = 'pankie_chat_state_v3';
const BROADCAST_CHANNEL = 'pankie_chat_realtime_sync';

const EMOJIS = ['😀','😂','🥰','😎','🤩','😭','🙏','❤️','🔥','✨','👍','👏','🎉','💯','🤔','😴','🥳','🤝','🚀','💎','🌊','🌸','☕','🍜','🎵','📸','💻','📱'];
const STICKERS = ['🫧','💎','🚀','🦄','🐉','🌈','⚡','🛸','🎧','👑','🦊','🐼'];

const DEFAULT_CHATS = [
  {
    id: 'pankie-ai',
    name: 'Pankie AI Assistant',
    handle: '@pankie_bot',
    folder: 'personal',
    verified: true,
    online: true,
    muted: false,
    color: 'linear-gradient(135deg, #38bdf8, #6366f1)',
    initials: 'PK',
    bio: 'Smart Liquid Glass assistant built into Pankie Chat.',
    unread: 0,
    pinnedMsgId: 'm1',
    createdAt: 1,
    messages: [
      {
        id: 'm1',
        sender: 'Pankie AI Assistant',
        senderUid: 'bot',
        type: 'text',
        text: 'Mingalabar! Welcome to Pankie Chat ✨ Signed in with Email & synced via Liquid Glass UI.',
        time: '09:30 AM',
        createdAt: 1,
        reactions: { '❤️': 1, '🔥': 1 }
      }
    ]
  },
  {
    id: 'saved-messages',
    name: 'Saved Messages',
    handle: '@cloud_storage',
    folder: 'saved',
    verified: true,
    online: true,
    muted: false,
    color: 'linear-gradient(135deg, #0ea5e9, #2dd4bf)',
    initials: 'SM',
    bio: 'Your personal cloud notes, links, photos, and files.',
    unread: 0,
    pinnedMsgId: null,
    createdAt: 2,
    messages: []
  },
  {
    id: 'pankie-group',
    name: 'Pankie Community Group',
    handle: 'Shared Chat Room',
    folder: 'groups',
    verified: false,
    online: true,
    muted: false,
    color: 'linear-gradient(135deg, #a855f7, #ec4899)',
    initials: 'PC',
    bio: 'Any signed-in email user can chat here in real time.',
    unread: 0,
    pinnedMsgId: null,
    createdAt: 3,
    messages: []
  },
  {
    id: 'pankie-channel',
    name: 'Pankie Official Channel',
    handle: 'Announcements',
    folder: 'channels',
    verified: true,
    online: false,
    muted: false,
    color: 'linear-gradient(135deg, #f59e0b, #ef4444)',
    initials: 'PO',
    bio: 'Official announcements and feature updates.',
    unread: 0,
    pinnedMsgId: null,
    createdAt: 4,
    messages: []
  }
];

let state = loadLocalState();
let db = null;
let auth = null;
let currentUid = 'local_user';
let currentUserEmail = '';
let cloudEnabled = false;
let authMode = 'login'; // 'login' | 'signup'
let unsubscribeChats = null;
let unsubscribeMessages = null;

let replyToMsg = null;
let editingMsgId = null;
let contextTargetMsgId = null;
let mediaRecorder = null;
let audioChunks = [];
let recInterval = null;
let recSeconds = 0;

const syncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(BROADCAST_CHANNEL) : null;
if (syncChannel) {
  syncChannel.onmessage = (event) => {
    if (!cloudEnabled && event.data && event.data.type === 'STATE_UPDATE') {
      state = event.data.payload;
      renderAll();
    }
  };
}

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    theme: 'dark',
    myName: 'Pankie User',
    activeChatId: 'pankie-ai',
    activeFolder: 'all',
    chats: structuredClone(DEFAULT_CHATS)
  };
}

function saveLocalState(broadcast = true) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (broadcast && syncChannel) {
      syncChannel.postMessage({ type: 'STATE_UPDATE', payload: state });
    }
  } catch (e) {
    console.warn('Local storage error:', e);
  }
}

const authScreen = document.getElementById('authScreen');
const appShell = document.getElementById('app');
const authErrorMsg = document.getElementById('authErrorMsg');

function showAppShell() {
  authScreen.classList.add('hidden');
  appShell.classList.remove('hidden');
}

function showAuthScreen() {
  appShell.classList.add('hidden');
  authScreen.classList.remove('hidden');
}

function setAuthError(msg) {
  if (!msg) {
    authErrorMsg.classList.add('hidden');
    authErrorMsg.textContent = '';
  } else {
    authErrorMsg.classList.remove('hidden');
    authErrorMsg.textContent = msg;
  }
}

// Initialize Firebase Auth + Firestore if configured
function initFirebase() {
  if (!isFirebaseConfigured()) {
    updateCloudStatus(false, 'Local Demo Mode (Configure firebase-config.js)');
    return;
  }

  try {
    const app = initializeApp(FIREBASE_CONFIG);
    auth = getAuth(app);
    db = getFirestore(app);
    updateCloudStatus(true, 'Firebase Ready • Please Log In');

    onAuthStateChanged(auth, async (user) => {
      if (user) {
        currentUid = user.uid;
        currentUserEmail = user.email || '';
        cloudEnabled = true;
        if (user.displayName) {
          state.myName = user.displayName;
        } else if (currentUserEmail) {
          state.myName = currentUserEmail.split('@')[0];
        }
        document.getElementById('myEmailLabel').textContent = currentUserEmail || `UID: ${currentUid.slice(0, 8)}`;
        updateCloudStatus(true, `Signed in: ${currentUserEmail || 'User'}`);
        showAppShell();
        renderAll();
        await seedDefaultChatsIfEmpty();
        subscribeToFirestoreChats();
        subscribeToFirestoreMessages(state.activeChatId);
      } else {
        cloudEnabled = false;
        currentUid = 'local_user';
        currentUserEmail = '';
        if (unsubscribeChats) unsubscribeChats();
        if (unsubscribeMessages) unsubscribeMessages();
        showAuthScreen();
      }
    });
  } catch (err) {
    console.error('Firebase init error:', err);
    setAuthError('Firebase initialization error. Check firebase-config.js');
  }
}

function updateCloudStatus(online, label) {
  const dot = document.getElementById('cloudStatusDot');
  const text = document.getElementById('cloudStatusText');
  const badge = document.getElementById('firebaseBadge');
  dot.className = `cloud-dot ${online ? 'online' : 'offline'}`;
  text.textContent = label;
  badge.textContent = online ? 'Firestore Live' : 'Local Fallback';
}

// Auth Tab Switching & Form Submit
document.getElementById('authTabLogin').onclick = () => {
  authMode = 'login';
  document.getElementById('authTabLogin').classList.add('active');
  document.getElementById('authTabSignup').classList.remove('active');
  document.getElementById('signupNameWrap').classList.add('hidden');
  document.getElementById('authSubmitBtn').textContent = 'Log In';
  setAuthError('');
};

document.getElementById('authTabSignup').onclick = () => {
  authMode = 'signup';
  document.getElementById('authTabSignup').classList.add('active');
  document.getElementById('authTabLogin').classList.remove('active');
  document.getElementById('signupNameWrap').classList.remove('hidden');
  document.getElementById('authSubmitBtn').textContent = 'Create Account';
  setAuthError('');
};

document.getElementById('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  setAuthError('');

  const email = document.getElementById('authEmailInput').value.trim();
  const password = document.getElementById('authPasswordInput').value;
  const displayName = document.getElementById('authNameInput').value.trim();

  if (!isFirebaseConfigured() || !auth) {
    // Allow instant local email login if firebase-config.js is not set yet
    state.myName = displayName || email.split('@')[0] || 'Pankie User';
    currentUserEmail = email;
    document.getElementById('myEmailLabel').textContent = email + ' (Local)';
    saveLocalState();
    showAppShell();
    renderAll();
    return;
  }

  const submitBtn = document.getElementById('authSubmitBtn');
  submitBtn.disabled = true;

  try {
    if (authMode === 'signup') {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const finalName = displayName || email.split('@')[0];
      await updateProfile(cred.user, { displayName: finalName });
      state.myName = finalName;
      await setDoc(doc(db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        name: finalName,
        email,
        updatedAt: Date.now()
      }, { merge: true });
    } else {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      await setDoc(doc(db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        name: cred.user.displayName || email.split('@')[0],
        email,
        updatedAt: Date.now()
      }, { merge: true });
    }
  } catch (err) {
    setAuthError(err.message || 'Authentication failed. Please check email and password.');
  } finally {
    submitBtn.disabled = false;
  }
});

document.getElementById('guestLocalBtn').onclick = () => {
  cloudEnabled = false;
  document.getElementById('myEmailLabel').textContent = 'Local Demo Session';
  showAppShell();
  renderAll();
};

document.getElementById('logoutBtn').onclick = async () => {
  document.getElementById('settingsModal').classList.add('hidden');
  if (auth && isFirebaseConfigured()) {
    await signOut(auth);
  }
  showAuthScreen();
};

async function seedDefaultChatsIfEmpty() {
  if (!db) return;
  for (const chat of DEFAULT_CHATS) {
    const chatRef = doc(db, 'chats', chat.id);
    await setDoc(chatRef, {
      name: chat.name,
      handle: chat.handle,
      folder: chat.folder,
      verified: chat.verified,
      online: chat.online,
      muted: chat.muted,
      color: chat.color,
      initials: chat.initials,
      bio: chat.bio,
      pinnedMsgId: chat.pinnedMsgId || null,
      createdAt: chat.createdAt
    }, { merge: true });

    for (const msg of chat.messages) {
      const msgRef = doc(db, 'chats', chat.id, 'messages', msg.id);
      await setDoc(msgRef, {
        sender: msg.sender,
        senderUid: msg.senderUid || 'bot',
        type: msg.type,
        text: msg.text || '',
        time: msg.time,
        createdAt: msg.createdAt || Date.now(),
        reactions: msg.reactions || {}
      }, { merge: true });
    }
  }
}

function subscribeToFirestoreChats() {
  if (!db) return;
  if (unsubscribeChats) unsubscribeChats();

  const q = query(collection(db, 'chats'), orderBy('createdAt', 'asc'));
  unsubscribeChats = onSnapshot(q, (snapshot) => {
    const existingMsgMap = new Map(state.chats.map(c => [c.id, c.messages || []]));
    const firestoreChats = [];
    snapshot.forEach((docSnap) => {
      const d = docSnap.data();
      firestoreChats.push({
        id: docSnap.id,
        name: d.name || 'Chat',
        handle: d.handle || '',
        folder: d.folder || 'personal',
        verified: Boolean(d.verified),
        online: d.online !== false,
        muted: Boolean(d.muted),
        color: d.color || 'linear-gradient(135deg, #38bdf8, #6366f1)',
        initials: d.initials || 'PK',
        bio: d.bio || '',
        unread: d.unread || 0,
        pinnedMsgId: d.pinnedMsgId || null,
        createdAt: d.createdAt || 0,
        messages: existingMsgMap.get(docSnap.id) || []
      });
    });

    if (firestoreChats.length) {
      state.chats = firestoreChats;
      renderAll();
    }
  });
}

function subscribeToFirestoreMessages(chatId) {
  if (!db || !chatId) return;
  if (unsubscribeMessages) unsubscribeMessages();

  const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'asc'));
  unsubscribeMessages = onSnapshot(q, (snapshot) => {
    const msgs = [];
    snapshot.forEach((mDoc) => {
      const md = mDoc.data();
      msgs.push({
        id: mDoc.id,
        sender: md.sender || 'User',
        senderUid: md.senderUid || '',
        out: md.senderUid === currentUid,
        type: md.type || 'text',
        text: md.text || '',
        dataUrl: md.dataUrl || '',
        fileName: md.fileName || '',
        fileSize: md.fileSize || '',
        duration: md.duration || '',
        time: md.time || formatNow(),
        createdAt: md.createdAt || Date.now(),
        edited: Boolean(md.edited),
        reactions: md.reactions || {},
        replyTo: md.replyTo || null
      });
    });

    const chat = state.chats.find(c => c.id === chatId);
    if (chat) {
      chat.messages = msgs;
      renderActiveChat();
      renderChatList();
    }
  });
}

const chatListEl = document.getElementById('chatList');
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const folderTabs = document.getElementById('folderTabs');
const messageContainer = document.getElementById('messageContainer');
const messageInput = document.getElementById('messageInput');
const voiceOrSendBtn = document.getElementById('voiceOrSendBtn');
const micIcon = document.getElementById('micIcon');
const sendIcon = document.getElementById('sendIcon');
const emojiDrawer = document.getElementById('emojiDrawer');
const msgContextMenu = document.getElementById('msgContextMenu');

function getActiveChat() {
  return state.chats.find(c => c.id === state.activeChatId) || state.chats[0];
}

function formatNow() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderAll() {
  document.body.className = state.theme === 'light' ? 'theme-light' : 'theme-dark';
  document.getElementById('myDisplayName').value = state.myName;
  document.getElementById('myAvatarBadge').textContent = (state.myName || 'ME').slice(0, 2).toUpperCase();
  renderFolders();
  renderChatList();
  renderActiveChat();
}

function renderFolders() {
  const totalUnread = state.chats.reduce((acc, c) => acc + (c.unread || 0), 0);
  const badgeAll = document.getElementById('badgeAll');
  badgeAll.textContent = totalUnread;
  badgeAll.style.display = totalUnread > 0 ? 'inline-block' : 'none';

  document.querySelectorAll('.folder-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.folder === state.activeFolder);
  });
}

function renderChatList() {
  const queryText = searchInput.value.trim().toLowerCase();
  clearSearchBtn.classList.toggle('hidden', !queryText);

  const filtered = state.chats.filter(chat => {
    const folderMatch = state.activeFolder === 'all' || chat.folder === state.activeFolder;
    if (!folderMatch) return false;
    if (!queryText) return true;
    return (
      chat.name.toLowerCase().includes(queryText) ||
      chat.messages.some(m => (m.text || '').toLowerCase().includes(queryText))
    );
  });

  chatListEl.innerHTML = '';
  filtered.forEach(chat => {
    const lastMsg = chat.messages[chat.messages.length - 1];
    let preview = 'No messages yet';
    if (lastMsg) {
      if (lastMsg.type === 'image') preview = '🖼️ Photo';
      else if (lastMsg.type === 'file') preview = `📎 ${lastMsg.fileName}`;
      else if (lastMsg.type === 'voice') preview = `🎤 Voice (${lastMsg.duration || '0:03'})`;
      else if (lastMsg.type === 'sticker') preview = `${lastMsg.text} Sticker`;
      else preview = lastMsg.text;
    }

    const item = document.createElement('div');
    item.className = `chat-item ${chat.id === state.activeChatId ? 'active' : ''}`;
    item.innerHTML = `
      <div class="avatar" style="background:${chat.color}">
        ${chat.initials}
        ${chat.online ? '<span class="online-dot"></span>' : ''}
      </div>
      <div class="chat-item-body">
        <div class="chat-item-top">
          <span class="chat-item-name">${escapeHtml(chat.name)} ${chat.muted ? '🔇' : ''}</span>
          <span class="chat-item-time">${lastMsg ? lastMsg.time : ''}</span>
        </div>
        <div class="chat-item-bottom">
          <span class="chat-item-preview">${escapeHtml(preview)}</span>
          ${chat.unread > 0 ? `<span class="unread-pill">${chat.unread}</span>` : ''}
        </div>
      </div>
    `;
    item.onclick = () => selectChat(chat.id);
    chatListEl.appendChild(item);
  });
}

function selectChat(chatId) {
  state.activeChatId = chatId;
  const chat = getActiveChat();
  if (chat) chat.unread = 0;
  cancelComposerContext();
  saveLocalState(false);
  if (cloudEnabled) {
    subscribeToFirestoreMessages(chatId);
  }
  renderAll();
  appShell.classList.add('mobile-chat-open');
}

function renderActiveChat() {
  const chat = getActiveChat();
  if (!chat) return;

  const headerAvatar = document.getElementById('headerAvatar');
  headerAvatar.style.background = chat.color;
  headerAvatar.textContent = chat.initials;

  document.getElementById('headerName').textContent = chat.name;
  document.getElementById('verifiedBadge').classList.toggle('hidden', !chat.verified);
  document.getElementById('headerStatus').textContent = chat.typing
    ? 'typing...'
    : chat.online
      ? 'online'
      : chat.handle;

  document.getElementById('profileAvatarLarge').style.background = chat.color;
  document.getElementById('profileAvatarLarge').textContent = chat.initials;
  document.getElementById('profileNameLarge').textContent = chat.name;
  document.getElementById('profileHandle').textContent = chat.handle;
  document.getElementById('profileBio').textContent = chat.bio || '';
  document.getElementById('muteStateText').textContent = chat.muted ? 'Muted' : 'On';

  const pinnedBanner = document.getElementById('pinnedBanner');
  const pinnedMsg = chat.messages.find(m => m.id === chat.pinnedMsgId);
  if (pinnedMsg) {
    pinnedBanner.classList.remove('hidden');
    document.getElementById('pinnedText').textContent = pinnedMsg.text || '[Attachment]';
  } else {
    pinnedBanner.classList.add('hidden');
  }

  const inChatQuery = document.getElementById('inChatSearchInput').value.trim().toLowerCase();
  let matchCount = 0;

  messageContainer.innerHTML = `<div class="date-divider">Today</div>`;
  chat.messages.forEach(msg => {
    const isOut = cloudEnabled ? msg.senderUid === currentUid : Boolean(msg.out);
    const isMatch = inChatQuery && (msg.text || '').toLowerCase().includes(inChatQuery);
    if (isMatch) matchCount++;

    const row = document.createElement('div');
    row.className = `msg-row ${isOut ? 'out' : 'in'} ${isMatch ? 'highlight' : ''}`;
    row.dataset.msgId = msg.id;

    let replyHtml = msg.replyTo
      ? `<div class="msg-reply-quote"><strong>${escapeHtml(msg.replyTo.sender)}</strong><div>${escapeHtml(msg.replyTo.text)}</div></div>`
      : '';

    let bodyHtml = '';
    if (msg.type === 'sticker') bodyHtml = `<div class="sticker-msg">${msg.text}</div>`;
    else if (msg.type === 'image') bodyHtml = `<img src="${msg.dataUrl}" alt="Photo" class="msg-image" />${msg.text ? `<div>${escapeHtml(msg.text)}</div>` : ''}`;
    else if (msg.type === 'file') bodyHtml = `<div class="msg-file-card"><span>📄</span><div><strong>${escapeHtml(msg.fileName)}</strong><div class="small">${escapeHtml(msg.fileSize || '')}</div></div></div>`;
    else if (msg.type === 'voice') bodyHtml = `<div class="voice-player"><button class="voice-play-btn" data-audio="${msg.dataUrl || ''}">▶</button><div class="voice-wave"></div><span class="small">${msg.duration || '0:03'}</span></div>`;
    else bodyHtml = `<div>${escapeHtml(msg.text)}</div>`;

    const reactionsEntries = Object.entries(msg.reactions || {}).filter(([, c]) => c > 0);
    const reactionsHtml = reactionsEntries.length
      ? `<div class="reactions-row">${reactionsEntries.map(([em, c]) => `<button class="reaction-chip" data-msg="${msg.id}" data-react="${em}">${em} ${c}</button>`).join('')}</div>`
      : '';

    const senderLabel = !isOut && chat.folder !== 'personal'
      ? `<div class="msg-sender">${escapeHtml(msg.sender)}</div>`
      : (!isOut && cloudEnabled && msg.senderUid !== 'bot'
          ? `<div class="msg-sender">${escapeHtml(msg.sender)}</div>`
          : '');

    row.innerHTML = `
      <div class="msg-bubble ${msg.type === 'sticker' ? 'sticker-msg' : ''}">
        ${senderLabel}
        ${replyHtml}
        ${bodyHtml}
        <div class="msg-footer">
          ${msg.edited ? '<span>edited</span>' : ''}
          <span>${msg.time}</span>
          ${isOut ? '<span>✓✓</span>' : ''}
        </div>
      </div>
      ${reactionsHtml}
    `;

    const bubble = row.querySelector('.msg-bubble');
    bubble.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openContextMenu(e.clientX, e.clientY, msg.id);
    });
    bubble.addEventListener('click', (e) => {
      if (e.target.classList.contains('voice-play-btn')) {
        playVoiceNote(e.target);
        return;
      }
      openContextMenu(e.clientX, e.clientY, msg.id);
    });

    row.querySelectorAll('.reaction-chip').forEach(chip => {
      chip.onclick = (e) => {
        e.stopPropagation();
        toggleReaction(msg.id, chip.dataset.react);
      };
    });

    messageContainer.appendChild(row);
  });

  document.getElementById('inChatMatchCount').textContent = inChatQuery ? `${matchCount} found` : '';
  renderSharedMedia(chat);
  scrollToBottom();
}

function renderSharedMedia(chat) {
  const grid = document.getElementById('sharedMediaGrid');
  const images = chat.messages.filter(m => m.type === 'image' && m.dataUrl);
  if (!images.length) {
    grid.innerHTML = `<p class="muted small">No shared photos yet</p>`;
    return;
  }
  grid.innerHTML = images.map(img => `<img src="${img.dataUrl}" alt="Shared" />`).join('');
}

async function sendMessage(payload) {
  const chat = getActiveChat();
  if (!chat) return;

  if (editingMsgId && payload.type === 'text') {
    if (cloudEnabled && db) {
      await updateDoc(doc(db, 'chats', chat.id, 'messages', editingMsgId), {
        text: payload.text,
        edited: true
      });
    } else {
      const target = chat.messages.find(m => m.id === editingMsgId);
      if (target) {
        target.text = payload.text;
        target.edited = true;
      }
      saveLocalState();
      renderAll();
    }
    cancelComposerContext();
    return;
  }

  const newMsg = {
    id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    sender: state.myName,
    senderUid: currentUid,
    out: true,
    time: formatNow(),
    createdAt: Date.now(),
    reactions: {},
    replyTo: replyToMsg ? { sender: replyToMsg.sender, text: replyToMsg.text || '[Attachment]' } : null,
    ...payload
  };

  cancelComposerContext();

  if (cloudEnabled && db) {
    await setDoc(doc(db, 'chats', chat.id, 'messages', newMsg.id), newMsg);
  } else {
    chat.messages.push(newMsg);
    saveLocalState();
    renderAll();
  }

  if (chat.id === 'pankie-ai') {
    simulateAiReply(chat, newMsg);
  }
}

function simulateAiReply(chat, userMsg) {
  chat.typing = true;
  renderActiveChat();

  setTimeout(async () => {
    chat.typing = false;
    const replyMsg = {
      id: 'ai_' + Date.now(),
      sender: 'Pankie AI Assistant',
      senderUid: 'bot',
      out: false,
      type: 'text',
      text: `Hi ${state.myName}! Received "${userMsg.text || 'Attachment'}" on Pankie Chat ✨`,
      time: formatNow(),
      createdAt: Date.now(),
      reactions: {}
    };

    if (cloudEnabled && db) {
      await setDoc(doc(db, 'chats', chat.id, 'messages', replyMsg.id), replyMsg);
    } else {
      chat.messages.push(replyMsg);
      saveLocalState();
      renderAll();
    }
  }, 850);
}

messageInput.addEventListener('input', () => {
  messageInput.style.height = 'auto';
  messageInput.style.height = Math.min(messageInput.scrollHeight, 120) + 'px';
  const hasText = messageInput.value.trim().length > 0;
  micIcon.classList.toggle('hidden', hasText);
  sendIcon.classList.toggle('hidden', !hasText);
});

messageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    handleSendClick();
  }
});

voiceOrSendBtn.addEventListener('click', handleSendClick);

function handleSendClick() {
  const text = messageInput.value.trim();
  if (text) {
    messageInput.value = '';
    messageInput.style.height = 'auto';
    micIcon.classList.remove('hidden');
    sendIcon.classList.add('hidden');
    sendMessage({ type: 'text', text });
  } else {
    toggleVoiceRecording();
  }
}

async function toggleVoiceRecording() {
  const recordingBar = document.getElementById('recordingBar');
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
    return;
  }

  recSeconds = 0;
  document.getElementById('recTimer').textContent = '0:00';
  recordingBar.classList.remove('hidden');
  recInterval = setInterval(() => {
    recSeconds++;
    const mins = Math.floor(recSeconds / 60);
    const secs = String(recSeconds % 60).padStart(2, '0');
    document.getElementById('recTimer').textContent = `${mins}:${secs}`;
  }, 1000);

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = e => audioChunks.push(e.data);
    mediaRecorder.onstop = () => {
      clearInterval(recInterval);
      recordingBar.classList.add('hidden');
      stream.getTracks().forEach(t => t.stop());
      const duration = document.getElementById('recTimer').textContent;
      const blob = new Blob(audioChunks, { type: 'audio/webm' });
      const reader = new FileReader();
      reader.onloadend = () => sendMessage({ type: 'voice', duration, dataUrl: reader.result });
      reader.readAsDataURL(blob);
      mediaRecorder = null;
    };
    mediaRecorder.start();
  } catch {
    setTimeout(() => {
      clearInterval(recInterval);
      recordingBar.classList.add('hidden');
      sendMessage({ type: 'voice', duration: '0:03', dataUrl: '' });
    }, 1500);
  }
}

document.getElementById('cancelRecBtn').onclick = () => {
  clearInterval(recInterval);
  document.getElementById('recordingBar').classList.add('hidden');
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.onstop = null;
    mediaRecorder.stop();
    mediaRecorder = null;
  }
};

function playVoiceNote(btn) {
  const src = btn.dataset.audio;
  if (src) {
    const audio = new Audio(src);
    btn.textContent = '❚❚';
    audio.play();
    audio.onended = () => (btn.textContent = '▶');
  } else {
    btn.textContent = '❚❚';
    setTimeout(() => (btn.textContent = '▶'), 1500);
  }
}

document.getElementById('attachBtn').onclick = () => document.getElementById('fileInput').click();
document.getElementById('fileInput').onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (file.type.startsWith('image/')) {
      sendMessage({ type: 'image', dataUrl: reader.result, text: '' });
    } else {
      const kb = Math.max(1, Math.round(file.size / 1024)) + ' KB';
      sendMessage({ type: 'file', fileName: file.name, fileSize: kb });
    }
  };
  reader.readAsDataURL(file);
  e.target.value = '';
};

function initEmojiDrawer() {
  const emojiGrid = document.getElementById('emojiGrid');
  const stickerGrid = document.getElementById('stickerGrid');

  EMOJIS.forEach(em => {
    const btn = document.createElement('button');
    btn.textContent = em;
    btn.onclick = () => {
      messageInput.value += em;
      messageInput.dispatchEvent(new Event('input'));
      messageInput.focus();
    };
    emojiGrid.appendChild(btn);
  });

  STICKERS.forEach(st => {
    const btn = document.createElement('button');
    btn.textContent = st;
    btn.onclick = () => {
      emojiDrawer.classList.add('hidden');
      sendMessage({ type: 'sticker', text: st });
    };
    stickerGrid.appendChild(btn);
  });

  document.querySelectorAll('.drawer-tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('.drawer-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const isEmoji = tab.dataset.drawer === 'emojis';
      emojiGrid.classList.toggle('hidden', !isEmoji);
      stickerGrid.classList.toggle('hidden', isEmoji);
    };
  });
}

document.getElementById('emojiBtn').onclick = (e) => {
  e.stopPropagation();
  emojiDrawer.classList.toggle('hidden');
};

function openContextMenu(x, y, msgId) {
  contextTargetMsgId = msgId;
  msgContextMenu.classList.remove('hidden');
  const left = Math.min(x, window.innerWidth - 215);
  const top = Math.min(y, window.innerHeight - 250);
  msgContextMenu.style.left = Math.max(12, left) + 'px';
  msgContextMenu.style.top = Math.max(12, top) + 'px';
}

document.querySelectorAll('.quick-reactions button').forEach(btn => {
  btn.onclick = () => {
    if (contextTargetMsgId) toggleReaction(contextTargetMsgId, btn.dataset.react);
    msgContextMenu.classList.add('hidden');
  };
});

document.querySelectorAll('.ctx-item').forEach(btn => {
  btn.onclick = async () => {
    const chat = getActiveChat();
    const msg = chat.messages.find(m => m.id === contextTargetMsgId);
    msgContextMenu.classList.add('hidden');
    if (!msg) return;

    const action = btn.dataset.action;
    if (action === 'reply') {
      replyToMsg = msg;
      editingMsgId = null;
      showComposerContext(`Reply to ${msg.sender}`, msg.text || '[Attachment]');
    } else if (action === 'edit' && msg.type === 'text') {
      editingMsgId = msg.id;
      replyToMsg = null;
      messageInput.value = msg.text;
      messageInput.dispatchEvent(new Event('input'));
      showComposerContext('Editing message', msg.text);
    } else if (action === 'pin') {
      const nextPin = chat.pinnedMsgId === msg.id ? null : msg.id;
      if (cloudEnabled && db) {
        await updateDoc(doc(db, 'chats', chat.id), { pinnedMsgId: nextPin });
      } else {
        chat.pinnedMsgId = nextPin;
        saveLocalState();
        renderActiveChat();
      }
    } else if (action === 'copy' && msg.text) {
      navigator.clipboard?.writeText(msg.text);
    } else if (action === 'delete') {
      if (cloudEnabled && db) {
        await deleteDoc(doc(db, 'chats', chat.id, 'messages', msg.id));
      } else {
        chat.messages = chat.messages.filter(m => m.id !== msg.id);
        if (chat.pinnedMsgId === msg.id) chat.pinnedMsgId = null;
        saveLocalState();
        renderAll();
      }
    }
  };
});

async function toggleReaction(msgId, emoji) {
  const chat = getActiveChat();
  const msg = chat.messages.find(m => m.id === msgId);
  if (!msg) return;
  const reactions = { ...(msg.reactions || {}) };
  reactions[emoji] = reactions[emoji] ? 0 : 1;

  if (cloudEnabled && db) {
    await updateDoc(doc(db, 'chats', chat.id, 'messages', msgId), { reactions });
  } else {
    msg.reactions = reactions;
    saveLocalState();
    renderActiveChat();
  }
}

function showComposerContext(title, preview) {
  document.getElementById('composerContextBar').classList.remove('hidden');
  document.getElementById('contextTitle').textContent = title;
  document.getElementById('contextPreview').textContent = preview;
  messageInput.focus();
}

function cancelComposerContext() {
  replyToMsg = null;
  editingMsgId = null;
  document.getElementById('composerContextBar').classList.add('hidden');
}

document.getElementById('cancelContextBtn').onclick = cancelComposerContext;

folderTabs.addEventListener('click', (e) => {
  const tab = e.target.closest('.folder-tab');
  if (!tab) return;
  state.activeFolder = tab.dataset.folder;
  renderFolders();
  renderChatList();
});

searchInput.addEventListener('input', renderChatList);
clearSearchBtn.onclick = () => {
  searchInput.value = '';
  renderChatList();
};

document.getElementById('mobileBackBtn').onclick = () => appShell.classList.remove('mobile-chat-open');
document.getElementById('toggleProfileBtn').onclick = () => document.getElementById('profileDrawer').classList.toggle('hidden');
document.getElementById('chatInfoTrigger').onclick = () => document.getElementById('profileDrawer').classList.remove('hidden');
document.getElementById('closeProfileBtn').onclick = () => document.getElementById('profileDrawer').classList.add('hidden');

document.getElementById('muteToggleBtn').onclick = async () => {
  const chat = getActiveChat();
  const nextMuted = !chat.muted;
  if (cloudEnabled && db) {
    await updateDoc(doc(db, 'chats', chat.id), { muted: nextMuted });
  } else {
    chat.muted = nextMuted;
    saveLocalState();
    renderAll();
  }
};

document.getElementById('clearChatBtn').onclick = () => {
  const chat = getActiveChat();
  chat.messages = [];
  chat.pinnedMsgId = null;
  saveLocalState();
  renderAll();
};

document.getElementById('unpinBtn').onclick = async () => {
  const chat = getActiveChat();
  if (cloudEnabled && db) {
    await updateDoc(doc(db, 'chats', chat.id), { pinnedMsgId: null });
  } else {
    chat.pinnedMsgId = null;
    saveLocalState();
    renderActiveChat();
  }
};

document.getElementById('inChatSearchBtn').onclick = () => {
  document.getElementById('inChatSearchBar').classList.toggle('hidden');
  document.getElementById('inChatSearchInput').focus();
};
document.getElementById('closeInChatSearch').onclick = () => {
  document.getElementById('inChatSearchBar').classList.add('hidden');
  document.getElementById('inChatSearchInput').value = '';
  renderActiveChat();
};
document.getElementById('inChatSearchInput').addEventListener('input', renderActiveChat);

document.getElementById('menuBtn').onclick = () => document.getElementById('settingsModal').classList.remove('hidden');
document.getElementById('closeSettingsBtn').onclick = () => document.getElementById('settingsModal').classList.add('hidden');
document.getElementById('themeToggleBtn').onclick = () => {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  saveLocalState();
  renderAll();
};
document.getElementById('myDisplayName').addEventListener('change', async (e) => {
  state.myName = e.target.value.trim() || 'Pankie User';
  saveLocalState();
  renderAll();
  if (cloudEnabled && auth?.currentUser) {
    await updateProfile(auth.currentUser, { displayName: state.myName }).catch(() => {});
  }
});

document.getElementById('newChatBtn').onclick = () => document.getElementById('newChatModal').classList.remove('hidden');
document.getElementById('closeNewChatBtn').onclick = () => document.getElementById('newChatModal').classList.add('hidden');
document.getElementById('createChatConfirmBtn').onclick = async () => {
  const name = document.getElementById('newChatNameInput').value.trim();
  const folder = document.getElementById('newChatTypeSelect').value;
  if (!name) return;
  const newChat = {
    id: 'chat_' + Date.now(),
    name,
    handle: '@' + name.toLowerCase().replace(/\s+/g, '_'),
    folder,
    verified: false,
    online: true,
    muted: false,
    color: 'linear-gradient(135deg, #2dd4bf, #3b82f6)',
    initials: name.slice(0, 2).toUpperCase(),
    bio: 'Created on Pankie Chat',
    unread: 0,
    pinnedMsgId: null,
    createdAt: Date.now(),
    messages: []
  };

  if (cloudEnabled && db) {
    await setDoc(doc(db, 'chats', newChat.id), newChat);
  } else {
    state.chats.unshift(newChat);
    saveLocalState();
  }

  state.activeChatId = newChat.id;
  document.getElementById('newChatNameInput').value = '';
  document.getElementById('newChatModal').classList.add('hidden');
  renderAll();
};

function startCall(type) {
  const chat = getActiveChat();
  document.getElementById('callAvatar').style.background = chat.color;
  document.getElementById('callAvatar').textContent = chat.initials;
  document.getElementById('callTargetName').textContent = `${chat.name} (${type})`;
  document.getElementById('callStatusText').textContent = 'Connecting encrypted Liquid Glass stream...';
  document.getElementById('callModal').classList.remove('hidden');
  setTimeout(() => {
    document.getElementById('callStatusText').textContent = '00:01 • Connected';
  }, 1400);
}
document.getElementById('voiceCallBtn').onclick = () => startCall('Voice Call');
document.getElementById('videoCallBtn').onclick = () => startCall('Video Call');
document.getElementById('endCallBtn').onclick = () => document.getElementById('callModal').classList.add('hidden');

document.addEventListener('click', (e) => {
  if (!msgContextMenu.contains(e.target)) msgContextMenu.classList.add('hidden');
  if (!emojiDrawer.contains(e.target) && e.target.id !== 'emojiBtn') emojiDrawer.classList.add('hidden');
});

function scrollToBottom() {
  messageContainer.scrollTop = messageContainer.scrollHeight;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

initEmojiDrawer();
renderAll();
initFirebase();
