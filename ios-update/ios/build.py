"""google-apps-script/Index.html se iPhone wali app banata hai. GitHub Actions ise chalata hai.
   python3 ios/build.py <output folder>     (SHEET_API_URL aur GITHUB_RUN_NUMBER environment se)"""
import json, os, re, shutil, sys
from pathlib import Path

here = Path(__file__).resolve().parent
out = Path(sys.argv[1])
version = str(100 + int(os.environ.get("GITHUB_RUN_NUMBER") or 0))
url = (os.environ.get("SHEET_API_URL") or "").strip()
if url and not re.fullmatch(r"https://script\.google\.com/[\w./-]+/exec", url):
    sys.exit("SHEET_API_URL is not a Web App link. It must start with https://script.google.com and end with /exec.")


def swap(text, old, new):
    if text.count(old) != 1:
        sys.exit(f"Index.html: expected exactly one {old!r}, found {text.count(old)}")
    return text.replace(old, new)


page = (here.parent / "google-apps-script" / "Index.html").read_text("utf-8")
a, b = page.find("<!--FONT-->"), page.find("<!--/FONT-->")
if a < 0 or b < 0:
    sys.exit("FONT marker missing in Index.html")
font = "<style>@font-face{font-family:'Figtree Variable';src:url(figtree.woff2) format('woff2');font-weight:300 900;font-display:block}</style>"
page = page[:a] + font + page[b + len("<!--/FONT-->"):]
page = swap(page, 'content="width=device-width, initial-scale=1"', 'content="width=device-width, initial-scale=1, viewport-fit=cover"')
js = (here / "bridge.js").read_text("utf-8")
js = swap(js, "'__SERVER_URL__'", json.dumps(url))
js = swap(js, "__VERSION__", version)
head = f"""<meta name="robots" content="noindex">
<meta name="format-detection" content="telephone=no">
<meta name="theme-color" content="#0b4632">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="EMS">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png">
<link rel="icon" href="icon-192.png">
<style>
{(here / 'app.css').read_text('utf-8')}</style>
<script>
{js}</script>
</head>"""
page = swap(page, "</head>", head)

out.mkdir(parents=True, exist_ok=True)
(out / "index.html").write_text(page, "utf-8")
(out / "sw.js").write_text(swap((here / "sw.js").read_text("utf-8"), "__VERSION__", version), "utf-8")
for f in ["manifest.webmanifest", "figtree.woff2", "icon-180.png", "icon-192.png", "icon-512.png"]:
    shutil.copy(here / f, out / f)
print(f"iPhone app ready: version {version}, server link {'added' if url else 'NOT added (app will ask for it once)'}")
