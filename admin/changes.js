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
