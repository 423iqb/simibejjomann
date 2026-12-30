'use strict';
// 이 컴퓨터의 server.js 에 저장
const ask = async (url, opt) => { const r = await fetch(url, opt), j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { stuck: r.status === 409 }); return j; };
startAdmin(document.getElementById('admin'), {
  youtube: true,
  url: s => s.startsWith('media/') ? '/' + s : s,
  load: async () => ({ data: await ask('/data.json', { cache: 'no-store' }) }),
  save: async d => (await ask('/api/data', { method: 'PUT', body: JSON.stringify(d) })).rev,
  upload: (blob, ext) => ask('/api/upload?ext=' + encodeURIComponent(ext), { method: 'POST', body: blob }),
  log: async () => (await ask('/api/log', { cache: 'no-store' })).map(x => ({ ...x, who: x.local ? '이 컴퓨터' : '다른 기기 (로그인)' })),
  trim: t => ask('/api/trim', { method: 'POST', body: JSON.stringify(t) }),
});
