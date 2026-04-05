/* ============================================
   PARLA — Application Logic
   ============================================ */

(function () {
  'use strict';

  // ==========================================
  // IndexedDB
  // ==========================================
  const DB_NAME = 'parla';
  const DB_VERSION = 1;
  let db;

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains('prefs')) d.createObjectStore('prefs');
        if (!d.objectStoreNames.contains('favorites')) d.createObjectStore('favorites', { keyPath: 'id' });
      };
      req.onsuccess = (e) => { db = e.target.result; resolve(db); };
      req.onerror = (e) => reject(e);
    });
  }

  function dbPut(store, key, value) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      if (key !== null) tx.objectStore(store).put(value, key);
      else tx.objectStore(store).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = (e) => reject(e);
    });
  }

  function dbGet(store, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = (e) => reject(e);
    });
  }

  function dbGetAll(store) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = (e) => reject(e);
    });
  }

  function dbDelete(store, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = (e) => reject(e);
    });
  }

  function dbClear(store) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = (e) => reject(e);
    });
  }

  // ==========================================
  // State
  // ==========================================
  let favorites = new Set();
  let voicePref = 'female';
  let textSize = 'normal';
  let audioVolume = 1;
  let setupDone = false;
  let audioUnlocked = false;

  // Training state
  let trainingPhrases = [];
  let trainingIndex = 0;
  let trainingCorrect = 0;
  let trainingPartial = 0;

  // ==========================================
  // iOS Audio Unlock
  // ==========================================
  function unlockAudio() {
    if (audioUnlocked) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
    // Also trigger speechSynthesis
    const u = new SpeechSynthesisUtterance('');
    u.volume = 0;
    speechSynthesis.speak(u);
    audioUnlocked = true;
  }

  document.addEventListener('touchstart', unlockAudio, { once: true });
  document.addEventListener('click', unlockAudio, { once: true });

  // ==========================================
  // TTS — playItalian()
  // ==========================================
  function playItalian(text, onEnd) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT';
    u.rate = 0.85;
    u.pitch = 1.0;
    u.volume = audioVolume;

    // Try to pick an Italian voice
    const voices = speechSynthesis.getVoices();
    const italianVoices = voices.filter(v => v.lang.startsWith('it'));
    if (italianVoices.length > 0) {
      // Prefer female/male based on preference
      const preferred = italianVoices.find(v =>
        voicePref === 'female' ? /female|donna/i.test(v.name) || !(/male|uomo/i.test(v.name)) : /male|uomo/i.test(v.name)
      );
      u.voice = preferred || italianVoices[0];
    }

    u.onend = () => { if (onEnd) onEnd(); };
    u.onerror = () => { if (onEnd) onEnd(); };
    speechSynthesis.speak(u);
  }

  // Preload voices
  speechSynthesis.getVoices();
  speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();

  // ==========================================
  // Setup Screen
  // ==========================================
  function showSetup() {
    document.getElementById('setup-screen').style.display = 'flex';
    document.getElementById('app').style.display = 'none';
  }

  function showApp() {
    document.getElementById('setup-screen').style.display = 'none';
    document.getElementById('app').style.display = 'flex';
    renderCategories();
    renderFavorites();
    loadSettings();
    updateOnlineStatus();
    populateTrainingCategories();
  }

  // Gender selection
  document.getElementById('btn-male').addEventListener('click', function () {
    voicePref = 'male';
    this.classList.add('selected');
    document.getElementById('btn-female').classList.remove('selected');
    document.getElementById('download-section').style.display = 'block';
    dbPut('prefs', 'voicePref', 'male');
  });

  document.getElementById('btn-female').addEventListener('click', function () {
    voicePref = 'female';
    this.classList.add('selected');
    document.getElementById('btn-male').classList.remove('selected');
    document.getElementById('download-section').style.display = 'block';
    dbPut('prefs', 'voicePref', 'female');
  });

  // Simulated download
  document.getElementById('btn-download').addEventListener('click', function () {
    this.style.display = 'none';
    const pc = document.getElementById('progress-container');
    const pb = document.getElementById('progress-bar');
    const pt = document.getElementById('progress-text');
    pc.style.display = 'block';

    let progress = 0;
    const iv = setInterval(() => {
      progress += Math.random() * 8 + 2;
      if (progress >= 100) {
        progress = 100;
        clearInterval(iv);
        pc.style.display = 'none';
        document.getElementById('download-done').style.display = 'block';
        document.getElementById('btn-setup-complete').style.display = 'block';
        dbPut('prefs', 'downloadDone', true);
      }
      pb.style.width = progress + '%';
      pt.textContent = Math.round(progress) + '%';
    }, 200);
  });

  document.getElementById('btn-setup-complete').addEventListener('click', async function () {
    await dbPut('prefs', 'setupDone', true);
    setupDone = true;
    showApp();
  });

  // ==========================================
  // Navigation
  // ==========================================
  const navBtns = document.querySelectorAll('.nav-btn');
  const panes = document.querySelectorAll('.tab-pane');

  navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      navBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      panes.forEach(p => p.classList.remove('active'));
      document.getElementById('pane-' + tab).classList.add('active');

      if (tab === 'favorites') renderFavorites();
      if (tab === 'training') initTraining();
    });
  });

  // ==========================================
  // Online/Offline detection
  // ==========================================
  function updateOnlineStatus() {
    const isOnline = navigator.onLine;
    document.getElementById('offline-bar').style.display = isOnline ? 'none' : 'block';
    const status = document.getElementById('online-status');
    if (isOnline) {
      status.innerHTML = '<span class="status-dot online"></span><span>Online &mdash; Full Translation</span>';
    } else {
      status.innerHTML = '<span class="status-dot offline"></span><span>Offline &mdash; Limited Mode</span>';
    }
  }

  window.addEventListener('online', updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);

  // ==========================================
  // Tab 1: Phrasebook
  // ==========================================
  function renderCategories() {
    const grid = document.getElementById('category-grid');
    grid.innerHTML = '';
    CATEGORIES.forEach(cat => {
      const card = document.createElement('button');
      card.className = 'category-card' + (cat.id === 'emergency' ? ' emergency' : '');
      card.innerHTML = `
        <span class="category-emoji">${cat.emoji}</span>
        <div class="category-name">${cat.name}</div>
        <div class="category-count">${cat.count} phrases</div>
      `;
      card.addEventListener('click', () => showCategory(cat));
      grid.appendChild(card);
    });
  }

  function showCategory(cat) {
    document.getElementById('category-grid').style.display = 'none';
    document.getElementById('search-bar') && (document.querySelector('.search-bar').style.display = 'none');
    const pl = document.getElementById('phrase-list');
    pl.style.display = 'block';
    document.getElementById('category-title').textContent = cat.emoji + ' ' + cat.name;
    const phrases = PHRASES.filter(p => p.category === cat.id);
    renderPhraseCards(phrases, document.getElementById('cards-container'), cat.id === 'emergency');
  }

  document.getElementById('back-to-categories').addEventListener('click', () => {
    document.getElementById('category-grid').style.display = 'grid';
    document.querySelector('.search-bar').style.display = 'block';
    document.getElementById('phrase-list').style.display = 'none';
  });

  // Search
  document.getElementById('phrase-search').addEventListener('input', function () {
    const q = this.value.trim().toLowerCase();
    if (!q) {
      document.getElementById('category-grid').style.display = 'grid';
      document.getElementById('phrase-list').style.display = 'none';
      return;
    }
    const matches = PHRASES.filter(p => p.english.toLowerCase().includes(q));
    document.getElementById('category-grid').style.display = 'none';
    document.getElementById('phrase-list').style.display = 'block';
    document.getElementById('category-title').textContent = `Search: "${this.value}"`;
    renderPhraseCards(matches, document.getElementById('cards-container'), false);
  });

  function renderPhraseCards(phrases, container, isEmergency) {
    container.innerHTML = '';
    if (phrases.length === 0) {
      container.innerHTML = '<p style="text-align:center;color:#999;padding:24px;">No phrases found</p>';
      return;
    }
    phrases.forEach(p => {
      const card = document.createElement('div');
      card.className = 'phrase-card' + (isEmergency || p.category === 'emergency' ? ' emergency-card' : '');
      card.dataset.id = p.id;

      const isFav = favorites.has(p.id);
      card.innerHTML = `
        <div class="phrase-info">
          <div class="phrase-english">${p.english}</div>
          <div class="phrase-italian">${p.italian}</div>
          <div class="phrase-pron">(${p.pronunciation})</div>
        </div>
        <div class="phrase-actions">
          <button class="play-btn" aria-label="Play audio">&#9654;</button>
          <button class="fav-btn ${isFav ? 'active' : ''}" aria-label="Toggle favorite">${isFav ? '&#9733;' : '&#9734;'}</button>
          <button class="say-again-btn">Say Again</button>
        </div>
      `;

      // Play button
      const playBtn = card.querySelector('.play-btn');
      playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        card.classList.add('playing');
        playItalian(p.italian, () => {
          card.classList.remove('playing');
          card.querySelector('.say-again-btn').classList.add('visible');
        });
      });

      // Say Again
      card.querySelector('.say-again-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        card.classList.add('playing');
        playItalian(p.italian, () => card.classList.remove('playing'));
      });

      // Favorite
      card.querySelector('.fav-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavorite(p, card.querySelector('.fav-btn'));
      });

      // Emergency auto-play on card tap
      if (isEmergency || p.category === 'emergency') {
        card.addEventListener('click', () => {
          card.classList.add('playing');
          playItalian(p.italian, () => card.classList.remove('playing'));
        });
      }

      // Long press for fullscreen
      let longPressTimer;
      card.addEventListener('touchstart', (e) => {
        longPressTimer = setTimeout(() => showFullscreen(p), 500);
      }, { passive: true });
      card.addEventListener('touchend', () => clearTimeout(longPressTimer));
      card.addEventListener('touchmove', () => clearTimeout(longPressTimer));

      container.appendChild(card);
    });
  }

  // Fullscreen "Show to Speaker"
  function showFullscreen(phrase) {
    const overlay = document.getElementById('fullscreen-overlay');
    document.getElementById('fullscreen-italian').textContent = phrase.italian;
    document.getElementById('fullscreen-pron').textContent = '(' + phrase.pronunciation + ')';
    overlay.style.display = 'flex';

    document.getElementById('fullscreen-play').onclick = (e) => {
      e.stopPropagation();
      playItalian(phrase.italian);
    };

    overlay.onclick = () => { overlay.style.display = 'none'; };
  }

  // ==========================================
  // Favorites
  // ==========================================
  async function loadFavorites() {
    const all = await dbGetAll('favorites');
    favorites = new Set(all.map(f => f.id));
  }

  function toggleFavorite(phrase, btn) {
    if (favorites.has(phrase.id)) {
      favorites.delete(phrase.id);
      dbDelete('favorites', phrase.id);
      btn.classList.remove('active');
      btn.innerHTML = '&#9734;';
    } else {
      favorites.add(phrase.id);
      dbPut('favorites', null, { id: phrase.id });
      btn.classList.add('active');
      btn.innerHTML = '&#9733;';
    }
  }

  function renderFavorites() {
    const container = document.getElementById('favorites-container');
    const empty = document.getElementById('fav-empty');
    const favPhrases = PHRASES.filter(p => favorites.has(p.id));

    if (favPhrases.length === 0) {
      container.innerHTML = '';
      container.appendChild(empty);
      empty.style.display = 'block';
      return;
    }

    container.innerHTML = '';
    favPhrases.forEach(p => {
      const card = document.createElement('div');
      card.className = 'phrase-card' + (p.category === 'emergency' ? ' emergency-card' : '');
      card.innerHTML = `
        <div class="phrase-info">
          <div class="phrase-english">${p.english}</div>
          <div class="phrase-italian">${p.italian}</div>
          <div class="phrase-pron">(${p.pronunciation})</div>
        </div>
        <div class="phrase-actions">
          <button class="play-btn" aria-label="Play audio">&#9654;</button>
          <button class="fav-btn active" aria-label="Remove favorite">&#9733;</button>
        </div>
      `;

      card.querySelector('.play-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        card.classList.add('playing');
        playItalian(p.italian, () => card.classList.remove('playing'));
      });

      card.querySelector('.fav-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        favorites.delete(p.id);
        dbDelete('favorites', p.id);
        renderFavorites();
      });

      // Swipe to remove
      let startX = 0;
      let currentX = 0;
      card.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
      card.addEventListener('touchmove', (e) => {
        currentX = e.touches[0].clientX;
        const diff = currentX - startX;
        if (diff < -30) {
          card.style.transform = `translateX(${diff}px)`;
          card.style.opacity = Math.max(0.3, 1 + diff / 200);
        }
      }, { passive: true });
      card.addEventListener('touchend', () => {
        const diff = currentX - startX;
        if (diff < -100) {
          favorites.delete(p.id);
          dbDelete('favorites', p.id);
          card.style.transition = 'transform 0.2s, opacity 0.2s';
          card.style.transform = 'translateX(-100%)';
          card.style.opacity = '0';
          setTimeout(() => renderFavorites(), 250);
        } else {
          card.style.transform = '';
          card.style.opacity = '';
        }
        startX = 0;
        currentX = 0;
      });

      container.appendChild(card);
    });
  }

  // ==========================================
  // Tab 2: Live Translate
  // ==========================================
  const micBtn = document.getElementById('mic-btn');
  const waveform = document.getElementById('waveform');
  const micHint = document.getElementById('mic-hint');
  const translateResult = document.getElementById('translate-result');
  let recognition;
  let isListening = false;

  if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = async (e) => {
      const text = e.results[0][0].transcript;
      stopListening();
      micHint.textContent = 'Translating...';
      await translateText(text);
    };

    recognition.onerror = () => {
      stopListening();
      micHint.textContent = 'Could not hear you. Tap to try again.';
    };

    recognition.onend = () => {
      if (isListening) stopListening();
    };
  }

  micBtn.addEventListener('click', () => {
    if (!recognition) {
      micHint.textContent = 'Speech recognition not available. Use the text input below.';
      return;
    }
    if (isListening) {
      recognition.stop();
      stopListening();
    } else {
      startListening();
    }
  });

  // Text input fallback for translate
  const translateTextInput = document.getElementById('translate-text-input');
  const translateTextBtn = document.getElementById('translate-text-btn');

  translateTextBtn.addEventListener('click', async () => {
    const text = translateTextInput.value.trim();
    if (!text) return;
    micHint.textContent = 'Translating...';
    await translateText(text);
  });

  translateTextInput.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      const text = translateTextInput.value.trim();
      if (!text) return;
      micHint.textContent = 'Translating...';
      await translateText(text);
    }
  });

  function startListening() {
    isListening = true;
    micBtn.classList.add('listening');
    waveform.style.display = 'flex';
    micHint.textContent = 'Listening...';
    translateResult.style.display = 'none';
    recognition.start();
  }

  function stopListening() {
    isListening = false;
    micBtn.classList.remove('listening');
    waveform.style.display = 'none';
  }

  async function translateText(english) {
    document.getElementById('translate-english').textContent = '"' + english + '"';

    // First check phrasebook for close match
    const lowerEn = english.toLowerCase().trim();
    const match = PHRASES.find(p => p.english.toLowerCase() === lowerEn);

    if (match) {
      showTranslation(match.italian, match.pronunciation, match);
      return;
    }

    // Try fuzzy match
    const fuzzy = PHRASES.find(p => {
      const pe = p.english.toLowerCase();
      return pe.includes(lowerEn) || lowerEn.includes(pe);
    });

    if (fuzzy) {
      showTranslation(fuzzy.italian, fuzzy.pronunciation, fuzzy);
      return;
    }

    // Try LibreTranslate API
    if (navigator.onLine) {
      try {
        const res = await fetch('https://libretranslate.com/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: english, source: 'en', target: 'it', format: 'text' })
        });
        const data = await res.json();
        if (data.translatedText) {
          showTranslation(data.translatedText, '', null);
          return;
        }
      } catch (err) {
        // Fall through to offline message
      }
    }

    // Offline fallback
    micHint.textContent = 'No translation found. Try the Phrasebook for common phrases.';
    translateResult.style.display = 'none';
  }

  function showTranslation(italian, pronunciation, phraseObj) {
    document.getElementById('translate-italian').textContent = italian;
    document.getElementById('translate-pronunciation').textContent = pronunciation ? '(' + pronunciation + ')' : '';
    translateResult.style.display = 'block';
    micHint.textContent = 'Tap to speak again';

    playItalian(italian);

    document.getElementById('translate-play').onclick = () => playItalian(italian);
    document.getElementById('translate-again').onclick = () => playItalian(italian);

    document.getElementById('translate-fav').onclick = () => {
      if (phraseObj) {
        if (!favorites.has(phraseObj.id)) {
          favorites.add(phraseObj.id);
          dbPut('favorites', null, { id: phraseObj.id });
          document.getElementById('translate-fav').textContent = '★ Saved';
        }
      }
    };
  }

  // ==========================================
  // Tab 3: Training
  // ==========================================
  function populateTrainingCategories() {
    const sel = document.getElementById('training-category');
    sel.innerHTML = '<option value="all">All Categories</option>';
    CATEGORIES.forEach(cat => {
      sel.innerHTML += `<option value="${cat.id}">${cat.emoji} ${cat.name}</option>`;
    });
  }

  function initTraining() {
    const catId = document.getElementById('training-category').value;
    const shuffle = document.getElementById('training-shuffle').checked;

    trainingPhrases = catId === 'all' ? [...PHRASES] : PHRASES.filter(p => p.category === catId);
    if (shuffle) trainingPhrases.sort(() => Math.random() - 0.5);

    trainingIndex = 0;
    trainingCorrect = 0;
    trainingPartial = 0;

    document.getElementById('training-card').style.display = 'block';
    document.getElementById('training-summary').style.display = 'none';
    showTrainingPhrase();
  }

  function showTrainingPhrase() {
    if (trainingIndex >= trainingPhrases.length) {
      showTrainingSummary();
      return;
    }

    const p = trainingPhrases[trainingIndex];
    document.getElementById('training-english').textContent = p.english;
    document.getElementById('training-italian').textContent = p.italian;
    document.getElementById('training-pron').textContent = '(' + p.pronunciation + ')';
    document.getElementById('training-progress').textContent = (trainingIndex + 1) + ' of ' + trainingPhrases.length;

    // Reset state
    document.getElementById('training-reveal-area').style.display = 'none';
    document.getElementById('training-reveal').style.display = 'inline-block';
    document.getElementById('training-play').style.display = 'none';
    document.getElementById('training-practice').style.display = 'none';
    document.getElementById('training-result').style.display = 'none';

    const showPron = document.getElementById('training-show-pron').checked;
    document.getElementById('training-pron').style.display = showPron ? 'block' : 'none';
  }

  document.getElementById('training-reveal').addEventListener('click', () => {
    document.getElementById('training-reveal-area').style.display = 'block';
    document.getElementById('training-reveal').style.display = 'none';
    document.getElementById('training-play').style.display = 'inline-block';
    document.getElementById('training-practice').style.display = 'inline-block';
  });

  document.getElementById('training-play').addEventListener('click', () => {
    const p = trainingPhrases[trainingIndex];
    playItalian(p.italian);
  });

  document.getElementById('training-practice').addEventListener('click', () => {
    if (!recognition) return;

    const practiceBtn = document.getElementById('training-practice');
    practiceBtn.textContent = '🎤 Listening...';
    practiceBtn.disabled = true;

    const practiceRecognition = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
    practiceRecognition.lang = 'it-IT';
    practiceRecognition.continuous = false;
    practiceRecognition.interimResults = false;

    practiceRecognition.onresult = (e) => {
      const heard = e.results[0][0].transcript;
      showTrainingResult(heard);
      practiceBtn.textContent = '🎤 Practice';
      practiceBtn.disabled = false;
    };

    practiceRecognition.onerror = () => {
      document.getElementById('training-heard').textContent = '(Could not hear you)';
      document.getElementById('training-result').style.display = 'block';
      document.getElementById('training-score').innerHTML = '🔴';
      practiceBtn.textContent = '🎤 Practice';
      practiceBtn.disabled = false;
    };

    practiceRecognition.start();
  });

  function showTrainingResult(heard) {
    const p = trainingPhrases[trainingIndex];
    document.getElementById('training-heard').textContent = heard;
    document.getElementById('training-result').style.display = 'block';

    const similarity = compareStrings(p.italian.toLowerCase(), heard.toLowerCase());
    const scoreEl = document.getElementById('training-score');

    if (similarity > 0.7) {
      scoreEl.innerHTML = '✅ Great!';
      trainingCorrect++;
    } else if (similarity > 0.4) {
      scoreEl.innerHTML = '🟡 Close!';
      trainingPartial++;
    } else {
      scoreEl.innerHTML = '🔴 Try again';
    }
  }

  function compareStrings(a, b) {
    const wordsA = a.replace(/[?.!,]/g, '').split(/\s+/);
    const wordsB = b.replace(/[?.!,]/g, '').split(/\s+/);
    let matches = 0;
    wordsA.forEach(wa => {
      if (wordsB.some(wb => wb === wa || levenshtein(wa, wb) <= 2)) matches++;
    });
    return wordsA.length > 0 ? matches / wordsA.length : 0;
  }

  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
    return dp[m][n];
  }

  document.getElementById('training-next').addEventListener('click', () => {
    trainingIndex++;
    showTrainingPhrase();
  });

  function showTrainingSummary() {
    document.getElementById('training-card').style.display = 'none';
    document.getElementById('training-summary').style.display = 'block';
    const total = trainingPhrases.length;
    document.getElementById('training-summary-text').textContent =
      `✅ ${trainingCorrect} correct, 🟡 ${trainingPartial} partial, 🔴 ${total - trainingCorrect - trainingPartial} missed out of ${total} phrases.`;
  }

  document.getElementById('training-restart').addEventListener('click', initTraining);

  document.getElementById('training-category').addEventListener('change', initTraining);

  // ==========================================
  // Tab 5: Settings
  // ==========================================
  function loadSettings() {
    // Voice toggle
    document.querySelectorAll('.voice-opt').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.voice === voicePref);
      btn.addEventListener('click', () => {
        voicePref = btn.dataset.voice;
        document.querySelectorAll('.voice-opt').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        dbPut('prefs', 'voicePref', voicePref);
      });
    });

    // Text size
    document.querySelectorAll('.size-opt').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.size === textSize);
      btn.addEventListener('click', () => {
        textSize = btn.dataset.size;
        document.body.className = textSize === 'large' ? 'text-large' : textSize === 'xlarge' ? 'text-xlarge' : '';
        document.querySelectorAll('.size-opt').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        dbPut('prefs', 'textSize', textSize);
      });
    });

    // Volume
    const volSlider = document.getElementById('volume-slider');
    volSlider.value = audioVolume;
    volSlider.addEventListener('input', () => {
      audioVolume = parseFloat(volSlider.value);
      dbPut('prefs', 'audioVolume', audioVolume);
    });

    // Apply text size
    document.body.className = textSize === 'large' ? 'text-large' : textSize === 'xlarge' ? 'text-xlarge' : '';
  }

  document.getElementById('btn-rerun-setup').addEventListener('click', async () => {
    await dbPut('prefs', 'setupDone', false);
    location.reload();
  });

  document.getElementById('btn-redownload').addEventListener('click', () => {
    // Simulate redownload
    const btn = document.getElementById('btn-redownload');
    btn.textContent = 'Downloading...';
    btn.disabled = true;
    let p = 0;
    const iv = setInterval(() => {
      p += Math.random() * 10 + 3;
      if (p >= 100) {
        clearInterval(iv);
        btn.textContent = 'Language Pack Updated ✓';
        setTimeout(() => {
          btn.textContent = 'Download / Update Language Pack';
          btn.disabled = false;
        }, 2000);
      }
    }, 200);
  });

  document.getElementById('btn-clear-favs').addEventListener('click', async () => {
    if (confirm('Clear all favorites?')) {
      favorites.clear();
      await dbClear('favorites');
      renderFavorites();
    }
  });

  // ==========================================
  // Panic Buttons
  // ==========================================
  const panicOverlay = document.getElementById('panic-fullscreen');
  const panicText = document.getElementById('panic-fullscreen-text');
  const panicPron = document.getElementById('panic-fullscreen-pron');
  const panicPlay = document.getElementById('panic-fullscreen-play');

  document.getElementById('panic-understand').addEventListener('click', () => {
    panicText.textContent = 'Non capisco';
    panicPron.textContent = '(non kah-PEE-skoh)';
    panicOverlay.style.display = 'flex';
    playItalian('Non capisco');
    panicPlay.onclick = (e) => { e.stopPropagation(); playItalian('Non capisco'); };
  });

  document.getElementById('panic-write').addEventListener('click', () => {
    panicText.textContent = 'Può scrivere?';
    panicPron.textContent = '(PWOH SKREE-veh-reh)';
    panicOverlay.style.display = 'flex';
    playItalian('Può scrivere?');
    panicPlay.onclick = (e) => { e.stopPropagation(); playItalian('Può scrivere?'); };
  });

  panicOverlay.addEventListener('click', () => {
    panicOverlay.style.display = 'none';
  });

  // ==========================================
  // Service Worker Registration
  // ==========================================
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // ==========================================
  // Init
  // ==========================================
  async function init() {
    await openDB();
    await loadFavorites();

    // Load prefs
    const savedVoice = await dbGet('prefs', 'voicePref');
    if (savedVoice) voicePref = savedVoice;

    const savedSize = await dbGet('prefs', 'textSize');
    if (savedSize) textSize = savedSize;

    const savedVol = await dbGet('prefs', 'audioVolume');
    if (savedVol !== undefined) audioVolume = savedVol;

    const savedSetup = await dbGet('prefs', 'setupDone');
    setupDone = !!savedSetup;

    if (setupDone) {
      showApp();
    } else {
      showSetup();
    }
  }

  init();
})();
