#!/usr/bin/env python3
"""Build the Experimental section of unnaturalarts.com from a hand-over package.

Usage:  python3 tools/build_experimental.py <package folder>   (the folder holding manifest.json, pages/, posters/)
        python3 tools/build_experimental.py                     (rebuild pages from experimental/manifest.json only)

It writes:
  experimental/manifest.json            the list of pieces (edit this to add a piece or a YouTube link, then rerun)
  experimental/<slug>/play/             the piece itself, with the site skin added to its page parts
  experimental/<slug>/index.html        the site page around it (header, title, frame, description, credit)
  experimental/index.html               the section index
  experimental/posters/<slug>.jpg       posters
and replaces the Experimental shelf in index.html between the EXPERIMENTAL-SHELF markers.
"""
import html, json, re, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXP = ROOT / "experimental"
VENDOR = Path("/tmp/ortchk")  # official npm packages, unpacked: package/ (onnxruntime-web 1.17.3) and g/package/ (gifenc 1.0.3)

FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
         '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,700;1,500'
         '&family=EB+Garamond:ital,wght@0,400;0,600;1,400&family=IBM+Plex+Mono:wght@400;500&display=swap">')
PIECE_KIND = {"the-grass-remembers": "grass", "moreno-walker": "crawler", "mothership": "crawler", "the-probe": "crawler",
              "footnote-walker": "footnote", "dot-press": "dotpress"}
# How tall the frame is. "fit" pieces are measured after they load; the others are app-style pages that fill what they are given.
FRAME = {"grass": "ratio", "crawler": "fit", "footnote": "fit", "dotpress": "tall"}
KEYS_NOTE = {"the-grass-remembers": "Click inside the picture before using the keys, or use the buttons."}

def esc(s): return html.escape(s or "", quote=True)

def boot(kind):
    return ("<script>(function(d){d.classList.add('ua-skin');d.setAttribute('data-piece','%s');"
            "if(/[?&]embed=1\\b/.test(location.search))d.classList.add('ua-embed');})(document.documentElement);</script>" % kind)

def skin_piece(slug, src: Path, dst: Path):
    if dst.exists(): shutil.rmtree(dst)
    shutil.copytree(src, dst)
    p = dst / "index.html"; s = p.read_text(encoding="utf-8")
    kind = PIECE_KIND[slug]
    ICON = '<link rel="icon" type="image/png" href="/assets/favicon.png">'
    head_bits = boot(kind) + ICON + FONTS + '<link rel="stylesheet" href="../../skin.css">'
    if not re.match(r"\s*<!doctype", s, re.I):
        # a page fragment: give it a proper page head (this also fixes its text encoding)
        title = re.search(r"<title>(.*?)</title>", s)
        s = re.sub(r"<title>.*?</title>\s*", "", s, count=1)
        s = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
             '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
             f'<title>{title.group(1) if title else slug}</title>\n{boot(kind)}{ICON}\n' + s)
        # the skin goes after the piece's own styles so it can be read in order; specificity does the rest
        s = s.replace("</style>", "</style>\n" + FONTS + '\n<link rel="stylesheet" href="../../skin.css">', 1)
        s += "\n</html>\n"
    elif "</head>" in s and kind != "dotpress":
        s = s.replace("</head>", head_bits + "\n</head>", 1)
    else:  # Dot Press: its real styles sit in the body; put the skin right after them
        s = s.replace("<head>", "<head>" + boot(kind) + ICON, 1)
        s = s.replace('<header class="top">', FONTS + '\n<link rel="stylesheet" href="../../skin.css">\n<header class="top">', 1)
    if kind == "dotpress":
        # serve the two code libraries from this site (official npm files, unchanged) instead of a third-party CDN
        shutil.copy(VENDOR / "package/dist/ort.wasm.min.js", dst / "ort/ort.wasm.min.js")
        (dst / "vendor").mkdir(exist_ok=True)
        shutil.copy(VENDOR / "g/package/dist/gifenc.esm.js", dst / "vendor/gifenc.esm.js")
        a = '<script src="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/ort.wasm.min.js"></script>'
        b = 'import("https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js")'
        assert s.count(a) == 1 and s.count(b) == 1
        s = s.replace(a, '<script src="ort/ort.wasm.min.js"></script>').replace(b, 'import(new URL("vendor/gifenc.esm.js", location.href).href)')
    assert "cdn.jsdelivr" not in s
    p.write_text(s, encoding="utf-8")

