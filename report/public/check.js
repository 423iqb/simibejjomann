// 받은 제보를 보고, 내려받고, 지우는 페이지. 규칙(firestore.rules)에 적힌 계정만 볼 수 있음
const $ = (s, r = document) => r.querySelector(s), note = $('#note'), list = $('ul');
const mb = n => n < 1048576 ? '1MB 미만' : `${(n / 1048576).toFixed(1)}MB`;
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
let store, count = 0;
const say = () => { note.textContent = count ? `제보 ${count}개. 마음에 드는 클립은 내려받아서 관리자 페이지에 넣으면 돼요.` : '아직 들어온 제보가 없어요.'; };
async function load(r, tell) { // 조각을 모아 파일로 만듦
  const out = Array(r.parts), left = [...out.keys()]; let n = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { for (let i; (i = left.shift()) !== undefined;) { out[i] = await store.get(r.id, i); if (!out[i]) throw new Error('cut'); tell(++n / r.parts); } }));
  return new Blob(out, { type: r.type });
}
function linkText(p, t) { // 링크 칸에 적힌 글에서 https 주소만 누를 수 있게
  for (const s of t.split(/(https?:\/\/[^\s<>"']+)/)) { if (/^https?:\/\//.test(s)) { const a = el('a', s); a.href = s; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.append(a); } else p.append(s); }
}
function item(r) {
  const li = el('li'), msg = el('p', '', 'bad'), row = el('div', '', 'row'), view = el('div', '', 'view'); msg.setAttribute('role', 'alert'); let blob = null, url = '';
  li.append(el('h2', r.title), el('p', [new Date(r.at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }), r.from, r.parts ? `${r.type.startsWith('video') ? '영상' : '사진'} ${mb(r.size)}` : ''].filter(Boolean).join(', '), 'hint'));
  if (r.link) { const p = el('p', '', 'hint'); linkText(p, r.link); li.append(p); }
  const open = async (b, use) => {
    const was = b.textContent; b.disabled = true; msg.textContent = '';
    try { blob ??= await load(r, k => { b.textContent = `불러오는 중 ${Math.round(k * 100)}%`; }); url ||= URL.createObjectURL(blob); use(); }
    catch (e) { msg.textContent = e.message === 'cut' ? '올리다가 중간에 끊긴 제보라 볼 수 없어요.' : e?.code === 'resource-exhausted' ? '오늘 볼 수 있는 양을 다 썼어요. 내일 다시 열어주세요.' : '불러오지 못했어요. 다시 눌러주세요.'; }
    b.disabled = false; b.textContent = was;
  };
  if (r.parts) {
    const see = el('button', '보기', 'main'), down = el('button', '내려받기');
    see.onclick = () => open(see, () => {
      const m = el(r.type.startsWith('video') ? 'video' : 'img'); if (m.tagName === 'VIDEO') { m.controls = true; m.playsInline = true; m.onerror = () => { msg.textContent = '이 브라우저에서는 재생할 수 없는 영상이에요. 내려받아서 확인해 주세요.'; }; } else m.alt = r.title;
      m.src = url; view.replaceChildren(m); see.hidden = true;
    });
    down.onclick = () => open(down, () => { const a = el('a'); a.href = url; a.download = r.title.replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 60) + '.' + ({ 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[r.type] || 'bin'); a.click(); });
    row.append(see, down);
  }
  const del = el('button', '지우기', 'quiet'); let sure = 0;
  del.onclick = async () => {
    if (!sure) { del.textContent = '정말 지울까요?'; sure = setTimeout(() => { sure = 0; del.textContent = '지우기'; }, 4000); return; }
    clearTimeout(sure); sure = 0; del.disabled = true; del.textContent = '지우는 중';
    try { await store.remove(r); if (url) URL.revokeObjectURL(url); li.remove(); count--; say(); } catch { msg.textContent = '지우지 못했어요. 다시 눌러주세요.'; del.disabled = false; del.textContent = '지우기'; }
  };
  row.append(del); li.append(row, msg, view); return li;
}
async function start() {
  list.replaceChildren(); $('#in').hidden = $('#out').hidden = true;
  try {
    store ??= (await import('./store.js')).store;
    const me = await store.user();
    if (!me) { note.textContent = '주인 계정으로 로그인하면 제보를 볼 수 있어요.'; $('#in').hidden = false; return; }
    $('#out').hidden = false; note.textContent = '불러오는 중';
    const all = await store.list(); count = all.length; list.append(...all.map(item)); say();
  } catch (e) { note.textContent = e?.code === 'permission-denied' ? '이 계정으로는 제보를 볼 수 없어요. 로그아웃하고 주인 계정으로 로그인해 주세요.' : '불러오지 못했어요. 새로고침해 주세요.'; }
}
$('#in').onclick = async () => { try { await store.signIn(); start(); } catch { note.textContent = '로그인하지 못했어요. 다시 눌러주세요.'; } };
$('#out').onclick = async () => { await store.signOut(); start(); };
start();
