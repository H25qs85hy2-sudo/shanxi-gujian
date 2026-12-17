# 整批重做首页封面的建筑抠图（2026-12-13）。在仓库根目录运行：
#   swiftc -O scripts/cutouts.swift -o 临时目录/cutouts
#   python3 scripts/cutouts-all.py 临时目录 [只做这几张,逗号分开]
#   node scripts/cutouts-webp.mjs 临时目录/png public/cutouts
# 参数照 docs/sources.md“首页封面的建筑抠图”的第八版（多边形按原图百分数），另加现在定的细边轻影 --stroke 0.67 --shadow 0.6。
# 原图：多数用仓库里的 public/photos；八张当初是从原始下载（分辨率更高）抠的，三张白描是本项目的示意渲染，
# 都放在本机 refs/cutout-sources/（不进仓库：渲染图每张 4–9 MB）。用它们出的图和 2026-12-12 的线上版逐像素比过，只差 WebP 压缩的误差。
import json, os, subprocess, sys, re
TMP = sys.argv[1]
os.makedirs(TMP + '/png', exist_ok=True)
ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 else None
R = DL = 'refs/cutout-sources'
WUT = 'wutaishan-0.jpg'
EXTRA = ['--stroke', '0.67', '--shadow', '0.6']
cut = json.load(open('data/cutouts.json'))['units']
bykey = {v['file'].split('/')[-1].split('.')[0]: v for v in cut.values()}
doc = open('docs/sources.md').read()
f = lambda poly: ' '.join(','.join(str(round(float(n) / 100, 5)) for n in pt.split(',')) for pt in poly.split())
def g(poly, x0, y0, x1, y1):  # 原图百分数 → 裁切后比例
    return ' '.join('%.5f,%.5f' % ((float(a) / 100 - x0) / (x1 - x0), (float(b) / 100 - y0) / (y1 - y0)) for a, b in (p.split(',') for p in poly.split()))
def opt(line, name):
    m = re.search(name + r" '([^']+)'", line)
    return m.group(1) if m else None
for key, v in bykey.items():
    m = re.search(r'^- .*（`%s`[^）]*）：(.*)$' % key, doc, re.M)
    line = m.group(1) if m else ''
    src = 'public/photos/' + v['photo'] if v.get('photo') else None
    ORIG = {'yingxian': 'muta-7.jpg', 'huayan': 'huayan-f85.jpg', 'shanhua': 'sh-128.jpg', 'zhenguo': 'zhenguo-7.jpg', 'longmen': 'longmen-w08.jpg', 'yuhuang': 'yuhuang-8.jpg', 'guangsheng': 'feihong-f20.jpg', 'wutaishan': WUT, 'xuankong': 'xuankong-own.jpg'}
    if key in ORIG: src = '%s/' % DL + ORIG[key]
    if ONLY and key not in ONLY: continue
    args = []
    if key == 'nanchan':
        args = ['--add', f('20,52 80,52 80,76.5 93,76.5 96,79.5 96,84 70,84 70,91 30,91 30,84 4,84 4,79.5 7,76.5 20,76.5'), '--keep', f(opt(line, '--keep'))]
    elif key == 'yingxian':
        c = (0.01, 0.17, 0.99, 0.905)
        args = ['--crop', '0.01,0.17,0.99,0.905', '--add', g(opt(line, '--add'), *c), '--keep', g(opt(line, '--keep'), *c)]
    elif key == 'dayun':
        args = ['--keep', opt(line, '--keep（比例）') or '0,0 0.93,0 0.93,0.553 0.812,0.572 0.812,0.86 0,0.86']
    elif key == 'xuankong':
        # 2026-12-17 起用作者自拍的原图，沿建筑轮廓手描、下面带一条峭壁，不用 Vision
        args = ['--outline', f(opt(line, '--outline'))]
    elif key == 'qianfoan':
        src = R + '/qianfoan.png'
        args = ['--paint', R + '/qianfoan-line.png', '--grade', '0', '--add', f(opt(line, '--add')), '--keep', f(opt(line, '--keep'))]
    elif key == 'jiwang':
        src = R + '/jiwang-ng.png'
        args = ['--crop', '0.1,0.15,0.95,0.82', '--paint', R + '/jiwang-line.png', '--grade', '0']
    elif key == 'kaihua':
        src = R + '/kaihua.png'
        args = ['--crop', '0.08,0.25,0.95,0.8', '--paint', R + '/kaihua-line.png', '--grade', '0']
    else:
        for o in ['--add', '--keep']:
            p = opt(line, o)
            if p: args += [o, f(p)]
    for tag, extra in [('png', EXTRA)]:
        r = subprocess.run([TMP + '/cutouts', src, f'{TMP}/{tag}/{key}'] + args + extra, capture_output=True, text=True)
        out = r.stdout.strip().split('\t')
        ok = len(out) >= 3 and abs(int(out[1]) - v['w']) <= 2 and abs(int(out[2]) - v['h']) <= 2
        print(key, tag, out[1:3] if len(out) >= 3 else r.stderr.strip()[:200], (v['w'], v['h']), 'OK' if ok else '<<< 不一致', ' '.join(a if len(a) < 12 else a[:10] + '…' for a in args[:1]))
