const MAX = 30 * 1024 * 1024, PART = 900 * 1024;
const TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const $ = s => document.querySelector(s), form = $('form'), bad = $('.bad'), bar = $('progress'), pick = $('.pick'), input = $('.pick input'), send = $('form .main');
let file = null, busy = false, job = null; // job: 끊겼을 때 이어서 올리려고 기억함
const typeOf = f => TYPES[f.name.split('.').pop().toLowerCase()];
const mb = n => n < 1048576 ? '1MB 미만' : `${(n / 1048576).toFixed(1)}MB`;
function choose(f) {
  if (!f || busy) return; bad.textContent = '';
  const no = !typeOf(f) ? 'mp4, mov, webm 영상이나 jpg, png, webp, gif 사진만 올릴 수 있어요.' : f.size > MAX ? `이 파일은 ${mb(f.size)}예요. 30MB까지 올릴 수 있으니 짧게 자르거나 링크로 알려주세요.` : !f.size ? '빈 파일이에요.' : '';
  if (no) { bad.textContent = no; return; }
  file = f; $('.pick b').textContent = '다른 파일 선택'; $('.pick span').textContent = `${f.name} (${mb(f.size)})`;
}
input.onchange = () => { choose(input.files[0]); input.value = ''; };
for (const t of ['dragover', 'drop']) addEventListener(t, e => e.preventDefault());
pick.ondragover = () => pick.classList.add('over'); pick.ondragleave = () => pick.classList.remove('over');
pick.ondrop = e => { pick.classList.remove('over'); choose(e.dataTransfer.files[0]); };
addEventListener('beforeunload', e => { if (busy) e.preventDefault(); });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function putPart(store, id, n, bytes) {
  for (let k = 0; ; k++) {
    try { return await store.put(id, n, bytes); }
    catch (e) {
      if (k && e?.code === 'permission-denied') return; // 앞의 시도가 사실은 들어간 경우
      if (k > 2 || ['permission-denied', 'resource-exhausted'].includes(e?.code)) throw e;
      await wait(1000 * 2 ** k);
    }
  }
}
form.onsubmit = async e => {
  e.preventDefault(); if (busy) return;
  const v = k => form.elements[k].value.trim(); bad.textContent = '';
  if (!v('title')) { bad.textContent = '클립 제목이나 설명을 적어주세요.'; return; }
  if (!file && !v('link')) { bad.textContent = '영상 파일을 고르거나 링크를 적어주세요.'; return; }
  busy = true; send.disabled = true; send.textContent = '올리는 중'; bar.hidden = false; bar.value = 0;
  try {
    const { store } = await import('./store.js'), n = file ? Math.ceil(file.size / PART) : 0;
    const row = { title: v('title'), from: v('from'), link: v('link'), file: file ? file.name.slice(-120) : '', type: file ? typeOf(file) : '', size: file?.size || 0, parts: n };
    const key = JSON.stringify([row, file?.lastModified]);
    if (job?.key !== key || Date.now() - job.at > 3000000) job = { key, at: Date.now(), id: await store.create(row), done: new Set() };
    const left = [...Array(n).keys()].filter(i => !job.done.has(i)), j = job;
    const show = () => { bar.value = n ? j.done.size / n : 1; }; show();
    await Promise.all([0, 1, 2].map(async () => { for (let i; (i = left.shift()) !== undefined;) { await putPart(store, j.id, i, new Uint8Array(await file.slice(i * PART, (i + 1) * PART).arrayBuffer())); j.done.add(i); show(); } }));
    job = null; file = null; form.reset(); $('.pick b').textContent = '영상이나 사진 선택'; $('.pick span').textContent = '파일 하나, 30MB까지';
    form.hidden = true; $('#done').hidden = false; $('#done').focus();
  } catch (err) {
    bad.textContent = err?.code === 'resource-exhausted' ? '오늘은 받을 수 있는 양이 다 찼어요. 내일 다시 제보해 주세요.' : '올리지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.';
  }
  busy = false; send.disabled = false; send.textContent = '제보하기'; bar.hidden = true;
};
$('#more').onclick = () => { $('#done').hidden = true; form.hidden = false; form.elements.title.focus(); };
