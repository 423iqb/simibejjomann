# online/ 과 extra/ 로 깃허브 사이트(docs/)를 만듦. 온라인 내용을 online/ 에 받아온 뒤 다시 실행하면 됨
import html as H, json, os, re, shutil
from PIL import Image, ImageOps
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

# 트위터에 공유할 때 우승 클립 사진이 보이는 페이지(docs/s/클립id). 누르면 바로 월드컵으로 넘어감
os.makedirs('docs/s')
def page(path, title, img):
    t = H.escape(title); d = '돌벌 월드컵 하러 가기'; i = f'{URL}s/{img}.jpg'
    open(path, 'w', encoding='utf-8').write(f'''<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{t}</title>
<meta name="robots" content="noindex,nofollow">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}">
<meta name="twitter:image" content="{i}">
<meta property="og:type" content="website">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:image" content="{i}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;font-family:sans-serif}}a{{padding:14px 24px;border-radius:8px;background:#111;color:#fff;text-decoration:none}}</style>
</head>
<body>
<a href="{URL}">{d}</a>
<script>location.replace({json.dumps(URL)})</script>
</body>
</html>
''')
made = []
for x in clips:
    f = x.get('thumb') or (x['src'] if x['type'] == 'image' else '')
    if not f: print('사진 없음:', x['name']); continue
    im = ImageOps.contain(ImageOps.exif_transpose(Image.open('docs/' + f)).convert('RGB'), (1200, 630), Image.LANCZOS)
    bg = Image.new('RGB', (1200, 630), 'white'); bg.paste(im, ((1200 - im.width) // 2, (630 - im.height) // 2))
    bg.save(f'docs/s/{x["id"]}.jpg', quality=86); page(f'docs/s/{x["id"]}.html', '올해의 돌벌: ' + x['name'], x['id']); made.append(x['id'])
# 메인 주소를 그대로 붙여도 사진이 보이게 하고, 고친 파일은 바로 새로 받게 주소 뒤에 표시를 붙임
import hashlib
main = open('docs/index.html', encoding='utf-8').read()
meta = [('name', 'twitter:card', 'summary_large_image')] + [(k, f'{p}:{n}', v) for k, p in (('name', 'twitter'), ('property', 'og')) for n, v in (('title', '돌벌 월드컵'), ('description', '당신의 2026 돌벌은?'), ('image', f'{URL}s/{made[0]}.jpg'))]
main = main.replace('</title>\n', '</title>\n' + ''.join(f'<meta {k}="{n}" content="{v}">\n' for k, n, v in meta), 1)
for f in ('style.css', 'common.js', 'app.js'):
    assert main.count(f'"{f}"') == 1, f
    main = main.replace(f'"{f}"', f'"{f}?v={hashlib.sha256(open("docs/" + f, "rb").read()).hexdigest()[:8]}"')
open('docs/index.html', 'w', encoding='utf-8').write(main)
page('docs/404.html', '돌벌 월드컵', made[0])  # 공유 페이지가 아직 없는 새 클립도 월드컵으로 넘어감
print('공유 페이지', len(made))

# Netlify에 올릴 폴더(netlify/). 내용은 docs/s/와 같고 사진 주소만 Netlify 주소
NET = 'https://simibejjomann.netlify.app/'
shutil.rmtree('netlify', ignore_errors=True); shutil.copytree('docs/s', 'netlify')
for f in ('404', 'index'): shutil.copy('docs/404.html', f'netlify/{f}.html')
for f in os.listdir('netlify'):
    if f.endswith('.html'):
        s = open('netlify/' + f, encoding='utf-8').read(); open('netlify/' + f, 'w', encoding='utf-8').write(s.replace(URL + 's/', NET))
print('Netlify 폴더', len(os.listdir('netlify')))
