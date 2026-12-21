#!/usr/bin/env python3
"""Pre-render the home page so search engines and visitors without JavaScript see the full catalogue.

Run after editing RELEASES (or anything else in index.html's script):   python3 tools/build_site.py

It runs the page's own script in Node against a tiny stand-in for the browser, takes the HTML the script
would have produced (catalogue, visualizer shelf, filter chips, release count, Find us links, the two
buttons' links), and writes it into index.html. The script still runs in the browser as before and
simply redraws the same thing, so nothing changes for visitors. It also writes sitemap.xml and robots.txt.
"""
import json, re, subprocess
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://unnaturalarts.com"
FILL = ["grid", "filmgrid", "svgrid", "filters", "stats", "findgrid"]       # containers the script fills with innerHTML
UNHIDE = ["visualizers", "nav-sv", "films", "nav-gf"]                              # shown by the script when there are visualizers
HREFS = ["cta-youtube", "cta-substack"]

SHIM = r"""
const els = {};
function el(id){ return els[id] || (els[id] = { id, innerHTML:"", hidden:undefined, href:undefined, dataset:{}, style:{},
  addEventListener(){}, querySelectorAll(){ return []; }, querySelector(){ return null; }, setAttribute(){}, classList:{add(){},remove(){}} }); }
globalThis.document = { getElementById: el, querySelector(){ return null; }, querySelectorAll(){ return []; },
  createElement(){ return el("_tmp"); }, addEventListener(){}, documentElement: el("_html"), body: el("_body") };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.matchMedia = () => ({ matches:false });
"""
REPORT = r"""
;console.log(JSON.stringify(Object.fromEntries(Object.entries(els).map(([k,v]) => [k, {html:v.innerHTML, hidden:v.hidden, href:v.href}]))));
"""

def main():
    p = ROOT / "index.html"; s = p.read_text(encoding="utf-8")
    m = re.search(r"<script>\n(.*?)</script>", s, re.S); assert m, "page script not found"
    out = subprocess.run(["node", "-e", SHIM + m.group(1) + REPORT], capture_output=True, text=True, check=True).stdout
    got = json.loads(out.strip().splitlines()[-1])

    for id_ in FILL:
        html = got[id_]["html"]
        pat = re.compile(r'(<(\w+)[^>]*\bid="%s"[^>]*>)(.*?)(</\2>\s*(?:<!-- /prerendered -->)?)' % id_, re.S)
        mm = pat.search(s); assert mm, id_
        # the container may hold earlier pre-rendered cards; replace everything up to its closing marker
        end_marker = f"<!-- /{id_} -->"
        start = mm.end(1)
        if end_marker in s[start:]:
            stop = s.index(end_marker, start) + len(end_marker)
            close = re.match(r"\s*</\w+>", s[stop:])
            s = s[:start] + html + end_marker + s[stop:]
        else:
            close_tag = f"</{mm.group(2)}>"
            stop = s.index(close_tag, start)
            s = s[:start] + html + end_marker + s[stop:]
    for id_ in UNHIDE:
        if got.get(id_, {}).get("hidden") is False:
            s = re.sub(r'(\bid="%s"[^>]*?)\s+hidden\b' % id_, r"\1", s, count=1)
    for id_ in HREFS:
        href = got.get(id_, {}).get("href")
        if href:
            s = re.sub(r'(<a\b[^>]*\bid="%s"[^>]*\bhref=")[^"]*(")' % id_, lambda mo: mo.group(1) + href.replace("&", "&amp;") + mo.group(2), s, count=1)
            s = re.sub(r'(<a\b[^>]*\bhref=")[^"]*("[^>]*\bid="%s")' % id_, lambda mo: mo.group(1) + href.replace("&", "&amp;") + mo.group(2), s, count=1)
    p.write_text(s, encoding="utf-8")

    # sitemap and robots
    pages = ["/"]
    films = ROOT / "films"
    if films.exists():
        pages += sorted(f"/films/{d.name}/" for d in films.iterdir() if (d / "index.html").exists())
    exp = ROOT / "experimental"
    if (exp / "index.html").exists():
        pages.append("/experimental/")
        pages += sorted(f"/experimental/{d.name}/" for d in exp.iterdir() if (d / "index.html").exists() and d.name != "posters")
    today = date.today().isoformat()
    urls = "\n".join(f"  <url><loc>{SITE}{u}</loc><lastmod>{today}</lastmod></url>" for u in pages)
    (ROOT / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}\n</urlset>\n')
    (ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n")
    print("pre-rendered:", {k: len(got[k]["html"]) for k in FILL}, "| sitemap pages:", len(pages))

if __name__ == "__main__":
    main()
