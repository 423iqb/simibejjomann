'use strict';
// 저장 전(a)과 후(b)를 비교해서 바뀐 점을 문장으로 만듦. 서버와 온라인이 함께 씀
function editChanges(a, b) {
  const out = [], q = s => `‘${s || '제목 없음'}’`;
  const sec = s => { s = Math.round((s || 0) * 10) / 10; const m = Math.floor(s / 60), r = Math.round((s - m * 60) * 10) / 10; return `${m}:${r < 10 ? '0' : ''}${r}`; };
  const range = x => `${sec(x.start)}부터 ${x.end ? sec(x.end) : '끝'}까지`, len = x => `${Math.round(((x.end || x.dur || 0) - (x.start || 0)) * 10) / 10}초`;
  const same = (m, n) => JSON.stringify(m ?? null) === JSON.stringify(n ?? null);
  for (const c of b.cups) {
    const o = a.cups.find(k => k.id === c.id); if (!o) { out.push(`월드컵 추가: ${q(c.title)}`); continue; }
    if (o.title !== c.title) out.push(`월드컵 제목: ${q(o.title)} → ${q(c.title)}`);
    const was = new Map(o.clips.map(x => [x.id, x])), now = new Set(c.clips.map(x => x.id));
    for (const x of o.clips) if (!now.has(x.id)) out.push(`클립 삭제: ${q(x.name)}`);
    for (const x of c.clips) {
      const p = was.get(x.id); if (!p) { out.push(`클립 추가: ${q(x.name)}`); continue; }
      if (p.name !== x.name) out.push(`클립 제목: ${q(p.name)} → ${q(x.name)}`);
      if ((p.by || '') !== (x.by || '')) out.push(x.by ? `출처: ${q(x.name)} ${x.by}` : `출처 지우기: ${q(x.name)}`);
      if (p.src !== x.src && !/\/cut-/.test(x.src)) { out.push(`${x.type === 'none' ? '영상 빼기' : p.type === 'none' ? '영상 넣기' : '영상 바꾸기'}: ${q(x.name)}`); continue; }
      if (p.src !== x.src) out.push(`길이 자르기: ${q(x.name)} ${len(p)} → ${len(x)}`);
      else if ((p.start || 0) !== (x.start || 0) || (p.end || 0) !== (x.end || 0)) out.push(`재생 구간: ${q(x.name)} ${range(p)} → ${range(x)}`);
      if (!same(p.crop, x.crop)) out.push(x.crop ? `화면 자르기: ${q(x.name)}` : `화면 원래 크기로: ${q(x.name)}`);
      else if ((p.thumb || '') !== (x.thumb || '')) out.push(`썸네일 변경: ${q(x.name)}`);
    }
  }
  for (const o of a.cups) if (!b.cups.some(c => c.id === o.id)) out.push(`월드컵 삭제: ${q(o.title)}`);
  return out.length > 200 ? [...out.slice(0, 200), `그 밖에 ${out.length - 200}개`] : out;
}
if (typeof module !== 'undefined') module.exports = editChanges;
'use strict';
// 관리자 화면. 이 컴퓨터(local.js)와 온라인(online.js)이 함께 쓰고, 저장 방법만 API로 다름
function startAdmin(root, API) {
root.className = 'wrap admin';
root.innerHTML = `  <header><h1>월드컵 관리</h1><span id="status" role="status"></span><button class="main" id="saveNow" hidden>저장</button><a href="/" target="_blank" id="view">사이트 보기</a><button class="quiet" id="settings">설정</button></header>
  <label class="switch" id="auto" hidden><span>자동 저장<small></small></span><input type="checkbox" role="switch"></label>
  <label class="field" id="pick" hidden><span>월드컵</span><select id="cup"></select></label>
  <label class="field"><span>월드컵 제목</span><input id="title" maxlength="80"></label>
  <section class="add">
    <h2>클립 추가</h2>
    <label class="drop" id="drop"><input type="file" id="files" multiple accept="video/mp4,video/quicktime,video/webm,.mov,.m4v,image/jpeg,image/png,image/webp,image/gif"><b>파일 선택</b><span>영상이나 사진을 여기로 끌어다 놓아도 돼요</span></label>
    <div class="adds"><form id="byname"><input aria-label="클립 제목" placeholder="제목만 먼저 추가" maxlength="120"><button>제목 추가</button></form>
    <form id="yt"><input id="link" aria-label="유튜브 링크" placeholder="유튜브 링크 붙여넣기"><button>링크 추가</button></form></div>
    <p id="err" role="alert"></p>
  </section>
  <div class="count"><h2 id="count"></h2><div class="row"><a class="reports" target="_blank" rel="noopener" href="https://v4c-955b3.web.app/check">제보 확인</a><button class="quiet" id="logs">수정 기록</button></div></div>
  <ul id="list"></ul>
  <div id="undo" role="status" hidden><span></span><button>되돌리기</button></div>`;
const $ = (s, r = root) => r.querySelector(s);
let data, cup, open = null, player = null, preview = null; // open: 구간을 고치고 있는 클립
const fileUrl = API.url;
const clock = s => { s = Math.round((s || 0) * 10) / 10; const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${(Number.isInteger(r) ? String(r) : r.toFixed(1)).padStart(Number.isInteger(r) ? 2 : 4, '0')}`; };

// ---------- 저장: 고칠 때마다 자동으로 ----------
let timer, busy = false, dirty = false, stuck = false;
function status(t, bad) { $('#status').textContent = t; $('#status').classList.toggle('bad', !!bad); }
function save(wait = 400) {
  dirty = true; if (stuck) return;
  if (API.manual) { edited = Date.now(); API.draft(data); $('#saveNow').hidden = false; return unsaved(); }
  status('저장 중'); clearTimeout(timer); timer = setTimeout(flush, wait);
}
$('#saveNow').onclick = () => { clearTimeout(timer); status('저장 중'); flush(); };
// 온라인 자동 저장: 손을 멈추고 5초 뒤에 저장. 이 브라우저에만 기억됨
let auto = false, edited = 0, uploading = 0;
function unsaved(wait = 5000) {
  status(auto ? '잠시 뒤 자동으로 저장돼요' : '아직 저장하지 않았어요'); clearTimeout(timer);
  if (auto) timer = setTimeout(() => { if (!auto || !dirty || stuck) return; if (busy || uploading) return unsaved(2000); status('저장 중'); flush(true); }, wait);
}
// 저장하면서 페이지가 새로고침돼도 되는 때인지 (전체 공개 링크에서만 필요)
const idle = () => !open && !uploading && !document.querySelector('dialog') && !(root.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox])') && Date.now() - edited < 10000);
if (API.manual) {
  const box = $('#auto input'), show = () => { box.checked = auto; $('#auto small').textContent = auto ? '고치고 잠시 멈추면 저절로 저장해요' : '저장 버튼을 눌러야 저장해요'; };
  try { auto = localStorage.getItem('autoSave') === '1'; } catch {}
  box.onchange = () => { auto = box.checked; try { localStorage.setItem('autoSave', auto ? '1' : '0'); } catch {} show(); if (dirty && !stuck) unsaved(1000); };
  $('#auto').hidden = false; show();
}
async function flush(byAuto) {
  if (busy) return; // 끝나면 아래에서 다시 저장
  busy = true; dirty = false;
  try {
    data.rev = await API.save(data, byAuto ? idle : null); if (!dirty) { status('저장됨'); $('#saveNow').hidden = true; } else if (API.manual) API.draft(data);
  } catch (e) {
    if (e.later) { dirty = true; busy = false; unsaved(e.later); return status(e.message); }
    dirty = true; stuck = !!e.stuck; status(e instanceof TypeError ? '저장하지 못했어요. 서버가 켜져 있는지 확인하세요' : e.message, true); busy = false; return; }
  busy = false; if (dirty) API.manual ? unsaved() : flush();
}
addEventListener('beforeunload', e => { if (dirty || (busy && !API.manual)) e.preventDefault(); });

// ---------- 목록 ----------
const total = x => (x.end || x.dur || 0) - (x.start || 0);
function info(x) {
  const cut = x.crop ? ', 화면 자름' : '';
  if (x.type === 'none') return '아직 영상 없음';
  if (x.type === 'group') return `영상 ${x.parts.length}개, 각각 눌러서 재생`;
  if (x.type === 'image') return '사진' + cut;
  const kind = x.type === 'youtube' ? '유튜브' : '영상 파일';
  return `${kind}, ${clock(x.start)}부터 ${x.end ? clock(x.end) : '끝'}까지${total(x) > 0 ? ` (${Math.round(total(x) * 10) / 10}초)` : ''}${cut}`;
}
function closeEdit() { player?.destroy?.(); player = null; preview = null; open = null; }
function draw() {
  $('#title').value = cup.title;
  count();
  $('#list').innerHTML = cup.clips.map(x => `<li data-id="${esc(x.id)}">${lineOf(x)}</li>`).join('');
}
const clipOf = el => cup.clips.find(x => x.id === el.closest('li').dataset.id);
const row = x => $(`#list li[data-id="${CSS.escape(x.id)}"]`);
$('#title').oninput = e => { cup.title = e.target.value; save(); };
$('#list').oninput = e => { if (e.target.matches('.by')) { const x = clipOf(e.target), v = e.target.value.trim(); if (v) x.by = v; else delete x.by; return save(); } if (e.target.matches('.name')) { clipOf(e.target).name = e.target.value; const b = $('.blank', e.target.closest('li')); if (b) b.textContent = e.target.value; save(); } };
$('#list').onclick = e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const x = clipOf(b);
  if (b.dataset.do === 'del') return remove(x);
  if (b.dataset.do === 'edit') return edit(x);
};
let undoTimer;
function remove(x) {
  if (open === x) closeEdit();
  const from = cup, i = from.clips.indexOf(x);
  from.clips.splice(i, 1); row(x).remove(); count(); save(0);
  offerUndo(`‘${x.name || '제목 없는 클립'}’ 클립을 삭제했어요`, () => from.clips.splice(i, 0, x));
}
function offerUndo(text, back) {
  $('#undo span').textContent = text; $('#undo').hidden = false;
  clearTimeout(undoTimer); undoTimer = setTimeout(() => { $('#undo').hidden = true; }, 10000);
  $('#undo button').onclick = () => { back(); $('#undo').hidden = true; closeEdit(); draw(); save(0); };
}

// ---------- 영상 넣기, 바꾸기, 빼기 ----------
const label = x => x.type === 'none' ? '영상 넣기' : '편집';
const lineOf = x => `<div class="line">${pic(x, fileUrl)}
    <div><input class="name" aria-label="클립 제목" placeholder="클립 제목" maxlength="120" value="${esc(x.name)}"><input class="by" aria-label="출처" placeholder="출처 (이름이나 링크)" maxlength="300" value="${esc(x.by || '')}"><p>${info(x)}</p></div>
    <div class="acts"><button data-do="edit">${open === x ? '닫기' : label(x)}</button><button class="quiet" data-do="del">삭제</button></div></div>`;
function count() {
  const n = cup.clips.filter(x => x.type === 'none').length;
  $('#count').textContent = `클립 ${cup.clips.length}개${n ? `, 영상 없는 클립 ${n}개` : ''}`;
}
const mediaForm = x => `<div class="media${x.type === 'none' ? ' only' : ''}">${x.type === 'none' ? '' : '<h3>영상 바꾸기</h3>'}
    <label class="pickfile"><input type="file" accept="${$('#files').accept}"><span>영상이나 사진 파일 선택</span></label>
    ${API.youtube ? '<form><input aria-label="유튜브 링크" placeholder="유튜브 링크 붙여넣기"><button>링크 넣기</button></form>' : ''}
    ${x.type === 'none' ? '' : '<button data-out>영상 빼고 제목만 남기기</button>'}<p class="msg" role="alert"></p></div>`;
const FIELDS = ['type', 'src', 'thumb', 'crop', 'full', 'start', 'end', 'dur', 'parts'];
const swap = (x, m) => { for (const k of FIELDS) delete x[k]; Object.assign(x, m); };
function setMedia(x, m) {
  const old = Object.fromEntries(FIELDS.filter(k => k in x).map(k => [k, x[k]])), again = open === x;
  if (again) closeEdit();
  swap(x, m);
  const li = row(x);
  if (li) { $('.edit', li)?.remove(); $('.line', li).outerHTML = lineOf(x); if (again && x.type !== 'none') edit(x); }
  count(); save(0);
  if (old.type !== 'none') offerUndo(`‘${x.name || '제목 없는 클립'}’ 영상을 ${m.type === 'none' ? '뺐어요' : '바꿨어요'}`, () => swap(x, old));
}
async function fileMedia(f) {
  const { src, type } = await send(f, f.name.split('.').pop());
  if (type !== 'video') return { type, src };
  try { return { type, src, start: 0, end: 0, ...await probe(src) }; } catch { throw new Error('이 형식은 재생할 수 없어요'); }
}
const failText = e => e instanceof TypeError ? '올리지 못했어요. 서버가 켜져 있는지 확인하세요' : e.message;
function wireMedia(box, x) {
  const m = $('.media', box), bad = $('.msg', m), file = $('input[type=file]', m), text = $('.pickfile span', m), form = $('form', m), out = $('[data-out]', m);
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    bad.textContent = ''; text.textContent = '넣는 중'; file.disabled = true; uploading++;
    try { setMedia(x, await fileMedia(f)); } catch (e) { bad.textContent = failText(e); }
    uploading--; file.disabled = false; file.value = ''; text.textContent = '영상이나 사진 파일 선택';
  };
  if (form) form.onsubmit = e => {
    e.preventDefault(); const p = parseLink($('input', form).value.trim());
    if (!p) { bad.textContent = '유튜브 영상 링크를 확인해 주세요.'; return; }
    setMedia(x, { type: 'youtube', src: p.v, start: p.s, end: 0, dur: 0 });
  };
  if (out) out.onclick = () => setMedia(x, { type: 'none', src: '' });
}