def header(active=""):
    return f'''<header class="top"><div class="wrap">
  <a class="brand" href="/"><img src="/assets/sigil.png" alt="" width="36" height="36">The Unnatural Arts</a>
  <nav class="main" aria-label="Site">
    <a href="/#catalogue">Catalogue</a><a href="/#films">Generative Films</a><a href="/#visualizers">Visualizers</a>
    <a href="/experimental/"{' aria-current="page"' if active == "exp" else ''}>Experimental</a><a href="/#family">The family</a><a href="/#find">Find us</a>
  </nav></div></header>'''

PAGE_CSS = '''
:root{--ink:#07080e;--ink-2:#0e1019;--line:#2b2a33;--bone:#f1e8d3;--dim:#aaa392;--faint:#6e6a60;--ua:#d9bd7a;
--display:"Cormorant Garamond","Iowan Old Style",Georgia,serif;--body:"EB Garamond","Iowan Old Style",Georgia,serif;--mono:"IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace}
*{box-sizing:border-box}body{margin:0;background:var(--ink);color:var(--bone);font:19px/1.55 var(--body);-webkit-font-smoothing:antialiased}
a{color:inherit}.wrap{max-width:1160px;margin:0 auto;padding:0 24px}
.mono{font-family:var(--mono);font-size:.72rem;letter-spacing:.12em;text-transform:uppercase}
header.top{position:sticky;top:0;z-index:10;background:rgba(7,8,14,.92);backdrop-filter:blur(6px);border-bottom:1px solid var(--line)}
header.top .wrap{display:flex;align-items:center;gap:24px;height:60px}
.brand{display:flex;align-items:center;gap:10px;font:700 1.2rem var(--body);letter-spacing:.04em;text-decoration:none;white-space:nowrap;color:var(--ua)}
.brand img{width:36px;height:36px;display:block}
nav.main{margin-left:auto;display:flex;gap:22px;overflow-x:auto}nav.main a{text-decoration:none;color:var(--dim);font-size:.95rem;white-space:nowrap}
nav.main a:hover,nav.main a[aria-current]{color:var(--bone)}
@media (max-width:700px){header.top{position:static}header.top .wrap{height:auto;flex-wrap:wrap;padding-top:12px;padding-bottom:10px;row-gap:8px}nav.main{margin-left:0;width:100%;flex-wrap:wrap;overflow:visible;gap:6px 18px}}
h1{font:700 clamp(2.4rem,6vw,4rem)/1 var(--display);margin:0}
.crumb{display:inline-block;margin:44px 0 14px;color:var(--ua);text-decoration:none}
.hook{font:italic 400 clamp(1.15rem,2.2vw,1.4rem)/1.45 var(--body);color:var(--dim);max-width:52ch;margin:14px 0 0}
.tag{display:inline-block;color:var(--ua);border:1px solid var(--ua);padding:3px 8px;margin-top:18px}
.frame{margin:32px 0 0;border:1px solid var(--ua);padding:6px;background:#000}
.frame iframe{display:block;width:100%;border:0;background:#000}
.frame.ratio iframe{aspect-ratio:16/9;height:auto}
.frame.tall iframe{height:min(86vh,900px);min-height:620px}
.gate[hidden],.frame iframe[hidden]{display:none!important}
.gate{position:relative;display:block;width:100%;border:0;padding:0;background:#000;cursor:pointer}
.gate img{display:block;width:100%;height:auto;opacity:.85}
.gate span{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:var(--ua);color:var(--ink);padding:12px 22px}
.under{display:flex;flex-wrap:wrap;gap:12px 28px;align-items:center;margin:14px 0 0}
.under a{color:var(--ua);text-decoration:none;border-bottom:1px solid var(--ua);padding-bottom:1px}
.under .note{color:var(--faint)}
.about{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:40px;margin:44px 0 80px}
.about p{margin:0 0 14px;max-width:62ch}.about .side p{color:var(--dim);font-size:1rem}
.about .credit{color:var(--faint);font-size:1rem}
@media(max-width:760px){.about{grid-template-columns:1fr;gap:8px}.frame.tall iframe{min-height:540px}}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:40px 28px;margin:36px 0 90px}
.card{display:flex;flex-direction:column;text-decoration:none}
.card .thumb{display:block;aspect-ratio:16/9;border:1px solid var(--line);overflow:hidden;background:var(--ink-2)}
.card .thumb img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .5s}
a.card:hover .thumb img{transform:scale(1.03)}
.card .meta{margin:14px 0 6px;color:var(--ua)}.card.soon .meta{color:var(--faint)}
.card h3{font:700 1.6rem/1.1 var(--display);margin:0 0 8px}.card p{margin:0;color:var(--dim);font-size:1.02rem}
.lead{max-width:62ch;color:var(--dim);margin:16px 0 0}
footer.site{border-top:1px solid var(--line);padding:36px 0 64px;color:var(--faint)}
'''

