const $ = s => document.querySelector(s), form = $('form'), bad = $('.bad'), send = $('form .main');
let busy = false;
form.onsubmit = async e => {
  e.preventDefault(); if (busy) return;
  const v = k => form.elements[k].value.trim(); bad.textContent = '';
  if (!v('text')) { bad.textContent = '문의 내용을 적어주세요.'; return; }
  busy = true; send.disabled = true; send.textContent = '보내는 중';
  try {
    const { store } = await import('./store.js');
    await store.ask({ text: v('text'), from: v('from'), reply: '' }); // reply: 예전에 있던 답장 받을 곳 칸. 저장 규칙에 남아 있어 빈칸으로 보냄
    form.reset(); form.hidden = true; $('#done').hidden = false; $('#done').focus();
  } catch (err) {
    bad.textContent = err?.code === 'resource-exhausted' ? '오늘은 받을 수 있는 양이 다 찼어요. 내일 다시 보내주세요.' : '보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.';
  }
  busy = false; send.disabled = false; send.textContent = '문의 보내기';
};
$('#more').onclick = () => { $('#done').hidden = true; form.hidden = false; form.elements.text.focus(); };