// ---------- 자르기 ----------
function edit(x) {
  const was = open; if (was) { $('.edit', row(was))?.remove(); $('[data-do=edit]', row(was)).textContent = label(was); closeEdit(); }
  if (was === x) return;
  open = x; $('[data-do=edit]', row(x)).textContent = '닫기';
  const box = document.createElement('div'); box.className = 'edit';
  if (x.type === 'none' || x.type === 'group') { box.innerHTML = mediaForm(x); row(x).append(box); return wireMedia(box, x); }
  box.innerHTML = `<div><div class="screen"></div>
    <div class="trim" hidden><i class="keep"></i><i class="head"></i><input type="range" min="0" step="0.05" data-k="start" aria-label="시작 위치"><input type="range" min="0" step="0.05" data-k="end" aria-label="끝 위치"></div></div><div class="times">
    ${x.type === 'youtube' ? '' : `<h3>화면 크기</h3><button class="main" data-set="crop">화면 자르기</button>
    <div class="cropping" hidden><p class="hint">네모를 끌어서 남길 부분을 정하세요.</p><div class="two"><button data-set="bars">검은 여백 찾기</button><button data-set="wide">꽉 차게 맞추기</button></div><div class="two"><button class="main" data-set="cropok">적용</button><button data-set="cropno">취소</button></div></div>
    <button data-set="cropoff" ${x.crop ? '' : 'hidden'}>원래 크기로</button>`}
    ${x.type === 'image' ? '' : `<h3>길이</h3>
    <div><label><span>시작</span><input class="start" value="${clock(x.start)}"></label><button data-set="start">지금 위치로</button></div>
    <div><label><span>끝 (비우면 끝까지)</span><input class="end" value="${x.end ? clock(x.end) : ''}"></label><button data-set="end">지금 위치로</button></div>
    <button data-set="play">정한 구간 재생</button>`}
    ${x.type === 'video' ? (API.trim ? '<button data-set="cut">이 구간만 남기고 길이 자르기</button>' : '') + '<h3>썸네일</h3><button data-set="thumb">지금 장면을 썸네일로</button>' : ''}
    <p class="msg" role="alert"></p>${mediaForm(x)}</div>`;
  row(x).append(box); wireMedia(box, x);
  const msg = m => { $('.msg', box).textContent = m; };
  const now = () => x.type === 'video' ? player?.el.currentTime : player?.getCurrentTime?.();
  // 막대: 양쪽 손잡이를 끌어 구간을 정함
  const bar = $('.trim', box), hs = $('[data-k=start]', bar), he = $('[data-k=end]', bar);
  const paint = () => { const a = +hs.value / x.dur * 100, b = +he.value / x.dur * 100; $('.keep', bar).style.cssText = `left:${a}%;right:${100 - b}%`; };
  const sync = () => { if (!x.dur || x.type === 'image') return; bar.hidden = false; hs.max = he.max = x.dur; hs.value = x.start || 0; he.value = x.end || x.dur; paint(); };
  const seek = t => { preview = null; if (x.type === 'video') { player.el.pause(); player.el.currentTime = t; } else if (player?.seekTo) { player.pauseVideo(); player.seekTo(t, true); } };
  bar.oninput = e => {
    const k = e.target.dataset.k;
    if (k === 'start') hs.value = Math.min(+hs.value, +he.value - 0.1); else he.value = Math.max(+he.value, +hs.value + 0.1);
    $('.' + k, box).value = clock(+e.target.value); paint(); seek(+e.target.value);
  };
  bar.onchange = e => { const k = e.target.dataset.k, v = +e.target.value; apply(k, k === 'end' && v >= x.dur - 0.06 ? 0 : v); };
  const apply = (key, v) => {
    msg('');
    const s = key === 'start' ? v : x.start || 0, en = key === 'end' ? v : x.end || 0;
    let bad = '';
    if (v === null) bad = '시간은 1:05 처럼 적어주세요.';
    else if (x.dur && v > x.dur + 0.05) bad = `이 영상은 ${clock(x.dur)}까지예요.`;
    else if ((en && en <= s) || (!en && x.dur && s >= x.dur)) bad = '끝이 시작보다 뒤여야 해요.';
    if (bad) msg(bad); else { x[key] = Math.round(v * 100) / 100; $('.line p', row(x)).textContent = info(x); save(); }
    $('.start', box).value = clock(x.start); $('.end', box).value = x.end ? clock(x.end) : ''; sync();
  };
  if (x.type !== 'image') for (const k of ['start', 'end']) $('.' + k, box).onchange = e => apply(k, seconds(e.target.value));
  box.onclick = async e => {
    const k = e.target.dataset?.set; if (!k) return;
    if (k === 'thumb') {
      try { const f = await capture(player.el); if (x.crop) { x.full = f; x.thumb = await cropThumb(x); } else x.thumb = f; refresh(); msg(''); } catch { msg('썸네일을 만들지 못했어요.'); }
      return;
    }
    if (k === 'crop') { frame.start(); return cropping(true); }
    if (k === 'wide') return frame.wide();
    if (k === 'bars') return frame.bars() ? msg('') : msg('이 장면에서는 검은 여백을 찾지 못했어요. 밝은 장면으로 옮겨서 다시 눌러보세요.');
    if (k === 'cropno') { frame.show(x.crop); msg(''); return cropping(false); }
    if (k === 'cropok' || k === 'cropoff') {
      const c = k === 'cropok' ? frame.value() : null, old = { crop: x.crop, full: x.full, thumb: x.thumb };
      e.target.disabled = true; msg('');
      try {
        const full = x.full || x.thumb || x.src;
        if (c) { x.crop = c; x.full = full; x.thumb = await cropThumb(x); }
        else { x.thumb = x.type === 'image' ? '' : x.full || x.thumb; delete x.crop; delete x.full; }
        frame.show(x.crop); cropping(false); refresh();
      } catch { Object.assign(x, old); msg('화면을 자르지 못했어요.'); }
      e.target.disabled = false; return;
    }
    if (k === 'play') {
      const s = x.start || 0; preview = x.end || null;
      if (x.type === 'video') { player.el.currentTime = s; player.el.play(); } else if (player?.seekTo) { player.seekTo(s, true); player.playVideo(); }
      return;
    }
    if (k === 'cut') {
      const start = x.start || 0, end = x.end || x.dur;
      if (!start && !x.end) return msg('먼저 막대를 끌어 남길 구간을 정해주세요.');
      e.target.disabled = true; e.target.textContent = '자르는 중'; msg('');
      try {
        const j = await API.trim({ src: x.src, start, end });
        const old = { src: x.src, start: x.start, end: x.end, dur: x.dur };
        Object.assign(x, { src: j.src, start: 0, end: 0, dur: Math.round((end - start) * 100) / 100 });
        const again = open === x; if (again) { closeEdit(); draw(); edit(x); } else if (!open) draw();
        save(0); offerUndo(`‘${x.name || '제목 없는 클립'}’ 클립을 잘랐어요`, () => Object.assign(x, old));
      } catch (err) { msg(err instanceof TypeError ? '자르지 못했어요. 서버가 켜져 있는지 확인하세요.' : err.message); e.target.disabled = false; e.target.textContent = '이 구간만 남기고 길이 자르기'; }
      return;
    }
    const t = now(); if (t == null) return msg('영상을 먼저 불러와 주세요.');
    apply(k, t);
  };
  const screen = $('.screen', box); sync();
  const refresh = () => { $('img', row(x)).src = fileUrl(poster(x)); $('.line p', row(x)).textContent = info(x); save(0); };
  const cropping = on => { $('.cropping', box).hidden = !on; $('[data-set=crop]', box).hidden = on; $('[data-set=cropoff]', box).hidden = on || !x.crop; if (player.el.pause) { player.el.controls = !on; if (on) player.el.pause(); } };
  let frame;
  const learn = d => { if (d > 0 && Math.abs((x.dur || 0) - d) > 0.2) { x.dur = Math.round(d * 100) / 100; $('.line p', row(x)).textContent = info(x); save(); sync(); } sync(); };
  const watch = () => { if (open !== x || !box.isConnected) return; if (x.dur) $('.head', bar).style.left = `${Math.min(100, (now() || 0) / x.dur * 100)}%`; if (preview && now() >= preview) { preview = null; x.type === 'video' ? player.el.pause() : player.pauseVideo(); } requestAnimationFrame(watch); };
  if (x.type === 'image') {
    const im = document.createElement('img'); im.className = 'still'; im.src = fileUrl(x.src); im.alt = '';
    screen.append(im); player = { el: im }; im.onload = () => { if (open === x) { frame = cropFrame(screen, im); frame.show(x.crop); } };
  } else if (x.type === 'video') {
    const v = document.createElement('video'); Object.assign(v, { src: fileUrl(x.src), controls: true, playsInline: true, preload: 'auto' }); setSound({ el: v });
    v.onloadedmetadata = () => { learn(v.duration); v.currentTime = x.start || 0; frame = cropFrame(screen, v); frame.show(x.crop); };
    v.onerror = () => msg('재생할 수 없는 영상이에요.');
    screen.append(v); player = { el: v, destroy: () => { v.onerror = null; v.pause(); v.removeAttribute('src'); v.load(); } }; watch();
  } else {
    const slot = document.createElement('div'); screen.append(slot);
    ytApi().then(YT => {
      if (open !== x || !slot.isConnected) return;
      player = new YT.Player(slot, { videoId: x.src, width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, start: Math.floor(x.start || 0), origin: location.origin },
        events: { onReady: e => { setSound(e.target); learn(e.target.getDuration()); }, onStateChange: e => { if (e.data === 1) learn(e.target.getDuration()); }, onError: () => msg('다른 사이트에서 재생할 수 없는 영상이에요.') } });
      watch();
    }, () => msg('유튜브에 연결하지 못했어요.'));
  }
}

