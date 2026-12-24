#!/usr/bin/env python3
# نشر نسخة جديدة: يزوّد رقم البناء على كل ملفات الاستوديو ثم يعمل commit + push
import os, re, subprocess, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
STUDIO = ROOT / 'studio'
BT = STUDIO / 'build.txt'
n = int(BT.read_text().strip()) + 1 if BT.exists() else 1
BT.write_text(str(n))

# imports inside js modules
for p in (STUDIO / 'js').glob('*.js'):
    s = p.read_text()
    s2 = re.sub(r"(from\s+'\./[\w-]+\.js)(\?v=\d+)?'", lambda m: f"{m.group(1)}?v={n}'", s)
    if s2 != s:
        p.write_text(s2)

# index.html asset versions
ip = STUDIO / 'index.html'
s = ip.read_text()
s = re.sub(r'css/studio\.css(\?v=\d+)?', f'css/studio.css?v={n}', s)
s = re.sub(r'js/main\.js(\?v=\d+)?', f'js/main.js?v={n}', s)
ip.write_text(s)

msg = sys.argv[1] if len(sys.argv) > 1 else f'studio build {n}'
subprocess.run(['git', '-C', str(ROOT), 'add', '-A'], check=True)
subprocess.run(['git', '-C', str(ROOT), '-c', 'user.email=tiktokyoutube-studio@users.noreply.github.com', '-c', 'user.name=tiktokyoutube-studio', 'commit', '-q', '-m', msg], check=True)
tok = open('/tmp/gh_token').read().strip()
subprocess.run(['git', '-C', str(ROOT), 'fetch', '-q', f'https://{tok}@github.com/tiktokyoutube-studio/mashhad.git', 'main'], check=True)
subprocess.run(['git', '-C', str(ROOT), '-c', 'user.email=t@t', '-c', 'user.name=t', 'rebase', 'FETCH_HEAD'], check=True)
subprocess.run(['git', '-C', str(ROOT), 'push', '-q', f'https://{tok}@github.com/tiktokyoutube-studio/mashhad.git', 'main'], check=True)
print('deployed build', n)