def page(title, desc, body, og_img="", path="", active="exp", walker=True):
    og = f'<meta property="og:image" content="https://unnaturalarts.com{og_img}">' if og_img else ""
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="https://unnaturalarts.com{path}">
<meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(desc)}">
<meta property="og:type" content="website"><meta property="og:url" content="https://unnaturalarts.com{path}">{og}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="/assets/favicon.png">
{FONTS}
<style>{PAGE_CSS}</style>
</head>
<body>
{header(active)}
<main>{body}</main>
<footer class="site"><div class="wrap mono">The Unnatural Arts · An Ian Moreno Publication · Elephant Island Music</div></footer>
{'<script src="/moreno-walker.js?v=3" defer></script>' if walker else ''}
</body>
</html>
'''

def tag_of(pc):
    if pc.get("kind") == "video": return "VIDEO" if youtube_id(pc.get("video_url")) else "VIDEO · COMING SOON"
    return {"tool": "LIVE TOOL"}.get(pc.get("kind"), "LIVE PAGE") + (" · SOUND" if pc.get("sound") else "")

def card(pc, prefix="/experimental/"):
    soon = pc.get("kind") == "video" and not youtube_id(pc.get("video_url"))
    inner = (f'<span class="thumb"><img src="/experimental/posters/{pc["slug"]}.jpg" alt="" loading="lazy" width="1280" height="720"></span>'
             f'<span class="meta mono">{tag_of(pc)}</span><h3>{esc(pc["title"])}</h3><p>{esc(pc["hook"])}</p>')
    if soon: return f'<div class="card soon">{inner}</div>'
    return f'<a class="card" href="{prefix}{pc["slug"]}/">{inner}</a>'

def youtube_id(url):
    m = re.search(r"(?:v=|youtu\.be/|embed/|shorts/)([\w-]{11})", url or ""); return m and m.group(1)

def piece_page(pc):
    slug, kind = pc["slug"], PIECE_KIND.get(pc["slug"])
    if pc.get("kind") == "video":
        vid = youtube_id(pc.get("video_url"))
        frame = (f'<div class="frame ratio"><iframe src="https://www.youtube-nocookie.com/embed/{vid}" title="{esc(pc["title"])}" '
                 'allow="fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>')
        under = f'<div class="under mono"><a href="https://www.youtube.com/watch?v={vid}" target="_blank" rel="noopener">Watch on YouTube ↗</a></div>'
    else:
        mode = FRAME[kind]; src = f"/experimental/{slug}/play/?embed=1"
        ifr = (f'<iframe id="piece" data-src="{src}" title="{esc(pc["title"])}" allow="fullscreen; camera; autoplay" '
               f'allowfullscreen data-fit="{1 if mode == "fit" else 0}"></iframe>')
        gate = ""
        if slug == "the-grass-remembers":   # heavy on phones: wait for a tap
            gate = (f'<button class="gate" id="gate" type="button" hidden><img src="/experimental/posters/{slug}.jpg" alt="">'
                    '<span class="mono">Play</span></button>')
        frame = f'<div class="frame {mode}" data-moreno-ignore>{gate}{ifr}</div>'
        note = KEYS_NOTE.get(slug, "")
        under = (f'<div class="under mono"><a href="/experimental/{slug}/play/" target="_blank" rel="noopener">Open full screen ↗</a>'
                 + (f'<span class="note">{esc(note)}</span>' if note else '') + '</div>')
    side = ""
    if pc.get("controls"): side += f'<p><span class="mono">Controls</span><br>{esc(pc["controls"])}</p>'
    if pc.get("sound"): side += '<p><span class="mono">Sound</span><br>Off until you press the sound button.</p>'
    body = f'''<div class="wrap">
<a class="crumb mono" href="/experimental/">← Experimental and interactive</a>
<h1>{esc(pc["title"])}</h1>
<p class="hook">{esc(pc["hook"])}</p>
<span class="tag mono">{tag_of(pc)}</span>
{frame}
{under}
<div class="about"><div><p>{esc(pc["description"])}</p><p class="credit">{esc(pc.get("credit") or "Directed by Ian Moreno. Drawn in code by Claude, an AI.")}</p></div>
<div class="side">{side}</div></div>
</div>
<script>
(function(){{
  var f=document.getElementById('piece'); if(!f) return;
  var g=document.getElementById('gate');
  function go(){{ if(g) g.hidden=true; f.hidden=false; f.src=f.dataset.src; }}
  if(g && (matchMedia('(max-width:700px)').matches || matchMedia('(pointer:coarse)').matches)){{ f.hidden=true; g.hidden=false; g.onclick=go; }} else go();
  if(f.dataset.fit==='1'){{
    var fit=function(){{ try{{ var d=f.contentDocument; if(d&&d.documentElement){{ f.style.height=Math.max(320,d.documentElement.scrollHeight)+'px'; }} }}catch(e){{}} }};
    f.addEventListener('load',function(){{ fit(); try{{ new ResizeObserver(fit).observe(f.contentDocument.documentElement); }}catch(e){{ setInterval(fit,1500); }} }});
    addEventListener('resize',fit);
  }}
}})();
</script>'''
    return page(f'{pc["title"]} · The Unnatural Arts', pc["hook"], body, og_img=f"/experimental/posters/{slug}.jpg",
                path=f"/experimental/{slug}/", walker=False)

def index_page(m):
    cards = "\n".join(card(pc) for pc in m["pieces"])
    body = f'''<div class="wrap">