$('#settings').onclick = () => openSettings(() => player ? [player] : []);

// ---------- 수정 기록 ----------
$('#logs').onclick = async () => {
  if (document.querySelector('dialog')) return;
  const d = document.createElement('dialog'); d.className = 'log';
  d.innerHTML = `<h2>수정 기록</h2><p class="hint">불러오는 중</p><ol></ol><button data-close>닫기</button>`;
  d.querySelector('[data-close]').onclick = () => d.close(); d.onclick = e => { if (e.target === d) d.close(); }; d.onclose = () => d.remove();
  document.body.append(d); d.showModal();
  const note = d.querySelector('.hint');
  try {
    const list = await Promise.race([API.log(), new Promise((_, no) => setTimeout(no, 12000))]);
    note.textContent = list.length ? (API.manual ? '저장할 때마다 남아요.' : '이 컴퓨터 사이트에서 고친 내용이에요.') : '아직 기록이 없어요. 지금부터 저장하는 내용이 여기에 남아요.';
    d.querySelector('ol').innerHTML = list.map(x => `<li><p>${esc(new Date(x.at).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}, ${esc(x.who)}</p>${(Array.isArray(x.items) ? x.items : []).map(t => `<div>${esc(String(t))}</div>`).join('')}</li>`).join('');
  } catch { note.textContent = '기록을 불러오지 못했어요. 잠시 뒤에 다시 열어주세요.'; }
};

