# online/ 과 extra/ 로 깃허브 사이트(docs/)를 만듦. 온라인 내용을 online/ 에 받아온 뒤 다시 실행하면 됨
import json, os, re, shutil
os.chdir(os.path.dirname(os.path.abspath(__file__)))
URL = 'https://423iqb.github.io/simibejjomann/'
extra = {f.rsplit('.', 1)[0]: f for f in os.listdir('extra')}
html = open('online/index.html', encoding='utf-8').read()
html = re.sub(r'/_blob/([0-9a-f]+)', lambda m: 'media/' + extra[m[1]], html)  # 빠진 파일이 있으면 여기서 멈춤
used = set(re.findall(r'"(?:src|thumb)":"media/([^"]+)"', html))
for old, new in [('<title>영상 월드컵</title>', '<title>돌벌 월드컵</title>'), ('<link rel="stylesheet" href="admin.css">\n', ''),
                 ('<main id="admin" hidden></main>\n', ''), ('<script src="admin.js"></script>\n', ''),
                 ('<script src="online.js"></script>\n', ''), ('<script src="common.js"></script>', '<script src="common.js"></script>\n<script>window.onlineAccount = () => {};</script>')]:
    assert html.count(old) == 1, old
    html = html.replace(old, new)
html = re.sub(r'<meta name="claude:search".*\n', '', html)
app = open('online/app.js', encoding='utf-8').read()
app, n = re.subn(r"const LINK = '[^']*'", f"const LINK = '{URL}'", app); assert n == 1
shutil.rmtree('docs', ignore_errors=True); os.makedirs('docs/media')
open('docs/index.html', 'w', encoding='utf-8').write(html); open('docs/app.js', 'w', encoding='utf-8').write(app)
for f in ('common.js', 'style.css'): shutil.copy('online/' + f, 'docs/')
open('docs/.nojekyll', 'w').close()
for f in used: os.link(f'extra/{f}' if f in extra.values() else f'online/media/{f}', 'docs/media/' + f)
clips = json.loads(re.search(r'id="wc-data">(.*?)</script>', html)[1])['cups'][0]['clips']
print('클립', len(clips), '파일', len(used), round(sum(os.path.getsize('docs/media/' + f) for f in used) / 1e6), 'MB')
