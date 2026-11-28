/* ─────────────────────────────────────────────────────────────
   비서 통합 회의실 · SECRETARY ROOM
   순수 JS · 빌드 없음 · localStorage / Supabase / Gemini REST
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  /* ── 키 & 기본값 ─────────────────────────────────────────── */
  var LS = {
    messages: 'sr.messages.v1',
    members: 'sr.members.v1',
    settings: 'sr.settings.v1',
    ui: 'sr.ui.v1',
    pass: 'sr.pass.v1',
    remember: 'sr.remember.v1'
  };
  var SS = { session: 'sr.session.v1', auth: 'sr.auth.v1' };

  /* 기본 패스코드(해시만 보관). 설정 → 회의실 잠금에서 언제든 변경 가능. */
  var DEFAULT_LOCK = {
    salt: '602ab29d52d93f22c6c8ad8f2d7b9495',
    hash: 'bba5a178a31d079683a1a15d8bc32bad7415376ce29f48e0aa34e991620a1ed3',
    iter: 200000
  };
  var SYS_PROMPT = [
    '너는 이예나님의 전용 회의실 비서 "제미나이"다.',
    '예나님은 네이버 블로그 제휴 마케팅(여행·리빙·경제 블로그 4개)과 릴스/핫딜 콘텐츠를 직접 운영한다.',
    '한국어로 답한다. 인사말·서론 없이 바로 결론과 실행 항목부터, 짧고 실무적으로.',
    '표·목록은 3~6개 항목으로 짧게. 모르는 것은 모른다고 말하고 추측을 사실처럼 쓰지 않는다.'
  ].join(' ');

  var DEFAULT_MEMBERS = [
    { id: 'yena', name: '예나', role: '대장 · 오너', emoji: '👑', status: 'online', owner: true, fixed: true },
    { id: 'jini', name: '피클 천재', role: '메인 비서 · 블로그/릴스/조사', emoji: '🥒', status: 'online', fixed: true },
    { id: 'dandan', name: '피클 단단히', role: '보조 비서 · 데일리/카페', emoji: '🥒', status: 'wait', fixed: true },
    { id: 'gemini', name: '제미나이', role: '무료 API 자동응답', emoji: '✨', status: 'off', auto: true, fixed: true },
    { id: 'muse', name: '뮤즈', role: '콘텐츠·카피', emoji: '🎨', status: 'online', fixed: true },
    { id: 'keyring', name: '키링', role: '링크·정보 보조', emoji: '🔗', status: 'wait', fixed: true }
  ];

  /* 전역 오류 수집 — 화면이 조용히 멈추지 않도록 기록하고 한 번만 알린다. */
  var BOOT_ERRORS = [];
  window.__srErrors = BOOT_ERRORS;
  var errorToasted = false;
  window.addEventListener('error', function (ev) {
    try {
      if (ev && ev.message) {
        BOOT_ERRORS.push(String(ev.message));
        if (!errorToasted) {
          errorToasted = true;
          setTimeout(function () { toast('일부 기능을 불러오지 못했어요. 새로고침해 주세요.', 'err'); }, 300);
        }
      } else if (ev && ev.target && (ev.target.src || ev.target.href)) {
        BOOT_ERRORS.push('resource: ' + (ev.target.src || ev.target.href));
      }
    } catch (e) { /* noop */ }
  }, true);
  window.addEventListener('unhandledrejection', function (ev) {
    try {
      var r = ev && ev.reason;
      BOOT_ERRORS.push('promise: ' + ((r && r.message) || String(r)));
    } catch (e) { /* noop */ }
  });

  var VIEWS = ['room', 'studio', 'deal'];
  var FRAMES = {
    studio: 'https://hotdeal-today.github.io/reels-editor/',
    deal: 'https://hotdeal-today.github.io/hotdeal/'
  };

  /* ── 작은 도구들 ─────────────────────────────────────────── */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function uid() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function reEsc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtTime(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function dayKey(ts) { var d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function dayLabel(ts) {
    var d = new Date(ts), now = new Date();
    var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var t = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    var diff = Math.round((t0 - t) / 86400000);
    if (diff === 0) return '오늘';
    if (diff === 1) return '어제';
    var week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + week + ')';
  }
  function relTime(ts) {
    if (!ts) return '';
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 90) return '방금';
    var m = Math.round(s / 60);
    if (m < 60) return m + '분 전';
    var h = Math.round(m / 60);
    if (h < 24) return h + '시간 전';
    return Math.round(h / 24) + '일 전';
  }
  function bytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }
  function toast(text, kind) {
    var wrap = $('#toasts');
    if (!wrap) return;
    var el = document.createElement('div');
    el.className = 'toast' + (kind === 'err' ? ' err' : '');
    el.textContent = text;
    wrap.appendChild(el);
    setTimeout(function () { el.remove(); }, 2800);
  }

  /* ── 상태 ────────────────────────────────────────────────── */
  var state = {
    members: [],
    messages: [],
    settings: { supabase: null, gemini: { key: '', model: 'gemini-2.5-flash' }, lock: { mode: 'pass' } },
    ui: { view: 'room' }
  };
  var pending = null;          // {data,name,size,w,h}
  var typingEl = null;
  var hintShownAt = 0;
  var pollTimer = null;
  var ws = null, wsHb = null;
  var lockTries = { n: 0, until: 0 };
  var idleTimer = null;

  function loadState() {
    var members = readJSON(LS.members, null);
    if (!Array.isArray(members) || !members.length) {
      members = DEFAULT_MEMBERS.map(function (m) {
        var c = {};
        for (var k in m) c[k] = m[k];
        c.lastSeen = Date.now() - (m.status === 'wait' ? 3 * 60000 : 0);
        return c;
      });
    }
    state.members = members;
    ensureDefaultMembers();

    var msgs = readJSON(LS.messages, null);
    state.messages = Array.isArray(msgs) ? msgs : [];

    var st = readJSON(LS.settings, null);
    if (st && typeof st === 'object') {
      if (st.supabase && st.supabase.url) state.settings.supabase = { url: st.supabase.url, key: st.supabase.key || '' };
      if (st.gemini && typeof st.gemini === 'object') {
        state.settings.gemini.key = st.gemini.key || '';
        if (st.gemini.model) state.settings.gemini.model = st.gemini.model;
      }
      if (st.lock && st.lock.mode) state.settings.lock.mode = st.lock.mode;
    }

    var ui = readJSON(LS.ui, null);
    if (ui && VIEWS.indexOf(ui.view) >= 0) state.ui.view = ui.view;

    if (!state.messages.length) seedMessages();
  }

  /* 기본 멤버가 빠져 있으면(이전 버전 저장값) 제자리에 채워 넣는다. */
  function ensureDefaultMembers() {
    var changed = false;
    DEFAULT_MEMBERS.forEach(function (def, idx) {
      var exists = state.members.some(function (m) { return m.id === def.id; });
      if (exists) return;
      var copy = {};
      for (var k in def) copy[k] = def[k];
      copy.lastSeen = Date.now() - (def.status === 'wait' ? 3 * 60000 : 0);
      state.members.splice(Math.min(idx, state.members.length), 0, copy);
      changed = true;
    });
    if (changed) saveMembers();
  }

  function saveMessages() {
    var ok = writeJSON(LS.messages, state.messages);
    if (!ok) toast('저장 공간이 가득 찼어요. 사진을 줄이거나 백업 후 대화를 초기화해 주세요.', 'err');
    return ok;
  }
  function saveMembers() { writeJSON(LS.members, state.members); }
  function saveSettings() {
    writeJSON(LS.settings, {
      supabase: state.settings.supabase,
      gemini: state.settings.gemini,
      lock: state.settings.lock
    });
  }

  function seedMessages() {
    var now = Date.now();
    state.messages = [
      { id: uid() + 's1', kind: 'system', text: '회의실이 열렸어요 · 예나님 전용', ts: now - 6 * 60000 },
      {
        id: uid() + 's2', senderId: 'jini', senderName: '피클 천재', senderRole: '메인 비서 · 블로그/릴스/조사', emoji: '🥒',
        text: '예나님, 회의실 세팅 끝났어요. 왼쪽에서 멤버를 누르거나 @멘션으로 부르시면 돼요.\n위 탭에서 🎬 릴스 스튜디오와 🔥 핫딜도 창을 옮기지 않고 바로 열려요.',
        ts: now - 5 * 60000
      },
      {
        id: uid() + 's3', senderId: 'dandan', senderName: '피클 단단히', senderRole: '보조 비서 · 데일리/카페', emoji: '🥒',
        text: '데일리·카페 쪽은 제가 맡을게요. 오늘 올릴 글 소재 정리해서 올려 둘까요?',
        ts: now - 4 * 60000
      },
      { id: uid() + 's4', kind: 'system', text: '잠금 코드는 ⚙️ 연동 설정 → 회의실 잠금에서 바꿀 수 있어요', ts: now - 3 * 60000 }
    ];
    saveMessages();
  }

  /* ── 멤버 ────────────────────────────────────────────────── */
  function memberById(id) {
    for (var i = 0; i < state.members.length; i++) if (state.members[i].id === id) return state.members[i];
    return null;
  }
  function displayStatus(m) {
    if (m.auto) return geminiKey() ? 'online' : 'off';
    return m.status || 'off';
  }
  function statusText(m) {
    var s = displayStatus(m);
    if (m.auto && !geminiKey()) return '키 입력 시 온라인';
    return s === 'online' ? '온라인' : s === 'wait' ? '대기' : '오프라인';
  }
  function agoText(m) {
    if (m.auto && !geminiKey()) return 'Gemini 키 대기';
    if (m.status === 'off') return '최근 없음';
    return relTime(m.lastSeen || Date.now());
  }

  function renderAgents() {
    var list = $('#agentList');
    if (!list) return;
    list.innerHTML = '';
    state.members.forEach(function (m) {
      var st = displayStatus(m);
      var row = document.createElement('div');
      row.className = 'agent' + (m.owner ? ' is-owner' : '');
      row.setAttribute('role', 'button');
      row.setAttribute('tabindex', '0');
      row.setAttribute('data-id', m.id);
      row.setAttribute('data-status', st);
      row.title = m.name + ' 부르기 (@' + m.name + ')';
      row.innerHTML =
        '<span class="agent-av">' + esc(m.emoji || '🙂') + '<i class="st"></i></span>' +
        '<span class="agent-meta">' +
          '<span class="agent-name">' + esc(m.name) + '</span>' +
          '<span class="agent-role">' + esc(m.role || '') + '</span>' +
        '</span>' +
        '<span class="agent-side">' +
          '<span class="agent-stat"><span class="agent-state">' + esc(statusText(m)) + '</span>' +
          '<span class="agent-ago">' + esc(agoText(m)) + '</span></span>' +
          '<button class="agent-edit" type="button" aria-label="' + esc(m.name) + ' 정보 수정">✎</button>' +
        '</span>';
      list.appendChild(row);
    });
    var count = $('#agentCount');
    if (count) count.textContent = String(state.members.length);
  }

  function setTarget(id) {
    $$('#agentList .agent').forEach(function (el) {
      el.classList.toggle('is-target', el.getAttribute('data-id') === id);
    });
  }

  function insertMention(name) {
    var ta = $('#input');
    if (!ta) return;
    var pos = typeof ta.selectionStart === 'number' ? ta.selectionStart : ta.value.length;
    var value = ta.value;
    var before = value.slice(0, pos);
    var after = value.slice(pos);
    var sep = before && !/\s$/.test(before) ? ' ' : '';
    var ins = '@' + name + ' ';
    ta.value = before + sep + ins + after;
    var caret = (before + sep + ins).length;
    ta.focus();
    try { ta.setSelectionRange(caret, caret); } catch (e) { /* noop */ }
    autoGrow();
    syncSendState();
    var m = findMemberByName(name);
    if (m) setTarget(m.id);
  }
  function findMemberByName(name) {
    for (var i = 0; i < state.members.length; i++) if (state.members[i].name === name) return state.members[i];
    return null;
  }

  /* ── 메시지 렌더 ─────────────────────────────────────────── */
  function mentionNames() {
    var names = state.members.map(function (m) { return m.name; }).filter(Boolean);
    names.push('전체', '모두');
    names.sort(function (a, b) { return b.length - a.length; });
    return names.map(reEsc);
  }

  function renderInline(raw) {
    var names = mentionNames();
    var re = new RegExp(
      '(https?:\\/\\/[^\\s<>"\']+)|(`[^`\\n]+`)|(@(?:' + names.join('|') + ')|@[A-Za-z0-9_.]{2,})',
      'g'
    );
    var out = '', last = 0, m;
    while ((m = re.exec(raw)) !== null) {
      out += plainHtml(raw.slice(last, m.index));
      if (m[1]) {
        out += '<a href="' + esc(m[1]) + '" target="_blank" rel="noopener noreferrer">' + esc(m[1]) + '</a>';
      } else if (m[2]) {
        out += '<code class="inline">' + esc(m[2].slice(1, -1)) + '</code>';
      } else {
        out += '<span class="mention">@' + esc(m[3].slice(1)) + '</span>';
      }
      last = re.lastIndex;
      if (re.lastIndex === m.index) re.lastIndex++;
    }
    out += plainHtml(raw.slice(last));
    return out;
  }
  function plainHtml(s) { return esc(s).replace(/\n/g, '<br>'); }

  function richText(text) {
    var src = String(text == null ? '' : text);
    var parts = src.split('```');
    var out = '';
    for (var i = 0; i < parts.length; i++) {
      if (i % 2 === 1) {
        var body = parts[i].replace(/^[A-Za-z0-9+#-]*\r?\n/, '').replace(/\r?\n$/, '');
        out += '<pre class="code">' + esc(body) + '</pre>';
      } else if (parts[i]) {
        out += renderInline(parts[i]);
      }
    }
    return out;
  }

  function msgElement(msg) {
    if (msg.kind === 'system') {
      var wrap = document.createElement('div');
      wrap.className = 'msg system';
      wrap.innerHTML = '<div class="sys">' + esc(msg.text) + '</div>';
      return wrap;
    }
    var m = memberById(msg.senderId);
    var mine = msg.senderId === 'yena';
    var el = document.createElement('div');
    el.className = 'msg' + (mine ? ' me' : '');
    var emoji = msg.emoji || (m && m.emoji) || '🙂';
    var hasImg = !!(msg.image || msg.imageUrl);
    var bubble = '';
    if (hasImg) {
      bubble += '<img class="attached" alt="첨부 사진" src="' + esc(msg.image || msg.imageUrl) + '">';
    }
    if (msg.text) bubble += '<div>' + richText(msg.text) + '</div>';
    el.innerHTML =
      '<div class="msg-av">' + esc(emoji) + '</div>' +
      '<div class="msg-body">' +
        '<div class="msg-head">' +
          '<span class="msg-name">' + esc(msg.senderName || (m && m.name) || '멤버') + '</span>' +
          (msg.senderRole ? '<span class="msg-role">' + esc(msg.senderRole) + '</span>' : '') +
          '<span class="msg-time">' + esc(fmtTime(msg.ts)) + '</span>' +
        '</div>' +
        '<div class="bubble' + (hasImg && !msg.text ? ' only-img' : '') + '">' + bubble + '</div>' +
      '</div>';
    return el;
  }

  function renderMessages() {
    var box = $('#messages');
    if (!box) return;
    var nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
    box.innerHTML = '';
    var list = state.messages.slice().sort(function (a, b) { return a.ts - b.ts; });
    if (!list.length) {
      var empty = document.createElement('div');
      empty.className = 'empty-room';
      empty.innerHTML = '<b>아직 대화가 없어요</b>아래에 메시지를 남기거나 <b style="display:inline;font-size:inherit">@피클 천재</b>를 불러 보세요.';
      box.appendChild(empty);
      return;
    }
    var lastDay = null;
    list.forEach(function (msg) {
      var dk = dayKey(msg.ts);
      if (dk !== lastDay) {
        lastDay = dk;
        var div = document.createElement('div');
        div.className = 'day-divider';
        div.innerHTML = '<span>' + esc(dayLabel(msg.ts)) + '</span>';
        box.appendChild(div);
      }
      box.appendChild(msgElement(msg));
    });
    if (typingEl) box.appendChild(typingEl);
    if (nearBottom) box.scrollTop = box.scrollHeight;
  }

  function addMessage(msg, opts) {
    state.messages.push(msg);
    saveMessages();
    renderMessages();
    if (!(opts && opts.silent)) {
      var box = $('#messages');
      if (box) box.scrollTop = box.scrollHeight;
    }
    if (!(opts && opts.noRemote)) pushRemote(msg);
    return msg;
  }

  /* ── 입력·전송 ───────────────────────────────────────────── */
  function autoGrow() {
    var ta = $('#input');
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(150, Math.max(42, ta.scrollHeight)) + 'px';
  }
  function syncSendState() {
    var ta = $('#input'), btn = $('#btnSend');
    if (!ta || !btn) return;
    btn.disabled = !ta.value.trim() && !pending;
  }

  function clearAttach() {
    pending = null;
    var box = $('#attachPreview');
    if (box) box.hidden = true;
    var img = $('#attachImg');
    if (img) img.removeAttribute('src');
    syncSendState();
  }

  function setAttach(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast('사진 파일만 첨부할 수 있어요.', 'err'); return; }
    if (file.size > 15 * 1024 * 1024) { toast('15MB 이하 사진만 첨부할 수 있어요.', 'err'); return; }
    compressImage(file).then(function (out) {
      if (!out) { toast('사진을 읽지 못했어요.', 'err'); return; }
      pending = out;
      var img = $('#attachImg');
      if (img) img.src = out.data;
      var nameEl = $('#attachName');
      if (nameEl) nameEl.textContent = file.name || 'photo.jpg';
      var sizeEl = $('#attachSize');
      if (sizeEl) sizeEl.textContent = out.w + '×' + out.h + ' · ' + bytes(file.size);
      var box = $('#attachPreview');
      if (box) box.hidden = false;
      syncSendState();
    });
  }

  function compressImage(file) {
    return new Promise(function (resolve) {
      try {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          try {
            var max = 1000;
            var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            var scale = Math.min(1, max / Math.max(w, h));
            var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
            var cv = document.createElement('canvas');
            cv.width = cw; cv.height = ch;
            var ctx = cv.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, cw, ch);
            ctx.drawImage(img, 0, 0, cw, ch);
            var data = cv.toDataURL('image/jpeg', 0.72);
            URL.revokeObjectURL(url);
            resolve({ data: data, w: cw, h: ch, size: data.length });
          } catch (e) { URL.revokeObjectURL(url); resolve(null); }
        };
        img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
      } catch (e) { resolve(null); }
    });
  }

  function mentionTarget(text) {
    if (!text) return null;
    var t = text.toLowerCase();
    if (/@\s?제미나이/.test(text) || /@\s?gemini/.test(t) || /^\s*제미나이\s*[야,，]/.test(text)) return 'gemini';
    return null;
  }

  function send() {
    var ta = $('#input');
    if (!ta) return;
    var text = ta.value.trim();
    if (!text && !pending) return;
    var msg = {
      id: uid(),
      senderId: 'yena',
      senderName: '예나',
      senderRole: '대장 · 오너',
      emoji: '👑',
      text: text,
      ts: Date.now()
    };
    if (pending) msg.image = pending.data;
    ta.value = '';
    autoGrow();
    clearAttach();
    addMessage(msg);
    if (mentionTarget(text) === 'gemini') askGemini(text);
  }

  function showTyping() {
    removeTyping();
    var wrap = document.createElement('div');
    wrap.className = 'msg';
    var m = memberById('gemini');
    wrap.innerHTML =
      '<div class="msg-av">' + esc((m && m.emoji) || '✨') + '</div>' +
      '<div class="msg-body"><div class="msg-head"><span class="msg-name">' + esc((m && m.name) || '제미나이') + '</span>' +
      '<span class="msg-role">무료 API 자동응답</span></div>' +
      '<div class="bubble"><div class="typing"><i></i><i></i><i></i></div></div></div>';
    typingEl = wrap;
    var box = $('#messages');
    if (box) { box.appendChild(wrap); box.scrollTop = box.scrollHeight; }
  }
  function removeTyping() {
    if (typingEl && typingEl.parentNode) typingEl.parentNode.removeChild(typingEl);
    typingEl = null;
  }

  function geminiKey() { return (state.settings.gemini && state.settings.gemini.key || '').trim(); }

  function askGemini(userText) {
    var key = geminiKey();
    if (!key) {
      if (Date.now() - hintShownAt > 20000) {
        hintShownAt = Date.now();
        addMessage({
          id: uid(), kind: 'system',
          text: '제미나이를 쓰려면 ⚙️ 연동 설정에서 무료 Gemini API 키를 넣어 주세요',
          ts: Date.now()
        }, { noRemote: true });
      }
      return;
    }
    showTyping();
    var model = (state.settings.gemini && state.settings.gemini.model) || 'gemini-2.5-flash';
    callGemini(model, key, userText).catch(function (err) {
      if (err && err.fallback && model !== 'gemini-2.0-flash') {
        return callGemini('gemini-2.0-flash', key, userText);
      }
      throw err;
    }).then(function (answer) {
      removeTyping();
      setGeminiOnline();
      addMessage({
        id: uid(), senderId: 'gemini', senderName: '제미나이', senderRole: '무료 API 자동응답', emoji: '✨',
        text: answer, ts: Date.now()
      });
    }).catch(function (err) {
      removeTyping();
      var reason = (err && err.message) || '응답을 받지 못했어요.';
      addMessage({
        id: uid(), kind: 'system', text: '제미나이 응답 실패 · ' + reason, ts: Date.now()
      }, { noRemote: true });
    });
  }

  function setGeminiOnline() {
    var m = memberById('gemini');
    if (!m) return;
    m.status = 'online';
    m.lastSeen = Date.now();
    saveMembers();
    renderAgents();
  }

  function geminiHistory() {
    var list = state.messages.filter(function (m) {
      return !m.kind && (m.senderId === 'yena' || m.senderId === 'gemini') && m.text;
    }).slice(-10);
    var contents = list.map(function (m) {
      return { role: m.senderId === 'gemini' ? 'model' : 'user', parts: [{ text: String(m.text).slice(0, 4000) }] };
    });
    if (!contents.length || contents[contents.length - 1].role !== 'user') {
      contents.push({ role: 'user', parts: [{ text: '(회의실 근황을 한 줄로 알려줘)' }] });
    }
    return contents;
  }

  function callGemini(model, key, userText) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 45000) : null;
    var body = {
      system_instruction: { parts: [{ text: SYS_PROMPT }] },
      contents: geminiHistory(),
      generationConfig: { temperature: 0.7, maxOutputTokens: 1400 }
    };
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) +
      ':generateContent?key=' + encodeURIComponent(key);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.json().catch(function () { return null; }).then(function (data) {
        if (res.ok) {
          var cand = data && data.candidates && data.candidates[0];
          var parts = cand && cand.content && cand.content.parts || [];
          var text = parts.map(function (p) { return p.text || ''; }).join('').trim();
          if (text) return text;
          if (cand && cand.finishReason === 'SAFETY') throw new Error('안전 필터에 걸렸어요. 표현을 바꿔 다시 물어봐 주세요.');
          throw new Error('빈 응답이 왔어요. 다시 시도해 주세요.');
        }
        var e = new Error(geminiError(res.status, data));
        var detail = data && data.error && data.error.message || '';
        var modelIssue = res.status === 404 || (res.status === 400 && /model/i.test(String(detail)));
        if (modelIssue && model !== 'gemini-2.0-flash') e.fallback = true;
        e.status = res.status;
        throw e;
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === 'AbortError') throw new Error('시간이 너무 오래 걸려 중단했어요.');
      if (err && err.status) throw err;
      if (err && /Failed to fetch|NetworkError|Load failed/i.test(err.message || '')) {
        throw new Error('네트워크 연결을 확인해 주세요.');
      }
      throw err;
    });
  }

  function geminiError(status, data) {
    var detail = data && data.error && data.error.message ? String(data.error.message).slice(0, 120) : '';
    if (status === 400 && /API key not valid/i.test(detail)) return 'API 키가 올바르지 않아요. 설정에서 다시 확인해 주세요.';
    if (status === 403) return '이 키로는 호출 권한이 없어요. Google AI Studio에서 키를 확인해 주세요.';
    if (status === 429) return '무료 호출 한도를 넘었어요. 잠시 뒤 다시 불러 주세요.';
    if (status === 404) return '모델을 찾지 못했어요. 설정에서 gemini-2.0-flash로 바꿔 보세요.';
    if (status >= 500) return 'Gemini 서버가 잠시 불안정해요. 조금 뒤 다시 시도해 주세요.';
    return '오류 ' + status + (detail ? ' · ' + detail : '');
  }

  /* ── Supabase ────────────────────────────────────────────── */
  function sbConf() {
    var s = state.settings.supabase;
    if (!s || !s.url || !s.key) return null;
    return { url: s.url.replace(/\/+$/, ''), key: s.key };
  }
  function authToken() { try { return sessionStorage.getItem(SS.auth) || ''; } catch (e) { return ''; } }

  function sbHeaders(extra) {
    var c = sbConf();
    var h = {
      apikey: c ? c.key : '',
      Authorization: 'Bearer ' + (authToken() || (c ? c.key : '')),
      'Content-Type': 'application/json'
    };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }

  function sbRequest(path, opts) {
    var c = sbConf();
    if (!c) return Promise.reject(new Error('Supabase가 설정되지 않았어요.'));
    opts = opts || {};
    return fetch(c.url + path, {
      method: opts.method || 'GET',
      headers: sbHeaders(opts.headers),
      body: opts.body
    }).then(function (res) {
      if (!res.ok) {
        return res.text().catch(function () { return ''; }).then(function (t) {
          var msg = 'HTTP ' + res.status;
          try { var j = JSON.parse(t); if (j && (j.message || j.hint)) msg += ' · ' + (j.message || j.hint); } catch (e) { /* noop */ }
          throw new Error(msg);
        });
      }
      if (res.status === 204) return null;
      return res.json().catch(function () { return null; });
    });
  }

  function rowToMessage(r) {
    return {
      id: r.id,
      senderId: r.sender_id || 'yena',
      senderName: r.sender_name || '멤버',
      senderRole: r.sender_role || '',
      emoji: r.emoji || '',
      text: r.text || '',
      image: r.image || '',
      ts: r.created_at ? new Date(r.created_at).getTime() : Date.now()
    };
  }
  function messageToRow(m) {
    return {
      id: m.id,
      sender_id: maskSender(m.senderId),
      sender_name: m.senderName || '',
      sender_role: m.senderRole || '',
      emoji: m.emoji || '',
      text: m.text || '',
      image: m.image || null,
      created_at: new Date(m.ts).toISOString()
    };
  }
  function maskSender(id) { return id; }

  function mergeRemote(rows) {
    if (!rows || !rows.length) return;
    var known = {};
    state.messages.forEach(function (m) { known[m.id] = true; });
    var added = 0;
    rows.forEach(function (r) {
      if (!r || !r.id || known[r.id]) return;
      state.messages.push(rowToMessage(r));
      known[r.id] = true;
      added++;
    });
    if (added) {
      saveMessages();
      renderMessages();
      var box = $('#messages');
      if (box) box.scrollTop = box.scrollHeight;
    }
  }

  function pullRemote() {
    if (!sbConf()) return Promise.resolve();
    return sbRequest('/rest/v1/messages?select=*&order=created_at.asc&limit=500')
      .then(function (rows) { if (Array.isArray(rows)) mergeRemote(rows); })
      .catch(function () { /* 로컬 모드 유지 */ });
  }

  function pushRemote(msg) {
    if (!sbConf()) return;
    sbRequest('/rest/v1/messages', {
      method: 'POST',
      headers: { Prefer: 'return=minimal,resolution=ignore-duplicates' },
      body: JSON.stringify([messageToRow(msg)])
    }).catch(function () { /* 오프라인이면 로컬만 */ });
  }

  function startSync() {
    stopSync();
    if (!sbConf()) return;
    pullRemote();
    pollTimer = setInterval(function () {
      if (document.visibilityState === 'visible') pullRemote();
    }, 7000);
    startRealtime();
  }
  function stopSync() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (wsHb) { clearInterval(wsHb); wsHb = null; }
    if (ws) { try { ws.close(); } catch (e) { /* noop */ } ws = null; }
  }

  function startRealtime() {
    var c = sbConf();
    if (!c || typeof WebSocket === 'undefined') return;
    try {
      var base = c.url.replace(/^http/i, 'ws');
      ws = new WebSocket(base + '/realtime/v1/websocket?apikey=' + encodeURIComponent(c.key) + '&vsn=1.0.0');
      ws.onopen = function () {
        try {
          ws.send(JSON.stringify({
            topic: 'realtime:secretary-room',
            event: 'phx_join',
            payload: {
              config: {
                broadcast: { ack: false, self: false },
                presence: { key: '' },
                postgres_changes: [{ event: 'INSERT', schema: 'public', table: 'messages' }]
              }
            },
            ref: '1'
          }));
        } catch (e) { /* noop */ }
        wsHb = setInterval(function () {
          if (ws && ws.readyState === 1) {
            try { ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(Date.now()) })); } catch (e) { /* noop */ }
          }
        }, 25000);
      };
      ws.onmessage = function (ev) {
        try {
          var data = JSON.parse(ev.data);
          var p = data && data.payload;
          var rec = p && (p.record || (p.data && p.data.record));
          if (rec && rec.id) mergeRemote([rec]);
        } catch (e) { /* noop */ }
      };
      ws.onerror = function () { /* 폴링이 대신 처리 */ };
      ws.onclose = function () { ws = null; };
    } catch (e) { /* noop */ }
  }

  function sbTest(url, key) {
    if (!url || !key) return Promise.reject(new Error('URL과 Anon Key를 넣어 주세요.'));
    var base = url.replace(/\/+$/, '');
    return fetch(base + '/rest/v1/messages?select=id&limit=1', {
      headers: { apikey: key, Authorization: 'Bearer ' + key }
    }).then(function (res) {
      if (res.status === 200) return { ok: true, note: 'messages 테이블 확인됨' };
      if (res.status === 404) {
        return res.text().then(function () {
          return { ok: false, note: 'URL은 응답했지만 messages 테이블이 없어요. 아래 SQL을 실행해 주세요.' };
        });
      }
      if (res.status === 401 || res.status === 403) return { ok: false, note: 'Anon Key가 올바르지 않아요 (HTTP ' + res.status + ').' };
      return { ok: false, note: '연결 실패 (HTTP ' + res.status + ')' };
    }).catch(function () {
      return { ok: false, note: 'URL에 연결하지 못했어요. 주소를 확인해 주세요.' };
    });
  }

  function sbSignIn(email, pass) {
    var c = sbConf();
    if (!c) return Promise.reject(new Error('Supabase URL·Anon Key를 먼저 설정해 주세요.'));
    return fetch(c.url + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: c.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, password: pass })
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          var msg = (data && (data.error_description || data.msg || data.error)) || ('HTTP ' + res.status);
          throw new Error(/invalid/i.test(String(msg)) ? '이메일 또는 비밀번호가 맞지 않아요.' : String(msg));
        }
        if (!data || !data.access_token) throw new Error('로그인 응답이 비어 있어요.');
        try { sessionStorage.setItem(SS.auth, data.access_token); } catch (e) { /* noop */ }
        return data;
      });
    });
  }

  /* ── SQL 안내문 ──────────────────────────────────────────── */
  var SQL_TEXT = [
    '-- 비서 통합 회의실 · 초기 테이블 (Supabase SQL Editor에 붙여넣고 Run)',
    'create table if not exists public.messages (',
    '  id text primary key,',
    '  sender_id text,',
    '  sender_name text,',
    '  sender_role text,',
    '  emoji text,',
    '  text text,',
    '  image text,',
    '  meta jsonb default \'{}\'::jsonb,',
    '  created_at timestamptz default now()',
    ');',
    '',
    'create index if not exists messages_created_at_idx on public.messages (created_at);',
    '',
    'alter table public.messages enable row level security;',
    '',
    '-- 예나님 회의실: 익명(anon) 읽기·쓰기 허용 (URL·키를 아는 사람만)',
    'drop policy if exists "room read"  on public.messages;',
    'drop policy if exists "room write" on public.messages;',
    'create policy "room read"  on public.messages for select using (true);',
    'create policy "room write" on public.messages for insert with check (true);',
    '',
    '-- Realtime(새 메시지 즉시 반영) 활성화',
    'do $$ begin',
    '  alter publication supabase_realtime add table public.messages;',
    'exception when duplicate_object then null;',
    'end $$;',
    '',
    '-- (선택) 회의실 잠금을 Supabase Auth로 쓸 때:',
    '-- 위 두 정책을 지우고 아래처럼 로그인 사용자만 허용',
    '-- drop policy "room read" on public.messages;',
    '-- drop policy "room write" on public.messages;',
    '-- create policy "auth read"  on public.messages for select to authenticated using (true);',
    '-- create policy "auth write" on public.messages for insert to authenticated with check (true);'
  ].join('\n');

  /* ── 잠금 ────────────────────────────────────────────────── */
  function hexToBytes(hex) {
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }
  function bytesToHex(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
    return s;
  }
  function pbkdf2(pass, saltHex, iter) {
    if (!(window.crypto && window.crypto.subtle)) return Promise.reject(new Error('이 브라우저에서는 잠금 확인을 지원하지 않아요. https 주소로 열어 주세요.'));
    var enc = new TextEncoder();
    return window.crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return window.crypto.subtle.deriveBits(
          { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: iter || 200000, hash: 'SHA-256' },
          key, 256
        );
      })
      .then(function (bits) { return bytesToHex(bits); });
  }

  function lockRecord() {
    var rec = readJSON(LS.pass, null);
    if (rec && rec.hash && rec.salt) return rec;
    return DEFAULT_LOCK;
  }
  function lockMode() { return (state.settings.lock && state.settings.lock.mode) || 'pass'; }

  function rememberRecord() {
    var r = readJSON(LS.remember, null);
    if (r && r.until && r.until > Date.now()) return r;
    return null;
  }
  function grantSession(remember) {
    try { sessionStorage.setItem(SS.session, '1'); } catch (e) { /* noop */ }
    if (remember) {
      writeJSON(LS.remember, { token: uid(), until: Date.now() + 30 * 86400000 });
    }
  }
  function lockNow(silent) {
    try { sessionStorage.removeItem(SS.session); sessionStorage.removeItem(SS.auth); } catch (e) { /* noop */ }
    try { localStorage.removeItem(LS.remember); } catch (e) { /* noop */ }
    document.body.classList.add('is-locked');
    showLock(lockMode());
    if (!silent) toast('회의실을 잠갔어요.');
  }

  function showLock(mode) {
    var card = $('#lockCard');
    if (card) card.classList.remove('shake');
    var isAuth = mode === 'auth' && !!sbConf();
    var passWrap = $('#lockPassWrap');
    var authFields = $('#lockAuthFields');
    if (passWrap) passWrap.hidden = isAuth;
    if (authFields) authFields.hidden = !isAuth;
    var err = $('#lockError');
    if (err) err.textContent = '';
    var focus = isAuth ? $('#lockEmail') : $('#lockPass');
    if (focus) setTimeout(function () { try { focus.focus(); } catch (e) { /* noop */ } }, 120);
  }

  function unlockUI() {
    document.body.classList.remove('is-locked');
    closeDrawer();
    var ta = $('#input');
    if (ta && state.ui.view === 'room') { try { ta.focus(); } catch (e) { /* noop */ } }
    startSync();
    armIdle();
  }

  function lockFail(msg) {
    var card = $('#lockCard');
    var err = $('#lockError');
    if (err) err.textContent = msg;
    if (card) {
      card.classList.remove('shake');
      void card.offsetWidth;
      card.classList.add('shake');
    }
    var pass = $('#lockPass');
    if (pass) { pass.value = ''; try { pass.focus(); } catch (e) { /* noop */ } }
  }

  function handleUnlock(ev) {
    if (ev) ev.preventDefault();
    var remaining = lockTries.until - Date.now();
    if (remaining > 0) {
      lockFail('잠시 후 다시 시도해 주세요 (' + Math.ceil(remaining / 1000) + '초)');
      return;
    }
    var remember = $('#lockRemember') && $('#lockRemember').checked;
    if (lockMode() === 'auth' && sbConf()) {
      var email = ($('#lockEmail') && $('#lockEmail').value || '').trim();
      var pw = ($('#lockAuthPass') && $('#lockAuthPass').value) || '';
      if (!email || !pw) { lockFail('이메일과 비밀번호를 넣어 주세요.'); return; }
      setLockBusy(true);
      sbSignIn(email, pw).then(function () {
        setLockBusy(false);
        grantSession(false);
        unlockUI();
        toast('로그인했어요.');
      }).catch(function (e) {
        setLockBusy(false);
        bumpTries();
        lockFail((e && e.message) || '로그인하지 못했어요.');
      });
      return;
    }
    var pass = ($('#lockPass') && $('#lockPass').value || '').trim();
    if (!pass) { lockFail('패스코드를 입력해 주세요.'); return; }
    var rec = lockRecord();
    setLockBusy(true);
    pbkdf2(pass, rec.salt, rec.iter || 200000).then(function (hash) {
      setLockBusy(false);
      if (hash === rec.hash) {
        grantSession(remember);
        unlockUI();
        lockTries = { n: 0, until: 0 };
      } else {
        bumpTries();
        lockFail('패스코드가 맞지 않아요.');
      }
    }).catch(function (e) {
      setLockBusy(false);
      lockFail((e && e.message) || '잠금을 확인하지 못했어요.');
    });
  }
  function setLockBusy(busy) {
    var btn = $('#lockSubmit');
    if (btn) { btn.disabled = !!busy; btn.textContent = busy ? '확인 중…' : '회의실 들어가기'; }
  }
  function bumpTries() {
    lockTries.n++;
    if (lockTries.n >= 5) {
      lockTries.n = 0;
      lockTries.until = Date.now() + 30000;
      lockFail('5번 틀렸어요. 30초 뒤에 다시 시도해 주세요.');
    }
  }

  function armIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (!document.body.classList.contains('is-locked') && lockMode() === 'pass') {
        try { sessionStorage.removeItem(SS.session); } catch (e) { /* noop */ }
        if (!rememberRecord()) lockNow(true);
      }
    }, 60 * 60 * 1000);
  }

  /* ── 설정 UI ─────────────────────────────────────────────── */
  function syncModeUI() {
    var cloud = !!sbConf();
    var pill = $('#modePill');
    if (pill) {
      pill.classList.toggle('is-cloud', cloud);
      pill.innerHTML = cloud
        ? 'Supabase 연결됨 <span class="mode-long">· PC·폰 실시간 동기화</span>'
        : '로컬 모드 <span class="mode-long">(PC·폰 동기화는 설정에서 Supabase 연결)</span>';
      pill.title = cloud ? 'Supabase와 실시간으로 동기화 중이에요' : '이 브라우저에만 저장하고 있어요. 설정 → 실시간 DB에서 Supabase를 연결하면 폰과 PC가 같이 보여요.';
    }
    var conn = $('#connInfo');
    if (conn) conn.classList.toggle('is-cloud', cloud);
    var ct = $('#connText');
    if (ct) ct.textContent = cloud ? '자동 연결 · Supabase 동기화' : '자동 연결 · 로컬 저장';
    var sbState = $('#sbState');
    if (sbState) {
      sbState.textContent = cloud ? '연결됨' : '미연결 · 로컬 모드';
      sbState.className = 'state-badge' + (cloud ? ' ok' : '');
    }
    var gmState = $('#gmState');
    if (gmState) {
      gmState.textContent = geminiKey() ? '키 등록됨' : '키 없음';
      gmState.className = 'state-badge' + (geminiKey() ? ' ok' : '');
    }
    var badge = $('#msgCountBadge');
    if (badge) badge.textContent = state.messages.length + '개';
    updateLockSettingsUI();
  }

  function updateLockSettingsUI() {
    var mode = lockMode();
    $$('#lockModeSeg .seg-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-lockmode') === mode);
    });
    var passFields = $('#passFields');
    if (passFields) passFields.hidden = mode === 'auth';
    var hint = $('#authLockHint');
    if (hint) hint.hidden = mode !== 'auth';
    var st = $('#lockState');
    if (st) st.textContent = mode === 'auth' ? (sbConf() ? 'Supabase Auth 사용 중' : 'Auth · Supabase 먼저 연결') : '패스코드 사용 중';
  }

  function fillSettingsForm() {
    var s = state.settings;
    if ($('#sbUrl')) $('#sbUrl').value = (s.supabase && s.supabase.url) || '';
    if ($('#sbKey')) $('#sbKey').value = (s.supabase && s.supabase.key) || '';
    if ($('#gmKey')) $('#gmKey').value = (s.gemini && s.gemini.key) || '';
    if ($('#gmModel')) $('#gmModel').value = (s.gemini && s.gemini.model) || 'gemini-2.5-flash';
    if ($('#sqlText')) $('#sqlText').textContent = SQL_TEXT;
  }

  function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.hidden = false;
    el.classList.add('is-open');
    if (id === 'settingsModal') { fillSettingsForm(); syncModeUI(); }
    if (id === 'memberModal') {
      var nameInput = $('#mName');
      if (nameInput) setTimeout(function () { try { nameInput.focus(); } catch (e) { /* noop */ } }, 60);
    }
  }
  function closeModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('is-open');
    el.hidden = true;
  }
  function anyModalOpen() {
    return $$('.modal.is-open').length > 0;
  }

  /* ── 뷰 전환 ─────────────────────────────────────────────── */
  function setView(name) {
    if (VIEWS.indexOf(name) < 0) name = 'room';
    state.ui.view = name;
    writeJSON(LS.ui, state.ui);
    $$('#tabs .tab').forEach(function (t) {
      var on = t.getAttribute('data-view') === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    VIEWS.forEach(function (v) {
      var el = document.getElementById('view-' + v);
      if (el) el.classList.toggle('is-active', v === name);
    });
    if (name !== 'room') ensureFrame(name);
    closeDrawer();
    if (name === 'room') {
      var box = $('#messages');
      if (box) box.scrollTop = box.scrollHeight;
      var ta = $('#input');
      if (ta && !document.body.classList.contains('is-locked')) { try { ta.focus(); } catch (e) { /* noop */ } }
    }
  }

  function ensureFrame(name) {
    var ifr = document.getElementById('iframe-' + name);
    if (!ifr) return;
    if (!ifr.getAttribute('src')) {
      ifr.setAttribute('src', ifr.getAttribute('data-src') || FRAMES[name]);
      armFrameFallback(name);
    }
  }
  function armFrameFallback(name) {
    var ifr = document.getElementById('iframe-' + name);
    var fb = document.getElementById('fallback-' + name);
    if (!ifr || !fb) return;
    ifr.addEventListener('load', function () {
      ifr.setAttribute('data-loaded', '1');
      fb.hidden = true;
    }, { once: true });
    setTimeout(function () {
      if (ifr.getAttribute('data-loaded') !== '1' && fb) fb.hidden = false;
    }, 9000);
  }

  /* ── 모바일 드로어 ───────────────────────────────────────── */
  function openDrawer() {
    document.body.classList.add('drawer-open');
    var scrim = $('#scrim');
    if (scrim) scrim.hidden = false;
    var btn = $('#btnDrawer');
    if (btn) btn.setAttribute('aria-expanded', 'true');
  }
  function closeDrawer() {
    document.body.classList.remove('drawer-open');
    var scrim = $('#scrim');
    if (scrim) scrim.hidden = true;
    var btn = $('#btnDrawer');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  /* ── 백업 ────────────────────────────────────────────────── */
  function exportJSON() {
    var data = {
      app: 'secretary-room',
      version: 1,
      exportedAt: new Date().toISOString(),
      members: state.members,
      messages: state.messages
    };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var d = new Date();
    var a = document.createElement('a');
    a.href = url;
    a.download = 'secretary-room-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast('JSON으로 내보냈어요.');
  }

  function importJSON(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        var msgs = Array.isArray(data.messages) ? data.messages : [];
        var members = Array.isArray(data.members) ? data.members : [];
        var known = {};
        state.messages.forEach(function (m) { known[m.id] = true; });
        var added = 0;
        msgs.forEach(function (m) {
          if (m && m.id && !known[m.id] && m.ts) { state.messages.push(m); known[m.id] = true; added++; }
        });
        if (members.length) {
          var ids = {};
          state.members.forEach(function (m) { ids[m.id] = true; });
          members.forEach(function (m) { if (m && m.id && !ids[m.id]) state.members.push(m); });
          saveMembers();
        }
        saveMessages();
        renderAgents();
        renderMessages();
        syncModeUI();
        toast(added + '개 메시지를 가져왔어요.');
      } catch (e) {
        toast('JSON 파일을 읽지 못했어요.', 'err');
      }
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요.', 'err'); };
    reader.readAsText(file);
  }

  /* ── 이벤트 연결 ─────────────────────────────────────────── */
  function wire() {
    // 탭
    $$('#tabs .tab').forEach(function (t) {
      t.addEventListener('click', function () { setView(t.getAttribute('data-view')); });
    });
    var brand = $('#brandHome');
    if (brand) brand.addEventListener('click', function (e) { e.preventDefault(); setView('room'); });

    // 드로어
    var db = $('#btnDrawer');
    if (db) db.addEventListener('click', function () {
      if (document.body.classList.contains('drawer-open')) closeDrawer(); else openDrawer();
    });
    var scrim = $('#scrim');
    if (scrim) scrim.addEventListener('click', closeDrawer);

    // 멤버 클릭 / 편집
    var list = $('#agentList');
    if (list) {
      list.addEventListener('click', function (e) {
        var editBtn = e.target.closest('.agent-edit');
        var row = e.target.closest('.agent');
        if (!row) return;
        var id = row.getAttribute('data-id');
        if (editBtn) { openMemberEditor(id); return; }
        var m = memberById(id);
        if (m) { insertMention(m.name); setTarget(id); closeDrawer(); }
      });
      list.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var row = e.target.closest('.agent');
        if (!row || e.target.closest('.agent-edit')) return;
        e.preventDefault();
        var m = memberById(row.getAttribute('data-id'));
        if (m) { insertMention(m.name); setTarget(row.getAttribute('data-id')); }
      });
    }

    // 빠른 멘션 칩
    var chips = $('#chips');
    if (chips) chips.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (!chip) return;
      insertMention(chip.getAttribute('data-mention'));
    });

    // 입력
    var ta = $('#input');
    if (ta) {
      ta.addEventListener('input', function () { autoGrow(); syncSendState(); });
      ta.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          send();
        }
      });
      ta.addEventListener('keyup', function () { armIdle(); });
    }
    var sendBtn = $('#btnSend');
    if (sendBtn) sendBtn.addEventListener('click', send);

    // 첨부
    var fileInput = $('#fileInput');
    var attachBtn = $('#btnAttach');
    if (attachBtn && fileInput) attachBtn.addEventListener('click', function () { fileInput.click(); });
    if (fileInput) fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (f) setAttach(f);
      fileInput.value = '';
    });
    var removeBtn = $('#attachRemove');
    if (removeBtn) removeBtn.addEventListener('click', clearAttach);

    // 붙여넣기로 사진 첨부
    if (ta) ta.addEventListener('paste', function (e) {
      var items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && /^image\//.test(items[i].type)) {
          var f = items[i].getAsFile();
          if (f) { e.preventDefault(); setAttach(f); break; }
        }
      }
    });

    // 최근으로
    var jump = $('#btnJumpToday');
    if (jump) jump.addEventListener('click', function () {
      var box = $('#messages');
      if (box) box.scrollTop = box.scrollHeight;
    });

    // 설정 열기
    ['#btnSettings', '#btnSettings2'].forEach(function (sel) {
      var b = $(sel);
      if (b) b.addEventListener('click', function () { openModal('settingsModal'); });
    });
    $$('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { closeModal(b.getAttribute('data-close')); });
    });
    $$('.modal').forEach(function (m) {
      m.addEventListener('mousedown', function (e) { if (e.target === m) closeModal(m.id); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && anyModalOpen()) {
        $$('.modal.is-open').forEach(function (m) { closeModal(m.id); });
      }
    });

    // 잠금 버튼
    var lockBtn = $('#btnLock');
    if (lockBtn) lockBtn.addEventListener('click', function () { lockNow(); });
    var lockForm = $('#lockForm');
    if (lockForm) lockForm.addEventListener('submit', handleUnlock);
    var lockReset = $('#lockReset');
    if (lockReset) lockReset.addEventListener('click', function () {
      try { localStorage.removeItem(LS.pass); } catch (e) { /* noop */ }
      lockFail('잠금을 기본 상태로 되돌렸어요. 설정에서 새 코드로 바꿔 주세요.');
    });

    // 설정 저장들
    var sbSave = $('#btnSbSave');
    if (sbSave) sbSave.addEventListener('click', function () {
      var url = ($('#sbUrl') && $('#sbUrl').value || '').trim();
      var key = ($('#sbKey') && $('#sbKey').value || '').trim();
      if (!url || !key) { toast('URL과 Anon Key를 모두 넣어 주세요.', 'err'); return; }
      if (!/^https?:\/\//i.test(url)) { toast('URL은 https://로 시작해야 해요.', 'err'); return; }
      state.settings.supabase = { url: url.replace(/\/+$/, ''), key: key };
      saveSettings();
      syncModeUI();
      startSync();
      toast('Supabase에 연결했어요. 폰과 PC가 같이 보여요.');
    });
    var sbClear = $('#btnSbClear');
    if (sbClear) sbClear.addEventListener('click', function () {
      state.settings.supabase = null;
      saveSettings();
      stopSync();
      syncModeUI();
      toast('연결을 해제하고 로컬 모드로 돌아왔어요.');
    });
    var sbTestBtn = $('#btnSbTest');
    if (sbTestBtn) sbTestBtn.addEventListener('click', function () {
      var url = ($('#sbUrl') && $('#sbUrl').value || '').trim();
      var key = ($('#sbKey') && $('#sbKey').value || '').trim();
      sbTestBtn.disabled = true;
      sbTest(url, key).then(function (r) {
        sbTestBtn.disabled = false;
        toast(r.note, r.ok ? '' : 'err');
        var st = $('#sbState');
        if (st && r.ok) { st.textContent = '연결 확인됨'; st.className = 'state-badge ok'; }
      });
    });

    var gmKey = $('#gmKey');
    if (gmKey) gmKey.addEventListener('change', function () {
      state.settings.gemini.key = gmKey.value.trim();
      saveSettings();
      syncModeUI();
      renderAgents();
    });
    var gmModel = $('#gmModel');
    if (gmModel) gmModel.addEventListener('change', function () {
      state.settings.gemini.model = gmModel.value;
      saveSettings();
    });

    var copySql = $('#btnCopySql');
    if (copySql) copySql.addEventListener('click', function () {
      var text = SQL_TEXT;
      var done = function () { toast('SQL을 복사했어요. Supabase SQL Editor에 붙여넣으세요.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { legacyCopy(text, done); });
      } else legacyCopy(text, done);
    });

    // 잠금 설정
    $$('#lockModeSeg .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var mode = b.getAttribute('data-lockmode');
        if (mode === 'auth' && !sbConf()) {
          toast('Supabase URL·Anon Key를 먼저 저장해 주세요.', 'err');
          return;
        }
        state.settings.lock.mode = mode;
        saveSettings();
        updateLockSettingsUI();
        toast(mode === 'auth' ? '잠금 방식을 Supabase Auth로 바꿨어요.' : '잠금 방식을 패스코드로 바꿨어요.');
      });
    });
    var savePassBtn = $('#btnSavePass');
    if (savePassBtn) savePassBtn.addEventListener('click', function () {
      var p1 = ($('#newPass') && $('#newPass').value) || '';
      var p2 = ($('#newPass2') && $('#newPass2').value) || '';
      if (p1.length < 4) { toast('패스코드는 4자 이상으로 정해 주세요.', 'err'); return; }
      if (p1 !== p2) { toast('두 코드가 서로 달라요.', 'err'); return; }
      var salt = bytesToHex(window.crypto.getRandomValues(new Uint8Array(16)));
      pbkdf2(p1, salt, 200000).then(function (hash) {
        writeJSON(LS.pass, { salt: salt, hash: hash, iter: 200000 });
        if ($('#newPass')) $('#newPass').value = '';
        if ($('#newPass2')) $('#newPass2').value = '';
        toast('패스코드를 바꿨어요. 다음 잠금부터 새 코드로 열려요.');
      }).catch(function () { toast('패스코드를 저장하지 못했어요.', 'err'); });
    });
    var lockNowBtn = $('#btnLockNow');
    if (lockNowBtn) lockNowBtn.addEventListener('click', function () { closeModal('settingsModal'); lockNow(); });

    // 백업
    var ex = $('#btnExport');
    if (ex) ex.addEventListener('click', exportJSON);
    var im = $('#btnImport');
    var imInput = $('#importInput');
    if (im && imInput) im.addEventListener('click', function () { imInput.click(); });
    if (imInput) imInput.addEventListener('change', function () {
      var f = imInput.files && imInput.files[0];
      if (f) importJSON(f);
      imInput.value = '';
    });
    var resetBtn = $('#btnReset');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      if (!window.confirm('이 기기의 대화를 모두 지울까요? 되돌릴 수 없어요.')) return;
      state.messages = [];
      saveMessages();
      renderMessages();
      syncModeUI();
      toast('대화를 비웠어요.');
    });

    // 멤버 추가/편집
    var addBtn = $('#btnAddAgent');
    if (addBtn) addBtn.addEventListener('click', function () { openMemberEditor(null); });
    var saveMemberBtn = $('#btnSaveMember');
    if (saveMemberBtn) saveMemberBtn.addEventListener('click', saveMember);
    var delMemberBtn = $('#btnDeleteMember');
    if (delMemberBtn) delMemberBtn.addEventListener('click', deleteMember);

    // 프레임 새로고침
    $$('[data-reload]').forEach(function (b) {
      b.addEventListener('click', function () {
        var name = b.getAttribute('data-reload');
        var ifr = document.getElementById('iframe-' + name);
        if (ifr) {
          ifr.removeAttribute('data-loaded');
          ifr.setAttribute('src', FRAMES[name]);
          armFrameFallback(name);
          toast('새로고침했어요.');
        }
      });
    });

    // 활동 → 유휴 타이머 리셋
    ['click', 'keydown', 'touchstart'].forEach(function (ev) {
      document.addEventListener(ev, function () {
        if (!document.body.classList.contains('is-locked')) armIdle();
      }, { passive: true });
    });

    // 잠금 화면 기억 체크 기본값
    var rem = $('#lockRemember');
    if (rem) rem.checked = false;
  }

  function legacyCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('복사하지 못했어요. SQL 칸을 직접 선택해 주세요.', 'err'); }
    ta.remove();
  }

  /* ── 멤버 편집 ───────────────────────────────────────────── */
  var editingId = null;

  function openMemberEditor(id) {
    editingId = id;
    var m = id ? memberById(id) : null;
    var title = $('#memberTitle');
    if (title) title.textContent = m ? '멤버 정보 수정' : '멤버 추가';
    if ($('#mEmoji')) $('#mEmoji').value = m ? (m.emoji || '') : '🥒';
    if ($('#mName')) $('#mName').value = m ? m.name : '';
    if ($('#mRole')) $('#mRole').value = m ? (m.role || '') : '';
    if ($('#mStatus')) $('#mStatus').value = m ? (m.status === 'online' || m.status === 'wait' ? m.status : 'wait') : 'wait';
    var del = $('#btnDeleteMember');
    if (del) del.hidden = !m || m.fixed;
    openModal('memberModal');
  }

  function saveMember() {
    var name = ($('#mName') && $('#mName').value || '').trim().replace(/^@/, '');
    if (!name) { toast('이름을 넣어 주세요.', 'err'); return; }
    var dup = state.members.some(function (x) { return x.name === name && x.id !== editingId; });
    if (dup) { toast('같은 이름의 멤버가 이미 있어요.', 'err'); return; }
    var data = {
      emoji: ($('#mEmoji') && $('#mEmoji').value || '🙂').trim(),
      name: name,
      role: ($('#mRole') && $('#mRole').value || '').trim(),
      status: ($('#mStatus') && $('#mStatus').value) || 'wait'
    };
    if (editingId) {
      var m = memberById(editingId);
      if (m) {
        var oldName = m.name;
        m.emoji = data.emoji; m.name = data.name; m.role = data.role;
        if (!m.auto) m.status = data.status;
        m.lastSeen = Date.now();
        state.messages.forEach(function (msg) {
          if (msg.senderId === m.id) { msg.senderName = m.name; msg.senderRole = m.role; msg.emoji = m.emoji; }
          if (msg.text) msg.text = String(msg.text).split('@' + oldName).join('@' + m.name);
        });
        saveMessages();
      }
    } else {
      state.members.push({
        id: 'c' + Date.now().toString(36),
        name: data.name, role: data.role || '참여자', emoji: data.emoji,
        status: data.status, lastSeen: Date.now()
      });
    }
    saveMembers();
    renderAgents();
    renderMessages();
    syncModeUI();
    closeModal('memberModal');
    toast('멤버 정보를 저장했어요.');
  }

  function deleteMember() {
    if (!editingId) return;
    var m = memberById(editingId);
    if (!m || m.fixed) return;
    if (!window.confirm(m.name + ' 멤버를 목록에서 뺄까요? 지난 대화는 그대로 남아요.')) return;
    state.members = state.members.filter(function (x) { return x.id !== editingId; });
    saveMembers();
    renderAgents();
    syncModeUI();
    closeModal('memberModal');
    toast('멤버를 뺐어요.');
  }

  /* ── 서비스 워커 ─────────────────────────────────────────── */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(location.protocol)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* 설치형은 manifest만으로도 동작 */ });
    });
  }

  /* ── 부팅 ────────────────────────────────────────────────── */
  function init() {
    loadState();
    renderAgents();
    renderMessages();
    fillSettingsForm();
    syncModeUI();
    wire();
    if ($('#roomSub')) {
      var names = state.members.filter(function (m) { return !m.owner; }).map(function (m) { return m.name; });
      $('#roomSub').textContent = '예나 · ' + names.join(' · ') + '가 한 화면에서';
    }
    setView(state.ui.view || 'room');
    autoGrow();
    syncSendState();
    registerSW();
    bootLock();
  }

  function bootLock() {
    var session = false;
    try { session = sessionStorage.getItem(SS.session) === '1'; } catch (e) { /* noop */ }
    if (session) { unlockUI(); return; }
    var mode = lockMode();
    if (mode === 'pass' && rememberRecord()) {
      try { sessionStorage.setItem(SS.session, '1'); } catch (e) { /* noop */ }
      unlockUI();
      return;
    }
    if (mode === 'auth' && authToken()) { unlockUI(); return; }
    showLock(mode);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
