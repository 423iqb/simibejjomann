# 온라인에 올릴 복사본(online/)을 만듦: 정해둔 구간만 담고, 30MB가 넘는 영상은 줄임
import json, os, shutil, subprocess, sys
enc = sys.argv[1]
os.makedirs('online/media', exist_ok=True)
done = json.load(open('.online-cache.json')) if os.path.exists('.online-cache.json') else {}
d = json.load(open('site/data.json'))
for c in d['cups']:
    for x in c['clips']:
        x.pop('full', None)
        if x.get('thumb'): shutil.copy('site/' + x['thumb'], 'online/' + x['thumb'])
        if x['type'] == 'image': shutil.copy('site/' + x['src'], 'online/' + x['src'])
        if x['type'] != 'video': continue
        src, out = 'site/' + x['src'], 'online/' + x['src']
        a, b = x['start'], x['end'] or x['dur']
        key = [os.path.getmtime(src), os.path.getsize(src), a, b]
        if done.get(out) == key and os.path.exists(out): # 이미 만들어 둔 영상은 다시 쓰기
            x.update(start=0, end=0, dur=round(b - a, 2)); continue
        if a or x['end']:
            subprocess.run(['/usr/bin/avconvert', '-s', src, '-o', out, '-p', 'PresetPassthrough', '--start', str(a), '--duration', str(round(b - a, 2)), '--replace'], check=True, capture_output=True)
            x.update(start=0, end=0, dur=round(b - a, 2))
        else: shutil.copy(src, out)
        if os.path.getsize(out) > 30 * 2**20:
            rate = int(28 * 2**20 * 8 / x['dur'] - 200000)
            print(x['name'], round(rate / 1e6, 1), 'Mbps', subprocess.run([enc, src if not a else out, out + '.tmp.mp4', str(rate)], capture_output=True, text=True).stdout.strip())
            os.replace(out + '.tmp.mp4', out)
            for f in os.listdir('online/media'):
                if '.tmp.mp4.sb-' in f: os.remove('online/media/' + f)
        done[out] = key
for f in ('style.css', 'app.js', 'common.js'): shutil.copy('site/' + f, 'online/' + f)
shutil.copy('admin/admin.css', 'online/admin.css')
open('online/admin.js', 'w').write(open('admin/changes.js').read() + open('admin/admin.js').read())
h = open('site/index.html').read()
def put(a, b):
    global h
    assert h.count(a) == 1, a
    h = h.replace(a, b)
t = '<title>영상 월드컵</title>'
put(t, t + '\n<meta name="claude:search" content="짧은 영상과 사진 두 개 중 마음에 드는 쪽을 골라 우승을 가리는 이상형 월드컵 방식의 게임. 결승까지 고르면 우승 클립이 나오고 트위터에 공유할 수 있다. Video clip bracket, pick your favorite, tournament vote.">')
put('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="admin.css">')
put('<main id="app"></main>', '<main id="app"></main>\n<main id="admin" hidden></main>\n<script type="application/json" id="wc-data">%DATA%</script>')
put('<script src="app.js"></script>', '<script src="app.js"></script>\n<script src="admin.js"></script>\n<script src="online.js"></script>')
js = open('online.js').read(); assert js.count("/*PAGE*/''") == 1
open('online/online.js', 'w').write(js.replace("/*PAGE*/''", json.dumps(h, ensure_ascii=False).replace('</script', '<\\/script')))
open('online/index.html', 'w').write(h.replace('%DATA%', json.dumps(d, ensure_ascii=False).replace('<', '\\u003c')))

json.dump(done, open('.online-cache.json', 'w'))
