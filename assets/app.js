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
    remember: 'sr.remember.v1',
    cats: 'sr.cats.v1',
    tasks: 'sr.tasks.v1',
    routines: 'sr.routines.v1',
    guides: 'sr.guides.v1'
  };
  var SS = { session: 'sr.session.v1', auth: 'sr.auth.v1' };

  /* 기본 패스코드(해시만 보관). 설정 → 회의실 잠금에서 언제든 변경 가능. */
  var DEFAULT_LOCK = {
    salt: '602ab29d52d93f22c6c8ad8f2d7b9495',
    hash: '859182f1c10867211495ab7052a6f3965fd06c098512fee1714e2650228084aa',
    iter: 200000
  };
  var SYS_PROMPT = [
    '너는 이예나님의 전용 회의실 비서 "제미나이"다.',
    '예나님은 네이버 블로그 제휴 마케팅(여행·리빙·경제 블로그 4개)과 릴스/핫딜 콘텐츠를 직접 운영한다.',
    '한국어로 답한다. 인사말·서론 없이 바로 결론과 실행 항목부터, 짧고 실무적으로.',
    '표·목록은 3~6개 항목으로 짧게. 모르는 것은 모른다고 말하고 추측을 사실처럼 쓰지 않는다.'
  ].join(' ');

  /* 역할별 페르소나 — 모두 같은 Gemini API 키로 답하는 '역할 연기'이며 실제 외부 서비스가 아니다. */
  var PERSONA = {
    jini: '블로그·릴스·조사 메인 비서. 네이버 블로그 원고·키워드·임시저장·릴스 소재·카페 유입을 맡는다.',
    dandan: '데일리·카페 보조 비서. 데일리 4종(모니모·카카오·토스·운세)·카페 유입글·댓글 소통을 맡는다.',
    gemini: '회의실 진행·정리 담당. 지시를 한 줄로 정리하고 바로 실행할 다음 한 수를 짚는다.',
    muse: '콘텐츠·카피 담당. 제목·후킹 문구·릴스 자막·SNS 캡션·썸네일 문구를 맡는다.',
    keyring: '링크·정보 보조. 링크·가격·재고·환율·출처 확인을 맡고 확인된 값만 말한다.'
  };
  var PERSONA_COMMON = [
    '한국어로 답한다.',
    '인사·서론 없이 핵심 1~2줄, 200자 이내로 짧게 답한다.',
    '네 담당 밖의 일은 "그건 OO 담당"이라고 한 줄로 넘긴다.',
    '할 일이 있으면 "할 일: 내용" 한 줄, 보고할 내용이 있으면 "보고: 내용" 한 줄로 따로 적는다.',
    '모르는 값·실시간 정보는 모른다고 말하고, 추측을 사실처럼 쓰지 않는다.',
    '가격·환율·재고처럼 확인이 필요한 숫자는 지어내지 않는다.'
  ].join(' ');

  var DEFAULT_MEMBERS = [
    { id: 'yena', name: '예나', role: '대장 · 오너', part: '총괄', emoji: '👑', status: 'online', progress: 0, owner: true, fixed: true, duty: '', reports: [] },
    { id: 'jini', name: '피클 천재', role: '메인 비서 · 블로그/릴스/조사', part: '블로그·릴스·조사', emoji: '🥒', status: 'online', progress: 0, fixed: true, duty: '', reports: [] },
    { id: 'dandan', name: '피클 단단히', role: '보조 비서 · 데일리/카페', part: '데일리·카페', emoji: '🥒', status: 'wait', progress: 0, fixed: true, duty: '', reports: [] },
    { id: 'gemini', name: '제미나이', role: '무료 API 자동응답', part: '자동응답', emoji: '✨', status: 'off', progress: 0, auto: true, fixed: true, duty: '', reports: [] },
    { id: 'muse', name: '뮤즈', role: '콘텐츠·카피', part: '콘텐츠·카피', emoji: '🎨', status: 'online', progress: 0, fixed: true, duty: '', reports: [] },
    { id: 'keyring', name: '키링', role: '링크·정보 보조', part: '링크·정보', emoji: '🔗', status: 'wait', progress: 0, fixed: true, duty: '', reports: [] }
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

  var VIEWS = ['room', 'office', 'schedule', 'guide', 'studio', 'deal'];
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
    cats: [],
    tasks: [],
    routines: [],
    guides: [],
    settings: { supabase: null, gemini: { key: '', model: 'gemini-2.5-flash', defaultResponder: '' }, lock: { mode: 'pass' } },
    ui: { view: 'room', catId: '', selDate: '', calMonth: '', schedMode: 'time', guideCat: '전체' }
  };
  var pending = null;          // {data,name,size,w,h}
  var typingEl = null;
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
        if (st.gemini.defaultResponder) state.settings.gemini.defaultResponder = st.gemini.defaultResponder;
      }
      if (st.lock && st.lock.mode) state.settings.lock.mode = st.lock.mode;
    }

    var ui = readJSON(LS.ui, null);
    if (ui) {
      if (VIEWS.indexOf(ui.view) >= 0) state.ui.view = ui.view;
      if (ui.catId) state.ui.catId = ui.catId;
      if (ui.selDate) state.ui.selDate = ui.selDate;
      if (ui.calMonth) state.ui.calMonth = ui.calMonth;
      if (ui.schedMode) state.ui.schedMode = ui.schedMode;
      if (ui.guideCat) state.ui.guideCat = ui.guideCat;
    }
    loadWorkspace();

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
        text: '예나님, 회의실 세팅 끝났어요. 왼쪽에서 멤버를 누르거나 이름만 불러 주셔도 돼요("뮤즈야", "전체").\n위 탭에서 🎬 릴스 스튜디오와 🔥 핫딜도 창을 옮기지 않고 바로 열려요.',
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
      var action = '';
      if (msg.action === 'settings') {
        action = '<button class="sys-act" type="button" data-msg-act="settings">설정 열기</button>';
      }
      wrap.innerHTML = '<div class="sys">' + esc(msg.text) + action + '</div>';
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
    if (msg.notes && msg.notes.length) {
      bubble += '<div class="msg-notes">' + msg.notes.map(function (n, i) {
        var kind = n.kind === '보고' ? 'report' : 'task';
        var label = n.kind === '보고' ? '＋ 보고 등록' : '＋ 할 일 등록';
        return '<button class="note-add" type="button" data-msg-act="' + kind + '" data-msg-id="' + esc(msg.id) + '" data-note-idx="' + i + '">' + label + '</button>';
      }).join('') + '</div>';
    }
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

  /* ── 멘션 해석 (@전체·개별 AI · @ 없이 이름만 불러도) ─────── */
  var ALL_CALL_WORDS = ['전체', '모두', '전원', '다들', '비서들'];
  var ALL_CALL_TAIL = '야|아|님|들|한테서|한테|에게|께서|가|이|은|는|도|만|랑|에서|부터|서|요';
  var NAME_TAIL = '야|아|님|씨|한테서|한테|에게|께서|께|가|이|은|는|도|만|랑|와|과|에서|부터|서|요';
  var BARE_ALIAS = { jini: ['천재'], dandan: ['단단히'] };

  function mentionRe(name) {
    var parts = String(name || '').trim().split(/\s+/).map(reEsc);
    return new RegExp('@\\s*' + parts.join('\\s*'), 'i');
  }

  /* @ 없이 부른 이름 — 앞은 한글·영문·숫자에 붙지 않고, 뒤는 호칭·조사/공백·문장부호/끝일 때만 소환 */
  function bareRe(name, tail) {
    var parts = String(name || '').trim().split(/\s+/).map(reEsc);
    return new RegExp(
      '(^|[^가-힣A-Za-z0-9])(' + parts.join('\\s*') + ')(?=$|[\\s,.!?~…·\\/"\'()\\[\\]{}<>:;]|(?:(?:' + tail + ')+)(?![가-힣]))',
      'g'
    );
  }
  function bareIndex(name, tail, raw) {
    if (!name) return -1;
    var re = bareRe(name, tail);
    var m = re.exec(raw);
    return m ? m.index + (m[1] ? m[1].length : 0) : -1;
  }
  function answerableIds() {
    return state.members.filter(function (m) { return m && !m.owner; }).map(function (m) { return m.id; });
  }
  function defaultResponder() {
    var v = (state.settings.gemini && state.settings.gemini.defaultResponder) || '';
    if (v === 'all') return 'all';
    var m = memberById(v);
    return m && !m.owner ? v : '';
  }
  function mentionTarget(text) {
    var raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!raw) return null;

    // 1) @ 형식 (기존 그대로)
    if (/@\s*(전체|모두|전원|다들|비서들)/.test(raw) || /@\s*(all|everyone)\b/i.test(raw)) {
      return { kind: 'all', ids: answerableIds() };
    }
    var ids = [];
    state.members.forEach(function (m) {
      if (!m || m.owner) return;
      if (mentionRe(m.name).test(raw)) { ids.push(m.id); return; }
      if (m.id === 'gemini' && /@\s*gemini\b/i.test(raw)) ids.push(m.id);
      if (m.id === 'muse' && /@\s*muse\b/i.test(raw)) ids.push(m.id);
      if (m.id === 'keyring' && /@\s*keyring\b/i.test(raw)) ids.push(m.id);
    });
    if (ids.length) return { kind: 'member', ids: ids };

    // 2) @ 없이 이름만 부른 경우 — 설정 안내("제미나이 키")는 소환에서 뺀다
    var bareRaw = raw.replace(/제미나이\s*(?:API\s*)?키/g, function (s) {
      return new Array(s.length + 1).join('·');
    });
    var allAt = -1;
    ALL_CALL_WORDS.forEach(function (w) {
      var i = bareIndex(w, ALL_CALL_TAIL, bareRaw);
      if (i >= 0 && (allAt < 0 || i < allAt)) allAt = i;
    });
    if (allAt >= 0) return { kind: 'all', ids: answerableIds() };

    var hits = [];
    state.members.forEach(function (m) {
      if (!m || m.owner || !m.name) return;
      var best = -1;
      [m.name].concat(BARE_ALIAS[m.id] || []).forEach(function (alias) {
        var i = bareIndex(alias, NAME_TAIL, bareRaw);
        if (i >= 0 && (best < 0 || i < best)) best = i;
      });
      if (best >= 0) hits.push({ id: m.id, at: best });
    });
    if (hits.length) {
      hits.sort(function (a, b) { return a.at - b.at; });
      return { kind: 'member', ids: hits.map(function (h) { return h.id; }) };
    }

    // 3) 아무도 부르지 않았으면 설정의 기본 응답자
    var def = defaultResponder();
    if (def) return { kind: def === 'all' ? 'all' : 'member', ids: def === 'all' ? answerableIds() : [def] };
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
    respondTo(text);
  }

  function showTyping(m) {
    removeTyping();
    var wrap = document.createElement('div');
    wrap.className = 'msg';
    m = m || memberById('gemini') || { name: '제미나이', emoji: '✨', role: '무료 API 자동응답' };
    wrap.innerHTML =
      '<div class="msg-av">' + esc(m.emoji || '✨') + '</div>' +
      '<div class="msg-body"><div class="msg-head"><span class="msg-name">' + esc(m.name) + '</span>' +
      '<span class="msg-role">Gemini 페르소나 · 답 준비 중</span></div>' +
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

  var aiQueue = [], aiBusy = false;

  function respondTo(userText) {
    var target = mentionTarget(userText);
    if (!target || !target.ids.length) return;
    if (!geminiKey()) { showKeyGuide(target); return; }
    target.ids.forEach(function (id) {
      aiQueue.push({ id: id, text: userText, group: target.kind === 'all' });
    });
    pumpAi();
  }

  function showKeyGuide(target) {
    var names = target.ids.map(function (id) { return memberById(id); }).filter(Boolean)
      .map(function (m) { return m.name; }).join('·');
    var who = target.kind === 'all' ? '부른 AI들' : (names || '부른 AI');
    var text = who + '에게 답할 Gemini API 키가 아직 없어요 · 설정 → Gemini 무료 API 키를 넣으면 바로 응답합니다';
    addMessage({ id: uid(), kind: 'system', action: 'settings', text: text, ts: Date.now() }, { noRemote: true });
  }

  function pumpAi() {
    if (aiBusy || !aiQueue.length) return;
    aiBusy = true;
    var job = aiQueue.shift();
    var m = memberById(job.id) || { id: job.id, name: job.id, emoji: '🤖', part: '', role: '' };
    showTyping(m);
    callPersona(m, job).then(function (answer) {
      removeTyping();
      setMemberOnline(m);
      addAiReply(m, job, answer);
    }).catch(function (err) {
      removeTyping();
      if (err && err.status === 429) aiQueue = [];
      addMessage({
        id: uid(), kind: 'system',
        text: m.name + ' 응답 실패 · ' + ((err && err.message) || '응답을 받지 못했어요.'),
        ts: Date.now()
      }, { noRemote: true });
    }).then(function () {
      aiBusy = false;
      if (aiQueue.length) setTimeout(pumpAi, 180);
    });
  }

  function personaPrompt(m, group) {
    var base = PERSONA[m.id] || ((m.role || '회의실 비서') + ' 역할.');
    return [
      '너는 이예나님의 비서 회의실에서 "' + m.name + '" 역할을 연기하는 Gemini 페르소나다.',
      '"' + m.name + '"은(는) ' + base,
      '예나님은 네이버 블로그 제휴 마케팅(여행 블로그 2개·리빙/건강·경제)과 릴스·핫딜 콘텐츠를 직접 운영한다.',
      group ? '지금은 @전체 소환에 여러 역할이 차례로 답하는 중이다. 네 담당 한 가지만 짧게 답한다.' : '',
      PERSONA_COMMON,
      '너는 실제 피클·뮤즈 서비스 본체가 아니고, 예나님이 설정한 Gemini API 키로 이 역할을 흉내 내는 응답이다. 필요하면 한 줄로 밝힌다.'
    ].filter(Boolean).join(' ');
  }

  /* 여러 역할이 같은 대화를 보되, model/user가 번갈아야 하는 제약을 피해 한 턴으로 묶는다. */
  function personaContents(id) {
    var list = state.messages.filter(function (mm) {
      return !mm.kind && mm.text && (mm.senderId === 'yena' || mm.senderId === id);
    }).slice(-8);
    if (!list.length) return [{ role: 'user', parts: [{ text: '(지금 지시에 답해줘)' }] }];
    var lines = list.map(function (mm) {
      return (mm.senderId === 'yena' ? '예나: ' : '나: ') + String(mm.text).slice(0, 1500);
    });
    return [{ role: 'user', parts: [{ text: '[최근 대화]\n' + lines.join('\n') + '\n\n위 대화의 마지막 예나 지시에 네 역할로 답해줘.' }] }];
  }

  function callPersona(m, job) {
    var key = geminiKey();
    var model = (state.settings.gemini && state.settings.gemini.model) || 'gemini-2.5-flash';
    var sys = personaPrompt(m, job.group);
    var contents = personaContents(m.id);
    return callGemini(model, key, null, sys, contents).catch(function (err) {
      if (err && err.fallback && model !== 'gemini-2.0-flash') {
        return callGemini('gemini-2.0-flash', key, null, sys, contents);
      }
      throw err;
    });
  }

  function extractNotes(text) {
    var notes = [];
    String(text || '').split(/\n+/).forEach(function (line) {
      var mm = line.match(/^\s*(?:[-•*]\s*)?(할\s*일|보고)\s*[:：]\s*(.+)$/);
      if (mm) notes.push({ kind: mm[1].replace(/\s+/g, ''), text: mm[2].trim().slice(0, 140) });
    });
    return notes;
  }

  function addAiReply(m, job, answer) {
    addMessage({
      id: uid(),
      senderId: m.id, senderName: m.name,
      senderRole: 'Gemini 페르소나 · ' + (m.part || m.role || ''),
      emoji: m.emoji || '🤖',
      text: answer, ai: true, group: !!job.group,
      notes: extractNotes(answer),
      ts: Date.now()
    });
  }

  function setMemberOnline(m) {
    var live = memberById(m && m.id);
    if (!live) return;
    live.status = 'online';
    live.lastSeen = Date.now();
    saveMembers();
    renderAgents();
  }


  function callGemini(model, key, userText, sysPrompt, contents) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 45000) : null;
    var body = {
      system_instruction: { parts: [{ text: sysPrompt || SYS_PROMPT }] },
      contents: contents || [{ role: 'user', parts: [{ text: String(userText || '(지금 지시에 답해줘)').slice(0, 4000) }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 600 }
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
    var defSel = $('#gmDefaultResponder');
    if (defSel) {
      var cur = (s.gemini && s.gemini.defaultResponder) || '';
      defSel.innerHTML = '<option value="">답하지 않음 (부른 AI만)</option>' +
        state.members.filter(function (m) { return m && !m.owner; }).map(function (m) {
          return '<option value="' + esc(m.id) + '">' + esc(m.name + ' 단독') + '</option>';
        }).join('') +
        '<option value="all">전체처럼 모든 AI</option>';
      defSel.value = cur;
      if (defSel.value !== cur) defSel.value = '';
    }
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
    if (name === 'office') renderOffice();
    if (name === 'schedule') renderSchedule();
    if (name === 'guide') renderGuides();
    if (name === 'studio' || name === 'deal') ensureFrame(name);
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
      messages: state.messages,
      cats: state.cats,
      tasks: state.tasks,
      routines: state.routines,
      guides: state.guides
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
        if (Array.isArray(data.cats) && data.cats.length) {
          var have = {};
          state.cats.forEach(function (c) { have[c.id] = true; });
          data.cats.forEach(function (c) { if (c && c.id && !have[c.id]) state.cats.push(c); });
          saveCats();
        }
        if (Array.isArray(data.tasks) && data.tasks.length) {
          var haveT = {};
          state.tasks.forEach(function (t) { haveT[t.id] = true; });
          data.tasks.forEach(function (t) { if (t && t.id && !haveT[t.id]) state.tasks.push(t); });
          saveTasks();
        }
        if (Array.isArray(data.routines) && data.routines.length) {
          var haveR = {};
          state.routines.forEach(function (r) { haveR[r.id] = true; });
          data.routines.forEach(function (r) { if (r && r.id && !haveR[r.id]) state.routines.push(r); });
          saveRoutines();
        }
        if (Array.isArray(data.guides) && data.guides.length) {
          var haveG = {};
          state.guides.forEach(function (g) { haveG[g.id] = true; });
          data.guides.forEach(function (g) { if (g && g.id && !haveG[g.id]) state.guides.push(g); });
          saveGuides();
        }
        if (members.length) {
          var ids = {};
          state.members.forEach(function (m) { ids[m.id] = true; });
          members.forEach(function (m) { if (m && m.id && !ids[m.id]) state.members.push(m); });
          saveMembers();
        }
        saveMessages();
        renderAgents();
        renderMessages();
        renderOffice();
        renderSchedule();
        renderGuides();
        syncModeUI();
        toast(added + '개 메시지를 가져왔어요.');
      } catch (e) {
        toast('JSON 파일을 읽지 못했어요.', 'err');
      }
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요.', 'err'); };
    reader.readAsText(file);
  }

  /* ── 음성 입력 (마이크) ─────────────────────────────────── */
  var VOICE_LS = 'sr.voice.v1';
  var voice = { auto: true, rec: null, listening: false, base: '', finalText: '', interim: '', spoke: false };

  function voiceSR() { return window.SpeechRecognition || window.webkitSpeechRecognition || null; }
  function loadVoicePrefs() {
    var v = readJSON(VOICE_LS, null);
    if (v && typeof v.autoSend === 'boolean') voice.auto = v.autoSend;
    var cb = $('#voiceAutoSend');
    if (cb) cb.checked = voice.auto;
  }
  function saveVoicePrefs() { writeJSON(VOICE_LS, { autoSend: voice.auto }); }
  function setVoiceState(text, live) {
    var el = $('#voiceState');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('is-live', !!live);
  }
  function setMicListening(on) {
    voice.listening = !!on;
    var btn = $('#btnMic');
    if (!btn) return;
    btn.classList.toggle('is-listening', !!on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? '듣는 중 · 누르면 멈춤' : '음성으로 말하기';
    btn.setAttribute('aria-label', on ? '음성 입력 멈추기' : '음성으로 말하기');
  }
  function voiceErrorText(code) {
    if (code === 'not-allowed' || code === 'service-not-allowed') return '마이크 권한이 꺼져 있어요. 주소창 자물쇠 → 마이크 허용으로 바꿔 주세요.';
    if (code === 'no-speech') return '아무 말도 들리지 않았어요. 다시 눌러 말해 주세요.';
    if (code === 'audio-capture') return '마이크를 찾지 못했어요. 기기 마이크를 확인해 주세요.';
    if (code === 'network') return '음성 인식 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    return '';
  }
  function stopVoice() { if (voice.rec) { try { voice.rec.stop(); } catch (e) { /* noop */ } } }

  function startVoice() {
    if (voice.listening) { stopVoice(); return; }
    var SR = voiceSR();
    if (!SR) {
      toast('이 브라우저는 음성 입력을 지원하지 않아요. 안드로이드 크롬이나 PC 크롬에서 열어 주세요.', 'err');
      setVoiceState('음성 입력 미지원 · 안드로이드·PC 크롬에서 열어 주세요', false);
      return;
    }
    var ta = $('#input');
    if (!ta) return;
    if (voice.rec) { try { voice.rec.abort(); } catch (e) { /* noop */ } voice.rec = null; }
    var rec;
    try { rec = new SR(); } catch (e) { toast('음성 입력을 시작하지 못했어요.', 'err'); return; }
    rec.lang = 'ko-KR';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    voice.rec = rec;
    voice.base = ta.value.replace(/\s*$/, '');
    voice.finalText = ''; voice.interim = ''; voice.spoke = false;
    rec.onstart = function () {
      setMicListening(true);
      setVoiceState('🔴 듣는 중… 말이 끝나면 ' + (voice.auto ? '바로 전송' : '입력창에 넣어 둠'), true);
    };
    rec.onresult = function (ev) {
      var fin = '', inter = '';
      for (var i = (ev && ev.resultIndex) || 0; i < ev.results.length; i++) {
        var r = ev.results[i];
        var t = (r[0] && r[0].transcript) || '';
        if (r.isFinal) fin += t; else inter += t;
      }
      if (fin) voice.finalText += fin;
      voice.interim = inter;
      var said = (voice.finalText + ' ' + inter).trim();
      if (said) { voice.spoke = true; ta.value = (voice.base ? voice.base + ' ' : '') + said; }
      autoGrow(); syncSendState();
      setVoiceState(inter ? '🔴 듣는 중… ' + inter : '🔴 듣는 중…', true);
    };
    rec.onerror = function (ev) {
      var code = (ev && ev.error) || '';
      voice.spoke = false;
      var msg = voiceErrorText(code);
      if (msg) toast(msg, 'err');
      setVoiceState(code === 'aborted' ? '음성 입력을 멈췄어요' : (msg || '음성 입력을 마치지 못했어요 (' + code + ')'), false);
    };
    rec.onend = function () { finishVoice(); };
    try { rec.start(); setMicListening(true); }
    catch (e) { voice.rec = null; setMicListening(false); toast('음성 입력을 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 'err'); }
  }

  function finishVoice() {
    var ta = $('#input');
    voice.rec = null;
    setMicListening(false);
    var spoke = voice.spoke && ta && ta.value.trim();
    voice.spoke = false;
    if (!spoke) { setVoiceState('🎙️ 마이크를 누르고 말해 보세요', false); return; }
    if (voice.auto) {
      setVoiceState('🎙️ 말한 내용을 보냈어요', false);
      syncSendState();
      send();
    } else {
      setVoiceState('🎙️ 입력창에 넣었어요 · 확인하고 보내기', false);
      try { ta.focus(); } catch (e) { /* noop */ }
    }
  }

  function initVoiceUI() {
    loadVoicePrefs();
    var btn = $('#btnMic');
    if (btn) btn.addEventListener('click', startVoice);
    var cb = $('#voiceAutoSend');
    if (cb) cb.addEventListener('change', function () {
      voice.auto = !!cb.checked;
      saveVoicePrefs();
      toast(voice.auto ? '말 끝나면 바로 전송해요.' : '말 끝나면 입력창에 넣어 둬요.');
    });
    if (!voiceSR()) {
      if (btn) btn.classList.add('is-unsupported');
      setVoiceState('이 브라우저는 음성 입력 미지원 · 안드로이드·PC 크롬에서 열어 주세요', false);
    }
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

    // 메시지 안의 버튼 (설정 열기 · 할 일/보고 등록)
    var msgBox = $('#messages');
    if (msgBox) msgBox.addEventListener('click', function (e) {
      var b = e.target.closest('[data-msg-act]');
      if (!b) return;
      var act = b.getAttribute('data-msg-act');
      if (act === 'settings') { openModal('settingsModal'); return; }
      if (act === 'task' || act === 'report') {
        registerNote(b.getAttribute('data-msg-id'), Number(b.getAttribute('data-note-idx')), act);
      }
    });

    initVoiceUI();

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
    var gmDef = $('#gmDefaultResponder');
    if (gmDef) gmDef.addEventListener('change', function () {
      state.settings.gemini.defaultResponder = gmDef.value;
      saveSettings();
      toast(gmDef.value ? '이름 없이 보낸 지시에도 답하게 설정했어요.' : '부른 AI만 답해요.');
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

    wireWorkspace();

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
    if ($('#mPart')) $('#mPart').value = m ? (m.part || '') : '';
    if ($('#mDuty')) $('#mDuty').value = m ? (m.duty || '') : '';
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
      part: ($('#mPart') && $('#mPart').value || '').trim(),
      duty: ($('#mDuty') && $('#mDuty').value || '').trim(),
      status: ($('#mStatus') && $('#mStatus').value) || 'wait'
    };
    if (editingId) {
      var m = memberById(editingId);
      if (m) {
        var oldName = m.name;
        m.emoji = data.emoji; m.name = data.name; m.role = data.role;
        m.part = data.part || m.part; m.duty = data.duty || m.duty;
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
        name: data.name, role: data.role || '참여자', part: data.part || '새 파트',
        duty: data.duty || '대기 중', emoji: data.emoji, progress: 0, reports: [],
        status: data.status, lastSeen: Date.now()
      });
    }
    saveMembers();
    renderAgents();
    renderMessages();
    renderOffice();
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

  /* ═════════════════════════════════════════════════════════
     파트(카테고리) 보드 · 데일리 스케줄 · 지침 공유방
     ═════════════════════════════════════════════════════════ */

  var WEEK_KO = ['일', '월', '화', '수', '목', '금', '토'];

  function ymdStr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayStr() { return ymdStr(new Date()); }
  function parseYmd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function timeKey(t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
    if (m) return (+m[1]) * 60 + (+m[2]);
    var s = String(t || '');
    if (/오전/.test(s)) return 8 * 60;
    if (/오후/.test(s)) return 14 * 60;
    return 12 * 60;
  }
  function timeLabel(t) { return String(t || '').trim() || '시간 미정'; }
  function agoShort(ts) {
    if (!ts) return '';
    var m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return '방금';
    if (m < 60) return m + '분 전';
    var h = Math.round(m / 60);
    if (h < 24) return h + '시간 전';
    return Math.round(h / 24) + '일 전';
  }

  /* ── 기본 파트 ───────────────────────────────────────────── */
  var DEFAULT_CATS = [
    { id: 'travel', emoji: '✈️', name: '여행 블로그', sub: 'rkwhr83', members: ['jini', 'muse'] },
    { id: 'living', emoji: '🏡', name: '리빙·건강', sub: 'nj9415', members: ['dandan', 'jini'] },
    { id: 'econ', emoji: '💰', name: '경제·퀴즈', sub: 'all-withyou', members: ['jini', 'keyring'] },
    { id: 'reels', emoji: '🎬', name: '릴스·SNS', sub: '5채널 배포', members: ['muse', 'jini'] },
    { id: 'hotdeal', emoji: '🔥', name: '핫딜·쇼핑', sub: 'hotdeal 사이트', members: ['keyring', 'jini'] },
    { id: 'keyword', emoji: '🔍', name: '키워드·조사', sub: 'SEO·제휴', members: ['jini', 'gemini'] }
  ];

  /* ── 기본 루틴 (예나님 실제 스케줄) ──────────────────────── */
  var SEED_ROUTINES = [
    { time: '06:39', title: '아침 브리핑', memberId: 'jini', repeat: 'daily', note: 'SEO 빈집 키워드 10개 + 전날 rkwhr83 발행글' },
    { time: '09:00', title: '여행 카페 유입글·소통', memberId: 'jini', repeat: 'daily', note: '일본 카테고리 300~500자 + 원문 보기 링크' },
    { time: '09:15', title: '엔화·달러 환율 임시저장', memberId: 'jini', repeat: 'daily', note: '당일 첫 고시 1회 · 썸네일 숫자 없이' },
    { time: '오전', title: '데일리 4종(모니모·카카오·토스·운세) 임시저장', memberId: 'dandan', repeat: 'daily' },
    { time: '15:30', title: '리빙(nj9415) 카페 소통', memberId: 'jini', repeat: 'daily' },
    { time: '20:00', title: '주간 성과 분석', memberId: 'jini', repeat: 'weekly', weekday: 0, note: '노출 위치·유입·미노출 원인·상위 패턴' }
  ];

  /* ── 기본 지침 카드 ──────────────────────────────────────── */
  var SEED_GUIDES = [
    {
      cat: '블로그', title: '모바일 줄바꿈 18~22자',
      body: '한 줄 18~22자로 끊고 마침표 뒤에서 줄바꿈한다.\n모바일에서 읽기 편한 길이가 기준이고, 문장이 길면 중간에서 끊는다.\n문단 사이는 한 줄 띄운다.'
    },
    {
      cat: '블로그', title: '소제목 = 연관검색어',
      body: '소제목은 검색·연관 키워드 전용으로 뽑는다. 감성 문장 소제목 금지.\n홈판용 제목은 예나님이 따로 쓰고, 자동 원고는 검색 유입용 제목만 만든다.'
    },
    {
      cat: '블로그', title: '사진은 실사만 · 없으면 0장',
      body: '축제·여행지 글은 실사만 넣는다. 없으면 0장이 원칙이고 글자 카드·AI 이미지로 채우지 않는다.\n제품 글은 공식 이미지·실사 사용, AI 생성 금지.'
    },
    {
      cat: '블로그', title: '문체는 예나님 모범 글 복사',
      body: '문장 간 연결, 일기체 흐름을 그대로 따른다.\nAI 티 나는 창조·분석·반복 금지. 새로 창작하지 말고 기준 원고(우치코·오즈성)를 복사한다.\n"~바라요" 금지.'
    },
    {
      cat: '블로그', title: '임시저장까지만 (발행 금지)',
      body: '"지금/바로 발행" 지시도 확인 전까지는 임시저장으로 처리한다.\n삭제 지시를 오독하지 않는다. 임시저장 초안은 예나님이 직접 열어 검수·발행한다.\n기존 초안을 덮어쓰지 않는다.'
    },
    {
      cat: '릴스', title: '18초 고정 · 자막 규격',
      body: '18초 고정. 1컷(0~2초)만 중앙 상단 후킹, 2컷부터 하단 세이프존(66~82%)에 자막을 둔다.\n자막은 4~13자 1줄 · 0.8~1.5초 호흡, 노랑(#FEFA0D)·흰색 + 검정 외곽선 8~10px.\n인물·얼굴·손 0장(무인 실사).'
    },
    {
      cat: '릴스', title: '컷마다 장면·색 전환',
      body: '남색·검정·화이트 단색 배경 금지(화이트는 피드에서 안 보인다).\n컷마다 내용에 맞는 화려한 실사로 장면과 포인트 색을 바꾼다.\n밋밋하거나 어두운 배경은 클릭이 안 된다.'
    },
    {
      cat: '릴스', title: '썸네일 폰트',
      body: '귀여운 둥근 폰트(Jua 계열)만. 자간은 쫀쫀하게.\n제품 사진을 가리지 않게 배치한다.'
    },
    {
      cat: '릴스', title: '5채널 배포 규격',
      body: '블로그 1편당 네이버 클립·인스타·유튜브·페이스북·스레드 + 핫딜 사이트에 올린다.\n클립 캡션: "자세한 내용은 프로필 링크, 블로그 후기에서 확인할 수 있습니다."\nSNS 캡션: "자세한 내용은 프로필 링크에서 확인할 수 있습니다."\n해시태그 5개 — #오늘클립챌린지 #클립크리에이터 + 연관 3개.\n스레드는 반말 단독 본문·사진 1장·링크 댓글 없음.'
    },
    {
      cat: '카페·제휴', title: '카페 유입글 300~500자 + 원문 링크',
      body: '"일본" 카테고리 최신 글을 300~500자 티저로 올리고 클릭형 "원문 보기" 하이퍼링크를 문다.\n너무 자세히 쓰면 블로그 유입이 없다.\n댓글은 AI 티 없이 담백하게, 어려우면 "잘 봤어요!"로.'
    },
    {
      cat: '카페·제휴', title: '카페는 예약 발행 원칙',
      body: '카페 글은 임시저장이 아니라 예약 발행이 원칙이다.\n네이버 카페 에디터에는 예약 기능이 없으니 임시등록 후 시각에 등록하거나, 즉시 등록 여부를 먼저 여쭌다.'
    },
    {
      cat: '공통', title: '광고성 콘텐츠 표기',
      body: '제품 홍보·제휴 등 광고성 릴스·게시글은 영상·사진 오른쪽 상단에 작게 흰색 "광고"를 표기한다.\n이건 빠지면 안 된다.'
    },
    {
      cat: '공통', title: '보고는 대상부터 명확히',
      body: '보고할 때 어느 블로그·몇 번째 글인지 먼저 말한다.\n실시간 조회값만 쓰고 추정과 확인 범위를 구분한다. 확인되지 않은 것을 사실처럼 말하지 않는다.'
    },
    {
      cat: '공통', title: '환율 글 09:15 규칙',
      body: '당일 첫 고시 한 번만 쓴다. 썸네일에는 환율 숫자를 넣지 않고 매일 새 문구로 바꾼다.\n사칙연산·경제 분석·반복 금지, 오늘·어제 등락·방향·결론 1회.'
    }
  ];

  /* ── 저장/로드 ───────────────────────────────────────────── */
  function saveCats() { writeJSON(LS.cats, state.cats); }
  function saveTasks() { writeJSON(LS.tasks, state.tasks); }
  function saveRoutines() { writeJSON(LS.routines, state.routines); }
  function saveGuides() { writeJSON(LS.guides, state.guides); }

  function loadWorkspace() {
    var cats = readJSON(LS.cats, null);
    if (!Array.isArray(cats) || !cats.length) {
      cats = DEFAULT_CATS.map(function (c) {
        var o = {}; for (var k in c) o[k] = c[k];
        o.members = (c.members || []).slice();
        o.reports = [];
        return o;
      });
      writeJSON(LS.cats, cats);
    }
    cats.forEach(function (c) { if (!Array.isArray(c.reports)) c.reports = []; });
    state.cats = cats;

    var tasks = readJSON(LS.tasks, null);
    if (!Array.isArray(tasks)) {
      tasks = [];                       // 할 일은 예나님이 직접 채우는 빈 틀
      writeJSON(LS.tasks, tasks);
    }
    state.tasks = tasks;

    var routines = readJSON(LS.routines, null);
    if (!Array.isArray(routines) || !routines.length) {
      routines = SEED_ROUTINES.map(function (r) {
        var o = { id: uid(), time: r.time, title: r.title, memberId: r.memberId, repeat: r.repeat, note: r.note || '', done: {} };
        if (r.weekday != null) o.weekday = r.weekday;
        return o;
      });
      writeJSON(LS.routines, routines);
    }
    state.routines = routines;

    var guides = readJSON(LS.guides, null);
    if (!Array.isArray(guides) || !guides.length) {
      guides = SEED_GUIDES.map(function (g, i) {
        return { id: uid() + i, cat: g.cat, title: g.title, body: g.body, updatedAt: Date.now() - (i + 1) * 86400000 * 2 };
      });
      writeJSON(LS.guides, guides);
    }
    state.guides = guides;
  }

  /* ── 파트(카테고리) 집계 ─────────────────────────────────── */
  function catById(id) {
    for (var i = 0; i < state.cats.length; i++) if (state.cats[i].id === id) return state.cats[i];
    return null;
  }
  function tasksOf(catId) { return state.tasks.filter(function (t) { return t.catId === catId; }); }
  function countsOf(catId) {
    var list = tasksOf(catId);
    var done = list.filter(function (t) { return t.status === 'done'; }).length;
    return { total: list.length, done: done, open: list.length - done };
  }
  function officeTotals() {
    var total = state.tasks.length;
    var done = state.tasks.filter(function (t) { return t.status === 'done'; }).length;
    return { total: total, done: done, open: total - done, cats: state.cats.length };
  }
  /* AI 답장의 할 일·보고를 비서실 보드로 연결 */
  function msgById(id) {
    for (var i = 0; i < state.messages.length; i++) if (state.messages[i].id === id) return state.messages[i];
    return null;
  }
  function catForMember(memberId) {
    for (var i = 0; i < state.cats.length; i++) {
      if ((state.cats[i].members || []).indexOf(memberId) >= 0) return state.cats[i];
    }
    return state.cats[0] || null;
  }
  function registerNote(msgId, idx, kind) {
    var msg = msgById(msgId);
    var note = msg && msg.notes && msg.notes[idx];
    if (!note) { toast('등록할 내용을 찾지 못했어요.', 'err'); return; }
    var cat = catForMember(msg.senderId);
    if (!cat) { toast('비서실 현황에 파트가 없어요. 파트를 먼저 만들어 주세요.', 'err'); return; }
    if (kind === 'report') {
      cat.reports = cat.reports || [];
      cat.reports.unshift({ id: uid(), text: note.text, ts: Date.now() });
      saveCats();
      renderOffice();
      toast(cat.name + ' 보드 보고에 등록했어요.');
      return;
    }
    state.ui.catId = cat.id;
    writeJSON(LS.ui, state.ui);
    openTaskModal(null, 'ai');
    if ($('#tTitle')) $('#tTitle').value = note.text.slice(0, 70);
    fillMemberSelect($('#tMember'), msg.senderId);
  }

  function memberChip(mid) {
    var m = memberById(mid);
    if (!m) return '';
    return '<span class="task-who">' + esc(m.emoji || '🙂') + ' ' + esc(m.name) + '</span>';
  }
  function statusLabel(s) { return s === 'done' ? '✓ 완료' : s === 'doing' ? '진행중' : '대기'; }

  /* ── 파트 현황 렌더 ──────────────────────────────────────── */
  function renderOffice() {
    var grid = $('#catGrid');
    if (!grid) return;
    var t = officeTotals();
    var stats = $('#officeStats');
    if (stats) stats.innerHTML = '총 <b>' + t.total + '</b> · 완료 <b>' + t.done + '</b> · 미완료 <b>' + t.open + '</b>';

    grid.innerHTML = state.cats.map(function (cat) {
      var c = countsOf(cat.id);
      var pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
      var avs = (cat.members || []).map(memberById).filter(Boolean).map(function (m) {
        return '<span class="cc-av" title="' + esc(m.name) + ' · ' + esc(m.role || '') + '">' + esc(m.emoji || '🙂') + '</span>';
      }).join('');
      var names = (cat.members || []).map(memberById).filter(Boolean).map(function (m) { return m.name; }).join(' · ');
      return '<button class="cat-card' + (c.open === 0 && c.total ? ' is-clear' : '') + '" data-id="' + esc(cat.id) + '" type="button">' +
        '<span class="cc-top">' +
          '<span class="cc-emoji">' + esc(cat.emoji || '📁') + '</span>' +
          '<span class="cc-name"><strong>' + esc(cat.name) + '</strong><span>' + esc(cat.sub || '') + '</span></span>' +
          '<span class="cc-go">→</span>' +
        '</span>' +
        '<span class="cc-ai">' + (avs || '<span class="cc-noai">담당 AI 없음</span>') +
          (names ? '<span class="cc-ainames">' + esc(names) + '</span>' : '') + '</span>' +
        '<span class="cc-stats">' +
          '<span><b>' + c.total + '</b>총 할 일</span>' +
          '<span class="ok' + (c.done ? '' : ' zero') + '"><b>' + c.done + '</b>완료</span>' +
          '<span class="no"><b>' + c.open + '</b>미완료</span>' +
        '</span>' +
        (c.total === 0 ? '<span class="cc-hint">카드를 눌러 할 일·보고를 채우세요</span>' : '') +
        '<span class="cc-bar"><i style="width:' + pct + '%"></i></span>' +
      '</button>';
    }).join('') + '<button class="cat-card cat-add" type="button" data-add-cat="1"><span>＋</span><b>카테고리 추가</b><em>파트를 계속 늘릴 수 있어요</em></button>';
  }

  function scheduleMiniHtml(cat) {
    var d = todayStr();
    var ids = cat.members || [];
    var list = state.routines.filter(function (r) {
      return ids.indexOf(r.memberId) >= 0 && isDueOn(r, d);
    }).sort(function (a, b) { return timeKey(a.time) - timeKey(b.time); });
    if (!list.length) return '';
    return '<div class="od-sec"><h4>오늘 스케줄</h4>' + list.slice(0, 5).map(function (r) {
      var done = !!(r.done && r.done[d]);
      return '<div class="od-sched' + (done ? ' is-done' : '') + '">' +
        '<span class="ods-time">' + esc(timeLabel(r.time)) + '</span>' +
        '<span class="ods-title">' + esc(r.title) + '</span>' +
        '<span class="ods-mark">' + (done ? '✓' : '○') + '</span></div>';
    }).join('') + '</div>';
  }

  function catReportHtml(cat) {
    var list = (cat.reports || []).slice(0, 6);
    var rows = list.length
      ? list.map(function (r) {
          return '<div class="rep-row"><span class="rep-text">' + esc(r.text) + '</span>' +
            '<time>' + esc(agoShort(r.ts)) + '</time>' +
            '<button class="rep-del" data-del-report="' + esc(r.id) + '" aria-label="보고 삭제">✕</button></div>';
        }).join('')
      : '<div class="task-empty">아직 보고가 없어요 · 오늘 진행 상황을 한 줄로 남겨 보세요</div>';
    return '<div class="od-sec"><h4>📝 보고</h4>' +
      '<div class="rep-form"><input id="odReportInput" type="text" maxlength="90" placeholder="보고 한 줄 (예: 09:18 환율 임시저장 완료) · Enter로 저장" />' +
      '<button class="rep-save" data-save-cat-report="1">기록</button></div>' +
      '<div class="rep-list">' + rows + '</div></div>';
  }

  function taskRowHtml(t) {
    var reportLine = t.report
      ? '<span class="task-report-line">“' + esc(t.report) + '”' + (t.ts ? ' <em>' + esc(agoShort(t.ts)) + '</em>' : '') + '</span>'
      : '';
    var reportInput = (t.status === 'done' && !t.report)
      ? '<span class="task-report-edit"><input type="text" maxlength="90" placeholder="완료 보고 한 줄" value="' + esc(t.report || '') + '" data-report-input="' + esc(t.id) + '" /><button class="task-report-save" data-save-report="' + esc(t.id) + '">저장</button></span>'
      : '';
    return '<div class="task" data-id="' + esc(t.id) + '" data-status="' + esc(t.status) + '">' +
      '<span class="task-main">' +
        '<span class="task-title">' + esc(t.title) + '</span>' +
        '<span class="task-meta">' + memberChip(t.memberId) + reportLine + '</span>' +
        reportInput +
      '</span>' +
      '<span class="task-side">' +
        '<button class="task-state" data-cycle="' + esc(t.id) + '" title="대기 → 진행중 → 완료">' + statusLabel(t.status) + '</button>' +
        '<button class="task-edit" data-edit-task="' + esc(t.id) + '" aria-label="할 일 수정">✎</button>' +
      '</span>' +
    '</div>';
  }

  function taskSectionHtml(title, list, catId, owner) {
    var body = list.length
      ? list.map(taskRowHtml).join('')
      : '<div class="task-empty">아직 없어요 · 아래 <b>＋ ' + (owner === 'ceo' ? '대표' : 'AI') + ' 할 일</b>로 추가</div>';
    return '<div class="od-sec"><h4>' + title + '</h4><div class="task-list">' + body + '</div></div>';
  }

  function openCat(id) {
    var cat = catById(id);
    if (!cat) return;
    state.ui.catId = id;
    writeJSON(LS.ui, state.ui);
    var panel = $('#officeDetail');
    if (!panel) return;
    $('#odEmoji').textContent = cat.emoji || '📁';
    $('#odName').textContent = cat.name;
    $('#odSub').textContent = cat.sub || '';
    var all = tasksOf(id);
    var ai = all.filter(function (t) { return t.owner !== 'ceo'; });
    var ceo = all.filter(function (t) { return t.owner === 'ceo'; });
    var c = countsOf(id);

    var avs = (cat.members || []).map(memberById).filter(Boolean).map(function (m) {
      return '<button class="od-ai" data-od-call="' + esc(m.id) + '" type="button" title="회의실에서 부르기">' +
        '<span class="od-ai-av">' + esc(m.emoji || '🙂') + '</span>' + esc(m.name) + '</button>';
    }).join('');

    $('#odBody').innerHTML =
      '<div class="od-sec"><h4>담당 AI</h4><div class="od-ais">' + (avs || '<span class="od-empty">담당 AI를 카테고리 수정에서 지정하세요</span>') + '</div>' +
        '<div class="od-mini-stats"><span>총 <b>' + c.total + '</b></span><span class="ok">완료 <b>' + c.done + '</b></span><span class="no">미완료 <b>' + c.open + '</b></span>' +
        '<button class="od-link" data-od-sched="1" type="button">오늘 스케줄 →</button></div>' +
      '</div>' +
      taskSectionHtml('🤖 AI 할 일', ai, id, 'ai') +
      taskSectionHtml('👑 대표(예나님) 할 일', ceo, id, 'ceo') +
      catReportHtml(cat) +
      scheduleMiniHtml(cat);

    panel.hidden = false;
    panel.classList.add('is-open');
    $$('.cat-card').forEach(function (el) { el.classList.toggle('is-selected', el.getAttribute('data-id') === id); });
  }

  function closeCat() {
    var panel = $('#officeDetail');
    if (!panel) return;
    panel.classList.remove('is-open');
    state.ui.catId = '';
    writeJSON(LS.ui, state.ui);
    $$('.cat-card').forEach(function (el) { el.classList.remove('is-selected'); });
  }

  function saveCatReport(catId) {
    var inp = $('#odReportInput');
    if (!inp) return;
    var text = (inp.value || '').trim();
    if (!text) { toast('보고 내용을 한 줄 적어 주세요.', 'err'); return; }
    var cat = catById(catId);
    if (!cat) return;
    cat.reports = cat.reports || [];
    cat.reports.unshift({ id: uid(), text: text, ts: Date.now() });
    saveCats();
    renderOffice();
    openCat(catId);
    toast('보고를 기록했어요.');
  }

  function deleteCatReport(catId, reportId) {
    var cat = catById(catId);
    if (!cat) return;
    cat.reports = (cat.reports || []).filter(function (r) { return r.id !== reportId; });
    saveCats();
    openCat(catId);
    toast('보고를 지웠어요.');
  }

  function cycleTask(id) {
    var t = null;
    for (var i = 0; i < state.tasks.length; i++) if (state.tasks[i].id === id) t = state.tasks[i];
    if (!t) return;
    t.status = t.status === 'todo' ? 'doing' : t.status === 'doing' ? 'done' : 'todo';
    if (t.status === 'done') { t.ts = Date.now(); }
    saveTasks();
    renderOffice();
    if (state.ui.catId) openCat(state.ui.catId);
    if (t.status === 'done') toast('완료 표시했어요 · 보고 한 줄을 남겨 보세요.');
  }

  function saveTaskReport(id) {
    var input = document.querySelector('[data-report-input="' + id + '"]');
    if (!input) return;
    var t = null;
    for (var i = 0; i < state.tasks.length; i++) if (state.tasks[i].id === id) t = state.tasks[i];
    if (!t) return;
    t.report = input.value.trim();
    t.ts = Date.now();
    saveTasks();
    renderOffice();
    if (state.ui.catId) openCat(state.ui.catId);
    if (t.report) toast('완료 보고를 저장했어요.');
  }

  /* ── 할 일 모달 ──────────────────────────────────────────── */
  var editingTask = null;

  function fillMemberSelect(sel, selected) {
    if (!sel) return;
    sel.innerHTML = state.members.map(function (m) {
      return '<option value="' + esc(m.id) + '">' + esc((m.emoji || '') + ' ' + m.name) + '</option>';
    }).join('');
    if (selected) sel.value = selected;
  }

  function openTaskModal(taskId, owner) {
    editingTask = taskId || null;
    var t = null;
    if (taskId) {
      for (var i = 0; i < state.tasks.length; i++) if (state.tasks[i].id === taskId) t = state.tasks[i];
    }
    var cat = catById(state.ui.catId);
    $('#taskTitle').textContent = t ? '할 일 수정' : (owner === 'ceo' ? '대표 할 일 추가' : 'AI 할 일 추가');
    $('#tOwner').value = t ? t.owner : (owner || 'ai');
    fillMemberSelect($('#tMember'), t ? t.memberId : (cat && (cat.members || [])[0]));
    $('#tTitle').value = t ? t.title : '';
    $('#tStatus').value = t ? t.status : 'todo';
    $('#tReport').value = t ? (t.report || '') : '';
    var del = $('#btnDeleteTask');
    if (del) del.hidden = !t;
    toggleTaskOwnerFields();
    openModal('taskModal');
  }

  function toggleTaskOwnerFields() {
    var owner = $('#tOwner') ? $('#tOwner').value : 'ai';
    var wrap = $('#tMemberWrap');
    if (wrap) wrap.hidden = owner === 'ceo';
    var st = $('#tStatusWrap');
    if (st) st.hidden = false;
  }

  function saveTask() {
    var title = ($('#tTitle').value || '').trim();
    if (!title) { toast('할 일을 적어 주세요.', 'err'); return; }
    var owner = $('#tOwner').value;
    var status = $('#tStatus').value;
    var report = ($('#tReport').value || '').trim();
    if (editingTask) {
      for (var i = 0; i < state.tasks.length; i++) {
        if (state.tasks[i].id === editingTask) {
          var t = state.tasks[i];
          t.title = title; t.owner = owner; t.memberId = owner === 'ceo' ? '' : $('#tMember').value;
          t.status = status; t.report = report;
          if (status === 'done' && !t.ts) t.ts = Date.now();
        }
      }
    } else {
      state.tasks.push({
        id: uid(), catId: state.ui.catId, owner: owner,
        memberId: owner === 'ceo' ? '' : $('#tMember').value,
        title: title, status: status, report: report,
        ts: status === 'done' ? Date.now() : null
      });
    }
    saveTasks();
    renderOffice();
    if (state.ui.catId) openCat(state.ui.catId);
    closeModal('taskModal');
    toast('저장했어요.');
  }

  function deleteTask() {
    if (!editingTask) return;
    if (!window.confirm('이 할 일을 지울까요?')) return;
    state.tasks = state.tasks.filter(function (t) { return t.id !== editingTask; });
    saveTasks();
    renderOffice();
    if (state.ui.catId) openCat(state.ui.catId);
    closeModal('taskModal');
    toast('할 일을 지웠어요.');
  }

  /* ── 카테고리 모달 ───────────────────────────────────────── */
  var editingCat = null;

  function openCatModal(catId) {
    editingCat = catId || null;
    var c = catId ? catById(catId) : null;
    $('#catTitle').textContent = c ? '카테고리 수정' : '카테고리 추가';
    $('#cEmoji').value = c ? (c.emoji || '📁') : '📁';
    $('#cName').value = c ? c.name : '';
    $('#cSub').value = c ? (c.sub || '') : '';
    $('#catMembers').innerHTML = state.members.map(function (m) {
      var on = c && (c.members || []).indexOf(m.id) >= 0;
      return '<label class="mem-check"><input type="checkbox" value="' + esc(m.id) + '"' + (on ? ' checked' : '') + ' />' +
        '<span>' + esc(m.emoji || '🙂') + ' ' + esc(m.name) + '</span></label>';
    }).join('');
    var del = $('#btnDeleteCat');
    if (del) del.hidden = !c;
    openModal('catModal');
  }

  function saveCat() {
    var name = ($('#cName').value || '').trim();
    if (!name) { toast('카테고리 이름을 넣어 주세요.', 'err'); return; }
    var members = $$('#catMembers input:checked').map(function (i) { return i.value; });
    if (editingCat) {
      var c = catById(editingCat);
      if (c) {
        c.emoji = ($('#cEmoji').value || '📁').trim();
        c.name = name;
        c.sub = ($('#cSub').value || '').trim();
        c.members = members;
      }
    } else {
      state.cats.push({
        id: 'c' + Date.now().toString(36),
        emoji: ($('#cEmoji').value || '📁').trim(),
        name: name, sub: ($('#cSub').value || '').trim(), members: members, reports: []
      });
    }
    saveCats();
    renderOffice();
    if (state.ui.catId) openCat(state.ui.catId);
    closeModal('catModal');
    toast('카테고리를 저장했어요.');
  }

  function deleteCat() {
    if (!editingCat) return;
    var c = catById(editingCat);
    if (!c) return;
    var n = tasksOf(editingCat).length;
    if (!window.confirm('"' + c.name + '" 카테고리와 할 일 ' + n + '개를 지울까요?')) return;
    state.cats = state.cats.filter(function (x) { return x.id !== editingCat; });
    state.tasks = state.tasks.filter(function (t) { return t.catId !== editingCat; });
    saveCats(); saveTasks();
    closeCat();
    renderOffice();
    closeModal('catModal');
    toast('카테고리를 지웠어요.');
  }

  /* ── 데일리 스케줄 ───────────────────────────────────────── */
  function isDueOn(r, dateStr) {
    if (r.repeat === 'once') return r.date === dateStr;
    if (r.repeat === 'weekly') return parseYmd(dateStr).getDay() === (r.weekday == null ? 0 : r.weekday);
    return true;
  }
  function routineDone(r, dateStr) { return !!(r.done && r.done[dateStr]); }

  function renderSchedule() {
    var sel = state.ui.selDate || todayStr();
    var d = parseYmd(sel);
    var cal = state.ui.calMonth || (d.getFullYear() + '-' + pad2(d.getMonth() + 1));
    var parts = cal.split('-');
    var y = +parts[0], mo = +parts[1] - 1;

    var label = $('#calLabel');
    if (label) label.textContent = y + '년 ' + (mo + 1) + '월';

    var first = new Date(y, mo, 1);
    var startPad = first.getDay();
    var days = new Date(y, mo + 1, 0).getDate();
    var cells = [];
    for (var i = 0; i < startPad; i++) cells.push('<span class="cal-cell is-empty"></span>');
    for (var day = 1; day <= days; day++) {
      var ds = y + '-' + pad2(mo + 1) + '-' + pad2(day);
      var due = state.routines.filter(function (r) { return isDueOn(r, ds); });
      var doneN = due.filter(function (r) { return routineDone(r, ds); }).length;
      var dots = '';
      if (due.length) {
        dots = '<span class="cal-dots">' +
          (doneN ? '<i class="cal-dot done"></i>' : '') +
          (doneN < due.length ? '<i class="cal-dot todo"></i>' : '') +
          '</span>';
      }
      var cls = 'cal-cell';
      if (ds === todayStr()) cls += ' is-today';
      if (ds === sel) cls += ' is-sel';
      var wd = new Date(y, mo, day).getDay();
      if (wd === 0) cls += ' is-sunday';
      if (wd === 6) cls += ' is-saturday';
      cells.push('<button class="' + cls + '" data-date="' + ds + '" type="button">' + day + dots + '</button>');
    }
    var grid = $('#calGrid');
    if (grid) grid.innerHTML = cells.join('');

    var dueList = state.routines.filter(function (r) { return isDueOn(r, sel); })
      .sort(function (a, b) { return timeKey(a.time) - timeKey(b.time); });
    var doneCount = dueList.filter(function (r) { return routineDone(r, sel); }).length;

    var title = $('#dayTitle');
    if (title) title.textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEK_KO[d.getDay()] + ')' + (sel === todayStr() ? ' · 오늘' : '');
    var sub = $('#daySub');
    if (sub) sub.textContent = '루틴 ' + dueList.length + '개 · 완료 ' + doneCount + '개';
    var stat = $('#schedStats');
    if (stat) stat.innerHTML = '이 날 <b>' + dueList.length + '</b> · 완료 <b>' + doneCount + '</b>';

    var box = $('#routineList');
    if (!box) return;
    if (!dueList.length) {
      box.innerHTML = '<div class="empty-day"><b>이 날은 루틴이 없어요</b>오른쪽 위 <b style="display:inline">＋ 일정 추가</b>로 만들 수 있어요.</div>';
      return;
    }
    var mode = state.ui.schedMode || 'time';
    if (mode === 'member') {
      var groups = {};
      dueList.forEach(function (r) { (groups[r.memberId] = groups[r.memberId] || []).push(r); });
      box.innerHTML = Object.keys(groups).map(function (mid) {
        var m = memberById(mid);
        var rows = groups[mid].map(function (r) { return routineHtml(r, sel); }).join('');
        return '<div class="member-group"><div class="member-group-head">' +
          '<strong>' + esc((m && m.emoji || '🙂') + ' ' + (m && m.name || '담당 미지정')) + '</strong>' +
          '<span>' + groups[mid].length + '개</span></div>' + rows + '</div>';
      }).join('');
    } else {
      box.innerHTML = dueList.map(function (r) { return routineHtml(r, sel); }).join('');
    }
  }

  function routineHtml(r, dateStr) {
    var done = routineDone(r, dateStr);
    var m = memberById(r.memberId);
    var rep = r.repeat === 'weekly' ? '매주 ' + WEEK_KO[r.weekday == null ? 0 : r.weekday] : r.repeat === 'once' ? '이 날만' : '매일';
    return '<div class="routine' + (done ? ' is-done' : '') + '" data-rid="' + esc(r.id) + '">' +
      '<span class="rt-time">' + esc(timeLabel(r.time)) + '</span>' +
      '<span class="rt-main">' +
        '<span class="rt-title">' + esc(r.title) + '</span>' +
        '<span class="rt-meta"><span class="rt-who">' + esc((m && m.emoji || '🙂') + ' ' + (m && m.name || '담당 없음')) + '</span>' +
        '<span class="rt-rep">' + esc(rep) + '</span></span>' +
        (r.note ? '<span class="rt-note">' + esc(r.note) + '</span>' : '') +
      '</span>' +
      (done
        ? '<button class="rt-badge" data-toggler="' + esc(r.id) + '" title="완료 해제">✓ 완료</button>'
        : '<button class="rt-btn" data-toggler="' + esc(r.id) + '">완료</button>') +
      '<button class="rt-edit" data-edit-routine="' + esc(r.id) + '" aria-label="일정 수정">✎</button>' +
    '</div>';
  }

  function toggleRoutine(id) {
    var sel = state.ui.selDate || todayStr();
    for (var i = 0; i < state.routines.length; i++) {
      if (state.routines[i].id === id) {
        var r = state.routines[i];
        r.done = r.done || {};
        if (r.done[sel]) { delete r.done[sel]; toast('완료를 해제했어요.'); }
        else { r.done[sel] = true; toast('완료 표시했어요.'); }
      }
    }
    saveRoutines();
    renderSchedule();
    if (state.ui.catId) openCat(state.ui.catId);
  }

  var editingRoutine = null;

  function openRoutineModal(id) {
    editingRoutine = id || null;
    var r = null;
    if (id) for (var i = 0; i < state.routines.length; i++) if (state.routines[i].id === id) r = state.routines[i];
    $('#routineTitle').textContent = r ? '일정 수정' : '일정 추가';
    $('#rTitle').value = r ? r.title : '';
    $('#rTime').value = r ? r.time : '';
    fillMemberSelect($('#rMember'), r ? r.memberId : '');
    $('#rRepeat').value = r ? r.repeat : 'daily';
    $('#rWeekday').value = String(r && r.weekday != null ? r.weekday : 1);
    $('#rNote').value = r ? (r.note || '') : '';
    $('#rWeekWrap').hidden = !r || r.repeat !== 'weekly';
    if (!r) $('#rWeekWrap').hidden = true;
    var del = $('#btnDeleteRoutine');
    if (del) del.hidden = !r;
    openModal('routineModal');
  }

  function saveRoutine() {
    var title = ($('#rTitle').value || '').trim();
    if (!title) { toast('일정 제목을 넣어 주세요.', 'err'); return; }
    var time = ($('#rTime').value || '').trim();
    if (time && !/^\d{1,2}:\d{2}$/.test(time) && !/^(오전|오후)$/.test(time)) {
      toast('시간은 09:15 형식이나 "오전"으로 적어 주세요.', 'err');
      return;
    }
    var repeat = $('#rRepeat').value;
    var data = {
      time: time || '오전', title: title, memberId: $('#rMember').value,
      repeat: repeat, note: ($('#rNote').value || '').trim()
    };
    if (repeat === 'weekly') data.weekday = +$('#rWeekday').value;
    if (repeat === 'once') data.date = state.ui.selDate || todayStr();
    if (editingRoutine) {
      for (var i = 0; i < state.routines.length; i++) {
        if (state.routines[i].id === editingRoutine) {
          var r = state.routines[i];
          r.time = data.time; r.title = data.title; r.memberId = data.memberId;
          r.repeat = data.repeat; r.note = data.note;
          if (repeat === 'weekly') r.weekday = data.weekday; else delete r.weekday;
          if (repeat === 'once') r.date = data.date; else delete r.date;
        }
      }
    } else {
      state.routines.push({
        id: uid(), time: data.time, title: data.title, memberId: data.memberId,
        repeat: data.repeat, weekday: data.weekday, date: data.date, note: data.note, done: {}
      });
    }
    saveRoutines();
    renderSchedule();
    closeModal('routineModal');
    toast('일정을 저장했어요.');
  }

  function deleteRoutine() {
    if (!editingRoutine) return;
    if (!window.confirm('이 일정을 지울까요?')) return;
    state.routines = state.routines.filter(function (r) { return r.id !== editingRoutine; });
    saveRoutines();
    renderSchedule();
    closeModal('routineModal');
    toast('일정을 지웠어요.');
  }

  /* ── 지침 공유방 ─────────────────────────────────────────── */
  function guideCats() {
    var out = ['전체'];
    state.guides.forEach(function (g) { if (out.indexOf(g.cat) < 0) out.push(g.cat); });
    return out;
  }

  function renderGuides() {
    var chips = $('#guideCats');
    if (!chips) return;
    var cur = state.ui.guideCat || '전체';
    chips.innerHTML = guideCats().map(function (c) {
      return '<button class="chip' + (c === cur ? ' is-active' : '') + '" data-gcat="' + esc(c) + '" type="button">' + esc(c) + '</button>';
    }).join('');

    var list = state.guides.filter(function (g) { return cur === '전체' || g.cat === cur; });
    var stat = $('#guideStats');
    if (stat) stat.innerHTML = '지침 <b>' + state.guides.length + '</b> · ' + (cur === '전체' ? '전체' : esc(cur)) + ' ' + list.length + '개';

    var grid = $('#guideGrid');
    if (!grid) return;
    if (!list.length) {
      grid.innerHTML = '<div class="empty-day"><b>이 카테고리에 지침이 없어요</b>오른쪽 위 ＋ 지침 추가로 만들어 주세요.</div>';
      return;
    }
    grid.innerHTML = list.map(function (g) {
      return '<article class="guide-card" data-gid="' + esc(g.id) + '">' +
        '<div class="gc-head"><span class="gc-cat" data-cat="' + esc(g.cat) + '">' + esc(g.cat) + '</span>' +
          '<div class="gc-actions"><button class="gc-btn" data-copy-guide="' + esc(g.id) + '" title="복사">⧉</button>' +
          '<button class="gc-btn" data-edit-guide="' + esc(g.id) + '" title="수정">✎</button></div></div>' +
        '<h3 class="gc-title">' + esc(g.title) + '</h3>' +
        '<p class="gc-body">' + esc(g.body) + '</p>' +
        '<div class="gc-foot"><span>' + esc(agoShort(g.updatedAt)) + ' 수정</span>' +
          '<button class="gc-copy" data-copy-guide="' + esc(g.id) + '">복사</button></div>' +
      '</article>';
    }).join('');
  }

  var editingGuide = null;

  function openGuideModal(id) {
    editingGuide = id || null;
    var g = null;
    if (id) for (var i = 0; i < state.guides.length; i++) if (state.guides[i].id === id) g = state.guides[i];
    $('#guideTitle').textContent = g ? '지침 수정' : '지침 추가';
    $('#gCat').value = g ? g.cat : (state.ui.guideCat && state.ui.guideCat !== '전체' ? state.ui.guideCat : '블로그');
    $('#gTitle').value = g ? g.title : '';
    $('#gBody').value = g ? g.body : '';
    var del = $('#btnDeleteGuide');
    if (del) del.hidden = !g;
    openModal('guideModal');
  }

  function saveGuide() {
    var title = ($('#gTitle').value || '').trim();
    var body = ($('#gBody').value || '').trim();
    if (!title) { toast('지침 제목을 넣어 주세요.', 'err'); return; }
    if (!body) { toast('지침 내용을 넣어 주세요.', 'err'); return; }
    var cat = $('#gCat').value;
    if (editingGuide) {
      for (var i = 0; i < state.guides.length; i++) {
        if (state.guides[i].id === editingGuide) {
          state.guides[i].cat = cat; state.guides[i].title = title;
          state.guides[i].body = body; state.guides[i].updatedAt = Date.now();
        }
      }
    } else {
      state.guides.unshift({ id: uid(), cat: cat, title: title, body: body, updatedAt: Date.now() });
    }
    saveGuides();
    renderGuides();
    closeModal('guideModal');
    toast('지침을 저장했어요.');
  }

  function deleteGuide() {
    if (!editingGuide) return;
    if (!window.confirm('이 지침을 지울까요?')) return;
    state.guides = state.guides.filter(function (g) { return g.id !== editingGuide; });
    saveGuides();
    renderGuides();
    closeModal('guideModal');
    toast('지침을 지웠어요.');
  }

  function copyGuide(id) {
    var g = null;
    for (var i = 0; i < state.guides.length; i++) if (state.guides[i].id === id) g = state.guides[i];
    if (!g) return;
    var text = '[' + g.cat + '] ' + g.title + '\n' + g.body;
    var done = function () { toast('지침을 복사했어요. 붙여넣어 쓰세요.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { legacyCopy(text, done); });
    } else legacyCopy(text, done);
  }

  /* ── 새 화면 이벤트 ──────────────────────────────────────── */
  function wireWorkspace() {
    var grid = $('#catGrid');
    if (grid) grid.addEventListener('click', function (e) {
      if (e.target.closest('[data-add-cat]')) { openCatModal(null); return; }
      var card = e.target.closest('.cat-card');
      if (card && card.getAttribute('data-id')) openCat(card.getAttribute('data-id'));
    });
    var btnAddCat = $('#btnAddCat');
    if (btnAddCat) btnAddCat.addEventListener('click', function () { openCatModal(null); });
    var odClose = $('#odClose');
    if (odClose) odClose.addEventListener('click', closeCat);
    var odEdit = $('#odEdit');
    if (odEdit) odEdit.addEventListener('click', function () { openCatModal(state.ui.catId); });
    var odCall = $('#odCall');
    if (odCall) odCall.addEventListener('click', function () {
      var cat = catById(state.ui.catId);
      var m = cat && (cat.members || []).map(memberById).filter(Boolean)[0];
      if (m) { setView('room'); insertMention(m.name); }
    });
    var odSchedule = $('#odSchedule');
    if (odSchedule) odSchedule.addEventListener('click', function () {
      state.ui.selDate = todayStr();
      writeJSON(LS.ui, state.ui);
      setView('schedule');
    });
    var addAi = $('#odAddAi');
    if (addAi) addAi.addEventListener('click', function () { openTaskModal(null, 'ai'); });
    var addCeo = $('#odAddCeo');
    if (addCeo) addCeo.addEventListener('click', function () { openTaskModal(null, 'ceo'); });

    var odBody = $('#odBody');
    if (odBody) {
      odBody.addEventListener('click', function (e) {
        var cyc = e.target.closest('[data-cycle]');
        if (cyc) { cycleTask(cyc.getAttribute('data-cycle')); return; }
        var ed = e.target.closest('[data-edit-task]');
        if (ed) { openTaskModal(ed.getAttribute('data-edit-task')); return; }
        var sv = e.target.closest('[data-save-report]');
        if (sv) { saveTaskReport(sv.getAttribute('data-save-report')); return; }
        var call = e.target.closest('[data-od-call]');
        if (call) {
          var mm = memberById(call.getAttribute('data-od-call'));
          if (mm) { setView('room'); insertMention(mm.name); }
          return;
        }
        var sr = e.target.closest('[data-save-cat-report]');
        if (sr) { saveCatReport(state.ui.catId); return; }
        var dr = e.target.closest('[data-del-report]');
        if (dr) { deleteCatReport(state.ui.catId, dr.getAttribute('data-del-report')); return; }
        var sched = e.target.closest('[data-od-sched]');
        if (sched) {
          state.ui.selDate = todayStr();
          writeJSON(LS.ui, state.ui);
          setView('schedule');
          return;
        }
      });
      odBody.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        var inp = e.target.closest('[data-report-input]');
        if (inp) { e.preventDefault(); saveTaskReport(inp.getAttribute('data-report-input')); return; }
        if (e.target && e.target.id === 'odReportInput') { e.preventDefault(); saveCatReport(state.ui.catId); }
      });
    }

    // 카테고리 모달
    var saveCatBtn = $('#btnSaveCat');
    if (saveCatBtn) saveCatBtn.addEventListener('click', saveCat);
    var delCatBtn = $('#btnDeleteCat');
    if (delCatBtn) delCatBtn.addEventListener('click', deleteCat);

    // 할 일 모달
    var saveTaskBtn = $('#btnSaveTask');
    if (saveTaskBtn) saveTaskBtn.addEventListener('click', saveTask);
    var delTaskBtn = $('#btnDeleteTask');
    if (delTaskBtn) delTaskBtn.addEventListener('click', deleteTask);
    var tOwner = $('#tOwner');
    if (tOwner) tOwner.addEventListener('change', toggleTaskOwnerFields);

    // 스케줄
    var calGrid = $('#calGrid');
    if (calGrid) calGrid.addEventListener('click', function (e) {
      var cell = e.target.closest('[data-date]');
      if (!cell) return;
      state.ui.selDate = cell.getAttribute('data-date');
      writeJSON(LS.ui, state.ui);
      renderSchedule();
    });
    var prev = $('#calPrev'), next = $('#calNext'), todayBtn = $('#calToday');
    function shiftMonth(delta) {
      var sel = state.ui.selDate || todayStr();
      var d = parseYmd(sel);
      var m = new Date(d.getFullYear(), d.getMonth() + delta, 1);
      state.ui.calMonth = m.getFullYear() + '-' + pad2(m.getMonth() + 1);
      state.ui.selDate = ymdStr(m);
      writeJSON(LS.ui, state.ui);
      renderSchedule();
    }
    if (prev) prev.addEventListener('click', function () { shiftMonth(-1); });
    if (next) next.addEventListener('click', function () { shiftMonth(1); });
    if (todayBtn) todayBtn.addEventListener('click', function () {
      var t = new Date();
      state.ui.selDate = todayStr();
      state.ui.calMonth = t.getFullYear() + '-' + pad2(t.getMonth() + 1);
      writeJSON(LS.ui, state.ui);
      renderSchedule();
    });
    var seg = $('#schedSeg');
    if (seg) seg.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (!b) return;
      state.ui.schedMode = b.getAttribute('data-mode');
      writeJSON(LS.ui, state.ui);
      $$('#schedSeg .seg-btn').forEach(function (x) { x.classList.toggle('is-active', x === b); });
      renderSchedule();
    });
    var list = $('#routineList');
    if (list) list.addEventListener('click', function (e) {
      var tg = e.target.closest('[data-toggler]');
      if (tg) { toggleRoutine(tg.getAttribute('data-toggler')); return; }
      var ed = e.target.closest('[data-edit-routine]');
      if (ed) { openRoutineModal(ed.getAttribute('data-edit-routine')); return; }
    });
    var addRoutineBtn = $('#btnAddRoutine');
    if (addRoutineBtn) addRoutineBtn.addEventListener('click', function () { openRoutineModal(null); });
    var saveRoutineBtn = $('#btnSaveRoutine');
    if (saveRoutineBtn) saveRoutineBtn.addEventListener('click', saveRoutine);
    var delRoutineBtn = $('#btnDeleteRoutine');
    if (delRoutineBtn) delRoutineBtn.addEventListener('click', deleteRoutine);
    var repeat = $('#rRepeat');
    if (repeat) repeat.addEventListener('change', function () {
      var w = $('#rWeekWrap');
      if (w) w.hidden = repeat.value !== 'weekly';
    });

    // 지침
    var gChips = $('#guideCats');
    if (gChips) gChips.addEventListener('click', function (e) {
      var c = e.target.closest('[data-gcat]');
      if (!c) return;
      state.ui.guideCat = c.getAttribute('data-gcat');
      writeJSON(LS.ui, state.ui);
      renderGuides();
    });
    var gGrid = $('#guideGrid');
    if (gGrid) gGrid.addEventListener('click', function (e) {
      var cp = e.target.closest('[data-copy-guide]');
      if (cp) { copyGuide(cp.getAttribute('data-copy-guide')); return; }
      var ed = e.target.closest('[data-edit-guide]');
      if (ed) { openGuideModal(ed.getAttribute('data-edit-guide')); return; }
    });
    var addGuideBtn = $('#btnAddGuide');
    if (addGuideBtn) addGuideBtn.addEventListener('click', function () { openGuideModal(null); });
    var saveGuideBtn = $('#btnSaveGuide');
    if (saveGuideBtn) saveGuideBtn.addEventListener('click', saveGuide);
    var delGuideBtn = $('#btnDeleteGuide');
    if (delGuideBtn) delGuideBtn.addEventListener('click', deleteGuide);

    // 사이드바 멤버 추가 → 비서실 카드에도 반영
    var addAgent2 = $('#btnAddAgent2');
    if (addAgent2) addAgent2.addEventListener('click', function () { openMemberEditor(null); });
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
    renderOffice();
    renderSchedule();
    renderGuides();
    setView(state.ui.view || 'room');
    if (state.ui.catId && catById(state.ui.catId) && state.ui.view === 'office') openCat(state.ui.catId);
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