// ---------- 화면 자르기 ----------
const sizeOf = el => [el.videoWidth || el.naturalWidth, el.videoHeight || el.naturalHeight];
function cropFrame(screen, el) { // 영상 위에 끌 수 있는 네모를 올림
  const [W, H] = sizeOf(el), a = W / H, s = 16 / 9, area = document.createElement('div');
  area.className = 'area'; area.hidden = true;
  const w = a >= s ? 100 : a / s * 100, h = a >= s ? s / a * 100 : 100; // 영상이 실제로 보이는 자리
  area.style.cssText = `width:${w}%;height:${h}%;left:${(100 - w) / 2}%;top:${(100 - h) / 2}%`;
  area.innerHTML = `<div class="rect">${['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(k => `<i data-h="${k}"></i>`).join('')}</div>`;
  screen.append(area);
  const rect = area.firstChild; let c = { x: 0, y: 0, w: 1, h: 1 }, from = null;
  const paint = () => Object.assign(rect.style, { left: c.x * 100 + '%', top: c.y * 100 + '%', width: c.w * 100 + '%', height: c.h * 100 + '%' });
  rect.onpointerdown = e => { if (!area.classList.contains('on')) return; e.preventDefault(); rect.setPointerCapture(e.pointerId); from = { px: e.clientX, py: e.clientY, k: e.target.dataset.h || 'move', c: { ...c } }; };
  rect.onpointermove = e => {
    if (!from) return;
    const b = area.getBoundingClientRect(), dx = (e.clientX - from.px) / b.width, dy = (e.clientY - from.py) / b.height, o = from.c, lim = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), m = 0.08;
    let { x, y, w, h } = o; const k = from.k;
    if (k === 'move') { x = lim(o.x + dx, 0, 1 - w); y = lim(o.y + dy, 0, 1 - h); }
    else {
      if (k.includes('w')) { x = lim(o.x + dx, 0, o.x + o.w - m); w = o.x + o.w - x; }
      if (k.includes('e')) w = lim(o.w + dx, m, 1 - o.x);
      if (k.includes('n')) { y = lim(o.y + dy, 0, o.y + o.h - m); h = o.y + o.h - y; }
      if (k.includes('s')) h = lim(o.h + dy, m, 1 - o.y);
    }
    c = { x, y, w, h }; paint();
  };
  rect.onpointerup = rect.onpointercancel = () => { from = null; };
  return {
    start() { area.hidden = false; area.classList.add('on'); paint(); },
    show(v) { c = v ? { x: v.x, y: v.y, w: v.w, h: v.h } : { x: 0, y: 0, w: 1, h: 1 }; area.classList.remove('on'); area.hidden = !v; paint(); },
    value() { return c.w > 0.995 && c.h > 0.995 ? null : { ...c, a: W * c.w / (H * c.h) }; },
    wide() { // 네모 안에서 가장 큰 16:9로. 사이트에서 여백 없이 꽉 참
      const now = W * c.w / (H * c.h), w = now > s ? c.w * s / now : c.w, h = now > s ? c.h : c.h * now / s;
      c = { x: c.x + (c.w - w) / 2, y: c.y + (c.h - h) / 2, w, h }; paint();
    },
    bars() { // 지금 장면에서 가장자리의 검은 부분을 뺀 범위
      const cv = document.createElement('canvas'), n = cv.width = 480, m = cv.height = Math.round(480 / a), g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(el, 0, 0, n, m); const d = g.getImageData(0, 0, n, m).data;
      const lit = (x, y) => { const i = (y * n + x) * 4; return d[i] + d[i + 1] + d[i + 2] > 72; };
      const row = y => { let k = 0; for (let x = 0; x < n; x++) k += lit(x, y); return k > n * 0.02; }, col = x => { let k = 0; for (let y = 0; y < m; y++) k += lit(x, y); return k > m * 0.02; };
      let t = 0, b = m - 1, l = 0, r = n - 1;
      while (t < b && !row(t)) t++; while (b > t && !row(b)) b--; while (l < r && !col(l)) l++; while (r > l && !col(r)) r--;
      if ((t < 2 && b > m - 3 && l < 2 && r > n - 3) || b - t < m * 0.3 || r - l < n * 0.3) return false;
      if (t) t++; if (b < m - 1) b--; if (l) l++; if (r < n - 1) r--; // 경계에 남는 검은 줄 방지
      c = { x: l / n, y: t / m, w: (r + 1 - l) / n, h: (b + 1 - t) / m }; paint(); return true;
    },
  };
}
async function cropThumb(x) {
  const im = new Image(); im.src = fileUrl(x.full); await im.decode();
  return capture(im, x.crop);
}

