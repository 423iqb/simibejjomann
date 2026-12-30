'use strict';
// site/ 는 같은 와이파이에서 누구나 보고, admin/ 과 수정 기능은 로그인해야 열림.
// 비밀번호를 잊으면 admin-login.json 을 지우고 이 컴퓨터에서 새로 만들면 됨.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFile } = require('child_process');
const { pipeline } = require('stream/promises');
const PORT = +process.env.PORT || 4173, SITE = path.join(__dirname, 'site'), ADMIN = path.join(__dirname, 'admin');
const DATA = path.join(SITE, 'data.json'), MEDIA = path.join(SITE, 'media'), TRASH = path.join(__dirname, 'trash');
for (const d of [MEDIA, TRASH]) fs.mkdirSync(d, { recursive: true });
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const VIDEO = ['mp4', 'm4v', 'mov', 'webm'], IMAGE = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': MIME.json }); res.end(JSON.stringify(body)); };
const fail = (code, msg) => Object.assign(new Error(msg), { code });

function serve(req, res, root, rel) {
  const file = path.join(root, rel);
  let st; try { if (!file.startsWith(root + path.sep)) throw 0; st = fs.statSync(file); if (!st.isFile()) throw 0; } catch { return send(res, 404, { error: '없는 주소예요' }); }
  const head = { 'Content-Type': MIME[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  let start = 0, end = st.size - 1, code = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) { // 영상 중간부터 재생하려면 필요
    if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); } else start = Math.max(0, st.size - +m[2]);
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    code = 206; head['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  }
  head['Content-Length'] = end - start + 1;
  res.writeHead(code, head);
  if (req.method === 'HEAD' || !st.size) return res.end();
  fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

const num = x => Number.isFinite(+x) && +x > 0 ? Math.round(+x * 100) / 100 : 0;
const by = x => { const t = String(x.by || '').trim().slice(0, 300); return t ? { by: t } : {}; }; // 출처
const mediaPath = x => /^media\/[\w-]+\.\w+$/.test(x || '') ? x : '';
function clean(d) {
  if (!Array.isArray(d.cups) || !d.cups.length) throw fail(400, '저장할 내용이 올바르지 않아요');
  return d.cups.map(c => ({
    id: String(c.id), title: String(c.title).slice(0, 80),
    clips: c.clips.map(x => {
      if (x.type === 'none') return { id: String(x.id), type: 'none', src: '', name: String(x.name).slice(0, 120), ...by(x) }; // 아직 영상이 없는 클립
      if (x.type === 'group') { // 영상 두 개를 한 화면에서 각각 재생하는 클립
        const parts = clean({ cups: [{ id: '', title: '', clips: (Array.isArray(x.parts) ? x.parts : []).map(p => ({ ...p, id: '', name: '', type: 'video' })) }] })[0].clips.map(({ id, name, type, ...p }) => p);
        if (parts.length !== 2) throw fail(400, '올바르지 않은 클립이 있어요');
        return { id: String(x.id), type: 'group', src: '', name: String(x.name).slice(0, 120), ...by(x), ...(mediaPath(x.thumb) && { thumb: x.thumb }), parts };
      }
      const src = x.type === 'youtube' ? (/^[\w-]{11}$/.test(x.src) ? x.src : '') : mediaPath(x.src);
      if (!src || !['youtube', 'video', 'image'].includes(x.type)) throw fail(400, '올바르지 않은 클립이 있어요');
      const o = { id: String(x.id), type: x.type, src, name: String(x.name).slice(0, 120), ...by(x) };
      if (mediaPath(x.thumb)) o.thumb = x.thumb;
      const c = x.crop; // 화면에서 남길 부분 (전체를 1로 본 비율), a는 남긴 부분의 가로세로 비율
      if (c && x.type !== 'youtube') {
        const q = [c.x, c.y, c.w, c.h, c.a].map(n => Math.round(+n * 1e4) / 1e4);
        if (!q.every(Number.isFinite) || q[0] < 0 || q[1] < 0 || q[2] < 0.05 || q[3] < 0.05 || q[0] + q[2] > 1.001 || q[1] + q[3] > 1.001 || q[4] <= 0) throw fail(400, '화면 자르기 값이 올바르지 않아요');
        o.crop = { x: q[0], y: q[1], w: q[2], h: q[3], a: q[4] };
        if (mediaPath(x.full)) o.full = x.full; // 자르기 전 썸네일
      }
      return x.type === 'image' ? o : { ...o, start: num(x.start), end: num(x.end), dur: num(x.dur) };
    }),
  }));
}
// 목록에서 빠진 파일은 지우지 않고 trash/ 로 옮김. 되돌리면 다시 가져옴.
function tidy(cups) {
  const used = new Set(cups.flatMap(c => c.clips.flatMap(x => [x, ...(x.parts || [])]).flatMap(x => [x.type === 'youtube' ? '' : x.src, x.thumb, x.full])).filter(Boolean).map(p => path.basename(p)));
  for (const f of used) if (!fs.existsSync(path.join(MEDIA, f)) && fs.existsSync(path.join(TRASH, f))) fs.renameSync(path.join(TRASH, f), path.join(MEDIA, f));
  for (const f of fs.readdirSync(MEDIA)) if (!used.has(f) && !f.startsWith('.') && Date.now() - fs.statSync(path.join(MEDIA, f)).ctimeMs > 600000) fs.renameSync(path.join(MEDIA, f), path.join(TRASH, f));
}
// 수정 기록. 쉬지 않고 이어서 고친 내용(5초 안)만 한 줄로 합침. 로그인해야 볼 수 있음
const LOG = path.join(__dirname, 'edit-log.json'), changes = require('./admin/changes.js');
const readLog = () => { try { return JSON.parse(fs.readFileSync(LOG, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
let recent = null; // {id, base: 고치기 전 내용, last: 마지막으로 고친 때, local}
function writeLog(before, after, local) {
  const list = readLog(), now = Date.now();
  if (!recent || now - recent.last > 5000 || recent.local !== local) recent = { id: now.toString(36) + Math.random().toString(36).slice(2, 6), base: before, local };
  recent.last = now;
  const items = changes(recent.base, after), rest = list.filter(x => x.id !== recent.id);
  if (items.length) rest.push({ id: recent.id, at: now, local, items });
  if (!items.length && rest.length === list.length) return;
  fs.writeFileSync(LOG + '.tmp', JSON.stringify(rest.slice(-1000), null, 1)); fs.renameSync(LOG + '.tmp', LOG);
}
async function saveData(req, local) {
  let s = ''; req.setEncoding('utf8'); for await (const c of req) { s += c; if (s.length > 5e6) throw fail(413, '내용이 너무 커요'); }
  let d; try { d = JSON.parse(s); } catch { throw fail(400, '저장할 내용이 올바르지 않아요'); }
  const cups = clean(d), before = JSON.parse(fs.readFileSync(DATA, 'utf8')), rev = before.rev || 0;
  if (d.rev !== rev) throw fail(409, '다른 창에서 먼저 수정했어요. 새로고침한 뒤 다시 해주세요');
  fs.writeFileSync(DATA + '.tmp', JSON.stringify({ rev: rev + 1, cups }, null, 1)); fs.renameSync(DATA + '.tmp', DATA);
  tidy(cups);
  try { writeLog(before, { cups }, local); } catch (e) { console.error('수정 기록을 남기지 못함', e); }
  return { rev: rev + 1 };
}
const has = (file, tags) => { // 아이폰 영상(HEVC)인지 확인
  const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, n = Math.min(size, 4e6), a = Buffer.alloc(n), b = Buffer.alloc(n);
  fs.readSync(fd, a, 0, n, 0); fs.readSync(fd, b, 0, n, size - n); fs.closeSync(fd);
  return tags.some(t => a.includes(t) || b.includes(t));
};
async function upload(req, ext) {
  ext = String(ext).toLowerCase();
  if (![...VIDEO, ...IMAGE].includes(ext)) throw fail(415, 'mp4, mov, webm 영상이나 jpg, png, webp, gif 사진만 넣을 수 있어요');
  const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let name = `${id}.${ext}`;
  const file = path.join(MEDIA, name);
  try { await pipeline(req, fs.createWriteStream(file)); } catch (e) { fs.rmSync(file, { force: true }); throw e; }
  if (ext !== 'webm' && VIDEO.includes(ext)) {
    const hevc = has(file, ['hvc1', 'hev1']);
    if (hevc || ext === 'mov') { // 어느 기기에서나 재생되게 mp4로 바꿈 (맥 기본 도구)
      const out = `${id}-web.mp4`;
      const ok = await new Promise(r => execFile('/usr/bin/avconvert', ['-s', file, '-o', path.join(MEDIA, out), '-p', hevc ? 'Preset1920x1080' : 'PresetPassthrough', '--replace'], e => r(!e)));
      if (ok) { fs.rmSync(file); name = out; }
    }
  }
  return { src: 'media/' + name, type: IMAGE.includes(ext) ? 'image' : 'video' };
}

// start~end 만 남긴 새 파일을 만듦. 다시 압축하지 않아 화질이 그대로이고, 원본 파일은 건드리지 않음
async function trim(req) {
  let t = ''; for await (const c of req) { t += c; if (t.length > 1000) throw fail(413, '내용이 너무 커요'); }
  let d; try { d = JSON.parse(t); } catch { throw fail(400, '자를 구간이 올바르지 않아요'); }
  const from = path.join(SITE, mediaPath(d.src) || 'none'), start = num(d.start), len = Math.round((num(d.end) - start) * 100) / 100;
  if (!mediaPath(d.src) || !fs.existsSync(from) || len < 0.1) throw fail(400, '자를 구간이 올바르지 않아요');
  if (/\.webm$/i.test(from)) throw fail(415, 'webm 영상은 파일을 자를 수 없어요. 정한 구간만 재생되는 건 그대로 돼요');
  const name = `cut-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.mp4`, out = path.join(MEDIA, name);
  const ok = await new Promise(done => execFile('/usr/bin/avconvert', ['-s', from, '-o', out, '-p', 'PresetPassthrough', '--start', String(start), '--duration', String(len)], e => done(!e)));
  if (!ok || !fs.existsSync(out)) { fs.rmSync(out, { force: true }); throw fail(500, '영상을 자르지 못했어요'); }
  return { src: 'media/' + name };
}

// ---------- 로그인 ----------
const AUTH = path.join(__dirname, 'admin-login.json'); // 비밀번호는 되돌릴 수 없는 형태로만 저장
let auth = null; try { auth = JSON.parse(fs.readFileSync(AUTH, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
const saveAuth = () => { fs.writeFileSync(AUTH + '.tmp', JSON.stringify(auth), { mode: 0o600 }); fs.renameSync(AUTH + '.tmp', AUTH); };
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, Buffer.from(salt, 'hex'), 64, (e, k) => e ? no(e) : ok(k)));
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const DAYS = 30, tokenOf = req => (/(?:^|;\s*)wc_admin=([\w-]+)/.exec(req.headers.cookie || '') || [])[1];
const isAdmin = req => { const t = tokenOf(req); return !!(auth && t && auth.sessions[sha(t)] > Date.now()); };
const cookie = (t, age) => `wc_admin=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}`;
function newSession(res) {
  const t = crypto.randomBytes(32).toString('base64url');
  for (const k in auth.sessions) if (auth.sessions[k] < Date.now()) delete auth.sessions[k];
  auth.sessions[sha(t)] = Date.now() + DAYS * 864e5; saveAuth();
  res.setHeader('Set-Cookie', cookie(t, DAYS * 86400));
}
async function password(req) {
  let t = ''; for await (const c of req) { t += c; if (t.length > 2000) throw fail(413, '내용이 너무 길어요'); }
  let p; try { p = JSON.parse(t).password; } catch {} if (typeof p !== 'string') throw fail(400, '비밀번호를 입력해 주세요'); return p;
}
let tries = []; // 틀린 시도. 1분에 5번까지
async function login(req, res) {
  const pw = await password(req);
  if (!auth) throw fail(409, '컴퓨터에서 먼저 비밀번호를 만들어 주세요');
  tries = tries.filter(t => Date.now() - t < 60000);
  if (tries.length >= 5) throw fail(429, '여러 번 틀렸어요. 1분 뒤에 다시 해주세요');
  const mark = Date.now() + Math.random() / 1000; tries.push(mark);
  if (!crypto.timingSafeEqual(await scrypt(pw, auth.salt), Buffer.from(auth.hash, 'hex'))) throw fail(401, '비밀번호가 맞지 않아요');
  tries = tries.filter(t => t !== mark); newSession(res); return { ok: true };
}
async function setup(req, res, local) {
  const pw = await password(req);
  if (!local) throw fail(403, '비밀번호는 이 컴퓨터에서만 만들 수 있어요');
  if (pw.length < 8) throw fail(400, '비밀번호는 8자 이상으로 해주세요');
  const salt = crypto.randomBytes(16).toString('hex'), hash = (await scrypt(pw, salt)).toString('hex');
  if (auth) throw fail(409, '비밀번호가 이미 있어요');
  auth = { salt, hash, sessions: {} }; newSession(res); return { ok: true };
}

http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || '', local = ['127.0.0.1', '::ffff:127.0.0.1', '::1'].includes(req.socket.remoteAddress);
    if (local && ![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(host)) throw fail(403, '이 주소로는 열 수 없어요');
    const u = new URL(req.url, 'http://x'), p = path.posix.normalize(decodeURIComponent(u.pathname));
    const admin = isAdmin(req) || (local && !auth); // 비밀번호를 만들기 전에는 이 컴퓨터에서만 그냥 열림
    if (req.method === 'PUT' || req.method === 'POST') {
      if (req.headers.origin !== 'http://' + host) throw fail(403, '이 사이트에서만 수정할 수 있어요');
      const at = req.method + ' ' + p;
      if (at === 'POST /api/login') return send(res, 200, await login(req, res));
      if (at === 'POST /api/setup') return send(res, 200, await setup(req, res, local));
      if (!admin) throw fail(401, '로그인이 필요해요. 설정에서 다시 로그인해 주세요');
      if (at === 'POST /api/logout') { const t = tokenOf(req); if (auth && t) { delete auth.sessions[sha(t)]; saveAuth(); } res.setHeader('Set-Cookie', cookie('', 0)); return send(res, 200, { ok: true }); }
      if (at === 'PUT /api/data') return send(res, 200, await saveData(req, local));
      if (at === 'POST /api/upload') return send(res, 200, await upload(req, u.searchParams.get('ext')));
      if (at === 'POST /api/trim') return send(res, 200, await trim(req));
      throw fail(404, '없는 주소예요');
    }
    if (!['GET', 'HEAD'].includes(req.method)) throw fail(405, '할 수 없는 요청이에요');
    if (p === '/api/session') { res.setHeader('Cache-Control', 'no-store'); return send(res, 200, { set: !!auth, admin, local }); }
    if (p === '/api/log') { if (!admin) throw fail(401, '로그인이 필요해요'); res.setHeader('Cache-Control', 'no-store'); return send(res, 200, readLog().reverse().slice(0, 200)); }
    if (p === '/admin' || p.startsWith('/admin/')) {
      if (!admin) { res.writeHead(302, { Location: '/#login', 'Cache-Control': 'no-store' }); return res.end(); }
      if (p === '/admin') { res.writeHead(302, { Location: '/admin/', 'Cache-Control': 'no-store' }); return res.end(); }
      return serve(req, res, ADMIN, p.slice(7) || 'index.html');
    }
    // 방금 삭제한 클립을 되돌릴 때 썸네일이 깨지지 않게
    if (admin && mediaPath(p.slice(1)) && !fs.existsSync(path.join(SITE, p))) return serve(req, res, TRASH, path.basename(p));
    serve(req, res, SITE, p === '/' ? 'index.html' : p.slice(1));
  } catch (e) { const known = e.code >= 400 && e.code < 600; if (!res.headersSent) send(res, known ? e.code : 500, { error: known ? e.message : '서버에서 문제가 생겼어요' }); if (!known) console.error(e); }
}).listen(PORT, '0.0.0.0', () => console.log(`사이트 http://localhost:${PORT}  관리자 http://localhost:${PORT}/admin/`));
