'use strict';
// 온라인 링크용 관리자. 비밀번호 대신 Claude 계정으로 열었을 때 주인(과 편집자)만 들어갈 수 있음
const PAGE = "<!DOCTYPE html>\n<html lang=\"ko\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<meta name=\"referrer\" content=\"strict-origin-when-cross-origin\">\n<meta name=\"robots\" content=\"noindex,nofollow\">\n<title>영상 월드컵</title>\n<meta name=\"claude:search\" content=\"짧은 영상과 사진 두 개 중 마음에 드는 쪽을 골라 우승을 가리는 이상형 월드컵 방식의 게임. 결승까지 고르면 우승 클립이 나오고 트위터에 공유할 수 있다. Video clip bracket, pick your favorite, tournament vote.\">\n<link rel=\"icon\" href=\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 2 2'><path fill='%23111' d='M0 0h1v2H0z'/><path fill='%23bbb' d='M1 0h1v2H1z'/></svg>\">\n<link rel=\"stylesheet\" href=\"https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css\">\n<link rel=\"stylesheet\" href=\"style.css\">\n<link rel=\"stylesheet\" href=\"admin.css\">\n</head>\n<body>\n<main id=\"app\"></main>\n<main id=\"admin\" hidden></main>\n<script type=\"application/json\" id=\"wc-data\">%DATA%<\/script>\n<script src=\"common.js\"><\/script>\n<script src=\"app.js\"><\/script>\n<script src=\"admin.js\"><\/script>\n<script src=\"online.js\"><\/script>\n</body>\n</html>\n";
const pageWith = d => PAGE.replace('%DATA%', () => JSON.stringify(d).replace(/</g, '\\u003c'));
let live = JSON.parse(document.getElementById('wc-data').textContent), panel = null;
const use = n => window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
let editing; const canEdit = () => editing ??= use('user').then(async u => u ? !!(await u.canEdit()) : false).catch(() => false);
window.onlineAdmin = canEdit; // 첫 화면의 '엔딩 바로 보기' 버튼에서 씀
const store = { get() { try { return JSON.parse(sessionStorage.getItem('wc-draft')); } catch { return null; } }, set(d) { try { sessionStorage.setItem('wc-draft', JSON.stringify(d)); } catch {} }, clear() { try { sessionStorage.removeItem('wc-draft'); } catch {} } };
const TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const say = e => Object.assign(new Error({
  conflict: '다른 곳에서 먼저 저장했어요. 새로고침해 주세요', not_writer: '수정할 수 있는 계정이 아니에요', not_granted: '수정할 수 있는 계정이 아니에요',
  too_large: '파일이 너무 커요', rate_limited: '너무 자주 저장했어요. 잠시 뒤에 다시 해주세요', quota_or_state: '저장 공간이 가득 찼어요', unsupported_type: '넣을 수 없는 형식이에요',
}[e?.code] || `온라인에 저장하지 못했어요 (${e?.code || '알 수 없는 문제'})`), { stuck: e?.code === 'conflict' });
// 수정 기록. 주인과 편집자만 읽을 수 있는 곳(db의 log)에 저장함.
// 저장하면 페이지가 새로고침될 수 있어서, 먼저 이 브라우저에 적어 두고 저장이 된 걸 확인한 뒤 올림
const waiting = { get() { try { return JSON.parse(localStorage.getItem('wc-log')) || []; } catch { return []; } }, set(l) { try { localStorage.setItem('wc-log', JSON.stringify(l)); } catch {} } };
const patchLog = (id, f) => waiting.set(waiting.get().map(x => x.id === id ? f(x) : x).filter(Boolean));
let sending = null;
const sendLog = () => sending ??= (async () => {
  const db = waiting.get().length ? await use('db') : null; if (!db) return;
  for (const { ok, ...x } of waiting.get()) {
    if (ok || x.save === live.save) { try { const { save, ...row } = x; await db.doc('log/' + x.id).set(row); patchLog(x.id, y => y.save === save ? null : y); } catch {} }
    else if (Date.now() - x.at > 3600000) patchLog(x.id, () => null); // 저장되지 않은 수정
  }
})().finally(() => { sending = null; });
const session = { get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let reloads = false; // 전체 공개 링크에서는 저장할 때 페이지가 새로고침됨
const onlineApi = {
  async log() {
    await sendLog();
    const [db, u] = await Promise.all([use('db'), use('user')]); if (!db) throw new Error();
    const me = await u?.id(), mine = await u?.isOwner(), s = await db.collection('log').orderBy('at', 'desc').limit(200).get();
    return s.docs.map(x => x.data()).map(x => ({ ...x, who: (x.by ? x.by === me : x.owner && mine) ? '나' : x.owner ? '주인' : '편집자' }));
  },
  manual: true, youtube: false, trim: null,
  url: s => s, draft: d => store.set(d),
  async load() {
    const d = store.get(); // 저장하지 않고 닫힌 내용
    if (d && d.rev === live.rev) return { data: d, unsaved: true };
    store.clear(); return { data: structuredClone(live) };
  },
  async save(d, idle) { // idle: 자동 저장일 때만 있음
    const later = (ms, t) => Object.assign(new Error(t), { later: ms });
    if (idle && reloads && !idle()) throw later(3000, '하던 걸 마치면 자동으로 저장돼요');
    const a = await use('artifact'); if (!a) throw say({ code: 'not_granted' });
    const save = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), next = structuredClone({ ...d, rev: d.rev + 1, save }), html = pageWith(next);
    const items = editChanges(live, next), u = await use('user');
    if (items.length) waiting.set([...waiting.get(), { id: save, save, at: Date.now(), by: await u?.id() || '', owner: !!(await u?.isOwner()), items }]);
    try {
      try { await a.publish({ 'index.html': html }); }
      catch (e) { if (e?.code !== 'capability_disabled') throw e; reloads = true; if (idle && !idle()) throw later(3000, '하던 걸 마치면 자동으로 저장돼요');
        store.clear(); session.set('wc-back', scrollY); await a.publish(html); } // 전체 공개일 때는 이 방식만 됨
    } catch (e) {
      if (e?.code !== 'upstream_error') patchLog(save, () => null);
      session.set('wc-back', null); store.set(d);
      if (e.later) throw e;
      if (idle && ['rate_limited', 'upstream_error'].includes(e?.code)) throw later(30000, '저장이 늦어지고 있어요. 곧 다시 해볼게요');
      throw say(e);
    }
    live = next; store.clear();
    patchLog(save, x => ({ ...x, ok: true })); Promise.resolve(sending).then(sendLog); return next.rev;
  },
  async upload(blob, ext) {
    const type = TYPES[String(ext).toLowerCase()];
    if (!type) throw new Error('mp4, webm 영상이나 jpg, png, webp, gif 사진만 넣을 수 있어요');
    if (blob.size > 32 * 1024 * 1024) throw new Error('파일 하나는 32MB까지 넣을 수 있어요');
    const a = await use('assets'); if (!a) throw say({ code: 'not_granted' });
    try { return { src: '/_blob/' + (await a.upload(blob, { type })).id, type: type.startsWith('video') ? 'video' : 'image' }; } catch (e) { throw say(e); }
  },
};
async function route() {
  const site = document.getElementById('app'), admin = document.getElementById('admin'), on = location.hash === '#admin' && await canEdit();
  if (on === !admin.hidden) return;
  site.hidden = on; admin.hidden = !on;
  if (!on) { panel?.stop(); return showSite(live); }
  clearPlayers(); onKey = null;
  if (!panel) { panel = startAdmin(admin, onlineApi); panel.view.removeAttribute('target'); panel.view.href = '#site'; }
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
const back = session.get('wc-back'); session.set('wc-back', null); // 저장하면서 새로고침됐으면 보던 자리로
window.onlineAccount = async box => {
  const inAdmin = !document.getElementById('admin').hidden;
  box.innerHTML = '<h3>관리자</h3><p class="hint">주인 계정으로 Claude에 로그인한 뒤 이 링크를 열면 여기에 관리자 페이지 버튼이 나와요.</p>';
  if (!(await canEdit())) return;
  box.innerHTML = `<h3>관리자</h3><div class="row"><button>${inAdmin ? '사이트로 돌아가기' : '관리자 페이지'}</button></div>`;
  box.querySelector('button').onclick = () => { box.closest('dialog').close(); location.hash = inAdmin ? 'site' : 'admin'; };
};
if (back != null && location.hash !== '#admin') history.replaceState(null, '', '#admin');
route().then(() => { if (back != null) setTimeout(() => scrollTo(0, back), 300); });
if (waiting.get().length) canEdit().then(y => y && sendLog());