<span class="crumb mono">The Unnatural Arts</span>
<h1>Experimental and interactive</h1>
<p class="lead">Live pages you can poke, generative pieces, tools, music composed or measured in code, and odd formats. Everything here runs in your browser.</p>
<div class="grid">{cards}</div>
</div>'''
    return page("Experimental and interactive · The Unnatural Arts", "Live pages, generative pieces and tools made in code.", body,
                og_img=f'/experimental/posters/{m["pieces"][0]["slug"]}.jpg', path="/experimental/")

def shelf(m):
    cards = "\n".join(
        (f'<a class="card" style="text-decoration:none;color:inherit" href="/experimental/{pc["slug"]}/">' if not (pc.get("kind") == "video" and not youtube_id(pc.get("video_url"))) else '<div class="card">')
        + f'<span class="thumb"><img src="/experimental/posters/{pc["slug"]}.jpg" alt="" loading="lazy" width="1280" height="720" style="width:100%;height:100%;object-fit:cover;display:block"></span>'
        + f'<div class="meta"><span class="mono" style="color:var(--ua)">{tag_of(pc)}</span></div><h3>{esc(pc["title"])}</h3><p class="pitch">{esc(pc["hook"])}</p>'
        + ('</a>' if not (pc.get("kind") == "video" and not youtube_id(pc.get("video_url"))) else '</div>')
        for pc in m["pieces"])
    return f'''<!-- EXPERIMENTAL-SHELF:START (written by tools/build_experimental.py) -->
  <section id="experimental">
    <div class="wrap">
      <div class="sec-head">
        <h2>Experimental and interactive</h2>
        <a class="mono" href="/experimental/" style="color:var(--ua);text-decoration:none">See all →</a>
      </div>
      <p class="sec-lead">Live pages you can poke, generative pieces and tools, all made in code and running in your browser.</p>
      <div class="grid">{cards}</div>
    </div>
  </section>
  <!-- EXPERIMENTAL-SHELF:END -->'''

def main():
    if len(sys.argv) > 1:
        pkg = Path(sys.argv[1]); m = json.loads((pkg / "manifest.json").read_text())
        (EXP / "posters").mkdir(parents=True, exist_ok=True)
        for pc in m["pieces"]:
            shutil.copy(pkg / pc["poster"], EXP / "posters" / f'{pc["slug"]}.jpg')
            if pc.get("kind") != "video": skin_piece(pc["slug"], pkg / pc["page"], EXP / pc["slug"] / "play")
        (EXP / "manifest.json").write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n")
    m = json.loads((EXP / "manifest.json").read_text())
    for pc in m["pieces"]:
        if pc.get("kind") == "video" and not youtube_id(pc.get("video_url")): continue
        (EXP / pc["slug"]).mkdir(parents=True, exist_ok=True)
        (EXP / pc["slug"] / "index.html").write_text(piece_page(pc), encoding="utf-8")
    (EXP / "index.html").write_text(index_page(m), encoding="utf-8")
    idx = ROOT / "index.html"; s = idx.read_text(encoding="utf-8")
    block = shelf(m)
    if "EXPERIMENTAL-SHELF:START" in s:
        s = re.sub(r"<!-- EXPERIMENTAL-SHELF:START.*?EXPERIMENTAL-SHELF:END -->", lambda _: block, s, flags=re.S)
    else:
        anchor = '  <section id="family">'
        assert s.count(anchor) == 1
        s = s.replace(anchor, "  " + block + "\n\n" + anchor)
        nav = '<a href="#visualizers" id="nav-sv" hidden>Visualizers</a>'
        assert s.count(nav) == 1
        s = s.replace(nav, nav + '\n      <a href="/experimental/">Experimental</a>')
    idx.write_text(s, encoding="utf-8")
    print("built", len(m["pieces"]), "pieces")

if __name__ == "__main__":
    main()