// ---------- 추가 ----------
async function send(blob, ext) {
  return API.upload(blob, ext);
}
async function capture(el, c = { x: 0, y: 0, w: 1, h: 1 }) {
  const [W, H] = sizeOf(el), cv = document.createElement('canvas'), k = Math.min(1, 1600 / (W * c.w)); cv.width = Math.round(W * c.w * k); cv.height = Math.round(H * c.h * k);
  cv.getContext('2d').drawImage(el, W * c.x, H * c.y, W * c.w, H * c.h, 0, 0, cv.width, cv.height);
  return (await send(await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error()), 'image/jpeg', 0.88)), 'jpg')).src;
}
function probe(src) { // 길이와 첫 썸네일
  return new Promise((ok, no) => {
    const v = document.createElement('video'); Object.assign(v, { muted: true, preload: 'auto', playsInline: true });
    const t = setTimeout(() => no(new Error()), 15000), done = f => { clearTimeout(t); v.onerror = null; f(); };
    v.onloadeddata = () => { v.currentTime = v.duration * 0.3; };
    v.onseeked = async () => { let thumb = ''; try { thumb = await capture(v); } catch {} done(() => ok({ dur: Math.round(v.duration * 100) / 100, thumb })); };
    v.onerror = () => done(() => no(new Error())); v.src = fileUrl(src);
  });
}
const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function put(target, x) { target.clips.unshift(x); if (target === cup) { closeEdit(); draw(); } save(0); }
let queue = Promise.resolve();
function addFiles(files) {
  const target = cup; $('#err').textContent = '';
  for (const f of files) queue = queue.then(async () => {
    uploading++; $('.drop span').textContent = `${f.name} 넣는 중`;
    try {
      put(target, { id: uid(), name: f.name.replace(/\.[^.]+$/, ''), ...await fileMedia(f) });
    } catch (e) { $('#err').textContent += `${f.name}: ${failText(e)}. `; }
    uploading--; $('.drop span').textContent = '영상이나 사진을 여기로 끌어다 놓아도 돼요';
  });
}
$('#files').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
const drop = $('#drop');
for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); });
for (const t of ['dragleave', 'drop']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); });
drop.addEventListener('drop', e => addFiles([...e.dataTransfer.files]));
for (const t of ['dragover', 'drop']) addEventListener(t, e => e.preventDefault()); // 옆에 놓아도 페이지가 바뀌지 않게
$('#byname').onsubmit = e => {
  e.preventDefault(); const i = $('#byname input'), name = i.value.trim(); if (!name) return;
  i.value = ''; $('#err').textContent = ''; put(cup, { id: uid(), type: 'none', src: '', name });
};
$('#yt').onsubmit = async e => {
  e.preventDefault(); const target = cup, p = parseLink($('#link').value.trim());
  if (!p) { $('#err').textContent = '유튜브 영상 링크를 확인해 주세요.'; return; }
  $('#err').textContent = ''; $('#link').value = '';
  let name = '';
  try { const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + p.v)); if (r.ok) name = (await r.json()).title; } catch {}
  put(target, { id: uid(), type: 'youtube', src: p.v, name: name || '유튜브 영상', start: p.s, end: 0, dur: 0 });
};

if (!API.youtube) $('#yt').hidden = true;
const start = (d, unsaved) => {
  data = d; cup = d.cups[0];
  $('#pick').hidden = d.cups.length < 2;
  $('#cup').innerHTML = d.cups.map((c, i) => `<option value="${i}">${esc(c.title)}</option>`).join('');
  $('#cup').onchange = e => { closeEdit(); cup = data.cups[e.target.value]; draw(); };
  draw(); if (unsaved) save();
};
API.load().then(r => start(r.data, r.unsaved)).catch(() => status('목록을 불러오지 못했어요. 새로고침해 주세요', true));
return { stop: closeEdit, view: $('#view') };
}
