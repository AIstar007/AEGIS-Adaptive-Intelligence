"""Build an uploadable HF Space from a clean AEGIS checkout."""
from pathlib import Path
import shutil
import sys

root = Path(__file__).resolve().parents[1]
dest = Path(sys.argv[1]).resolve()
dest.mkdir(parents=True, exist_ok=False)
for name in ('README.md','Dockerfile','serve.py'):
    shutil.copy(root/'space'/name, dest/name)
for name in ('app.py','guard.py','bench.py','requirements.txt','frozen/convert_aegis.py',
             'frozen/metrics.py','frozen/inputs.jsonl','frozen/gold.jsonl','frozen/base-predictions.jsonl',
             'web/style.css','web/main.js','web/comparison.json','web/favicon.svg','web/appearance.css',
             'web/lookout.svg','web/ridge.svg','web/workspace.css'):
    (dest/name).parent.mkdir(exist_ok=True)
    shutil.copy(root/name, dest/name)
app = dest/'app.py'
app.write_text(app.read_text().replace('from training_api import router as training_router','')
               .replace('app.include_router(training_router)',''))
(dest/'web/config.js').write_text("window.API_ORIGIN = '';\n")
page = (root/'web/lab.html').read_text()
page = page.replace('<script defer src="/shell.js"></script>', '').replace('<link rel="stylesheet" href="/shell.css">','')
page = page.replace('class="subpage"', '')
page = page.replace('<script src="/appearance.js"></script>', '')
page = page.replace("</head>", """<style>.intro.panorama{padding:24px;margin:20px 0;border-radius:16px;background:#103b39}.intro.panorama h1,.intro.panorama p{color:#fff}.bar{gap:16px}.bar nav{gap:12px}</style></head>""")
(dest/'web/index.html').write_text(page)
shutil.make_archive(str(dest), 'zip', root_dir=dest)
