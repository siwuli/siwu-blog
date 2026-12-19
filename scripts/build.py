import json
import os
import re
import shutil
import tempfile
from collections import Counter
from datetime import datetime
from email.utils import format_datetime
from html import escape as e
from itertools import groupby
from pathlib import Path
from urllib.parse import quote

import taxonomy
from bs4 import BeautifulSoup as Soup
from journal import listing, plane, reader
from markdown import markdown
from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import get_lexer_by_name

root = Path(__file__).resolve().parents[1]
web = root / "web"
src = root / "content"
styles = root / "styles"
dest = root / "dist"
site = os.getenv("SITE_URL", "http://127.0.0.1:8787").rstrip("/")
if not re.fullmatch(r"https?://[a-zA-Z0-9.-]+(:[0-9]+)?", site):
    raise ValueError("SITE_URL 应为带协议的站点根地址")


def read(path):
    return path.read_text("utf8")


def template(key):
    s = read(web / key)
    s = re.sub(
        r"{{include:([a-z0-9.-]+)}}", lambda m: read(root / "partials" / m[1]), s
    )
    return s.replace("{{SITE}}", site)


def build(out):
    out.mkdir(exist_ok=True, parents=True)

    def put(key, text):
        f = out / key
        f.parent.mkdir(exist_ok=True, parents=True)
        f.write_text(text, encoding="utf8")

    for path in web.rglob("*"):
        if not path.is_file() or path.name in ("post.html", "category.html"):
            continue
        key = path.relative_to(web)
        if path.is_symlink() or path.suffix not in {".css", ".js", ".html", ".svg"}:
            continue
        put(key, template(key))
    for name in (
        "lenis/dist/lenis.min.js",
        "gsap/dist/gsap.min.js",
        "gsap/dist/ScrollTrigger.min.js",
    ):
        put("vendor/" + Path(name).name, read(root / "node_modules" / name))
    posts = json.loads(read(src / "posts.json"))
    if not posts:
        raise ValueError("至少需要一篇文章")
    seen = set()
    for a in posts:
        slug = a["id"]
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug) or slug in seen:
            raise ValueError("无效或重复的文章 ID")
        seen.add(slug)
        if datetime.strptime(a["date"], "%Y-%m-%d").date().isoformat() != a["date"]:
            raise ValueError("日期格式应为 YYYY-MM-DD")
        a["file"] = slug
        cover = src / (slug + ".webp")
        if cover.is_file():
            a["cover"] = "/covers/" + slug + ".webp"
            (out / "covers").mkdir(exist_ok=True)
            shutil.copyfile(cover, out / a["cover"][1:])
        else:
            a["cover"] = "/favicon/siwu-plane.svg"
    posts.sort(key=lambda p: p["date"], reverse=True)
    render(out, posts, put)
    print(f"生成 {len(posts)} 篇文章 · {site}")


def js(data):
    return json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")


def parse(src):
    tree = Soup(
        markdown(src, extensions=["tables", "fenced_code", "sane_lists"]), "html.parser"
    )
    text = tree.get_text(" ", strip=True)
    n = len(re.findall(r"[\u3400-\u9fff]|[A-Za-z0-9_]+", text))
    toc = ""
    part = 0
    for j, h in enumerate(tree.select("h2,h3,h4")):
        name = h.get_text(strip=True)
        deep = h.name != "h2"
        if not deep:
            part += 1
        key = f"section-{j + 1}"
        h["id"] = key
        h["tabindex"] = "-1"
        h["data-part"] = f"{part:02}"
        a = tree.new_tag(
            "a",
            href="#" + key,
            attrs={"class": "anchor", "aria-label": "链接到" + name},
        )
        a.string = "#"
        h.append(a)
        toc += f'<a class="{"sub" if deep else "major"}" href="#{key}"><i>{"•" if deep else str(part).zfill(2)}</i><span>{e(name)}</span></a>'
    for t in tree.select("table"):
        keys = [th.get_text(" ", strip=True) for th in t.select("thead th")]
        for row in t.select("tbody tr"):
            for k, td in zip(keys, row.select("td")):
                td["data-heading"] = k
        scroller = t.wrap(
            tree.new_tag("div", attrs={"class": "tableScroll", "tabindex": "0"})
        )
        toggle = tree.new_tag(
            "button",
            attrs={"class": "tableMode", "type": "button", "aria-pressed": "false"},
        )
        toggle.string = "逐行阅读"
        scroller.insert_before(toggle)
    for block in tree.select("pre"):
        if not block.code:
            continue
        lang = block.code.get("class", ["language-text"])[0][9:]
        raw = block.code.get_text().rstrip("\n")
        try:
            lexer = get_lexer_by_name(lang)
        except ValueError:
            lexer = get_lexer_by_name("text")
        html = highlight(
            raw, lexer, HtmlFormatter(nowrap=True, noclasses=True, style="github-dark")
        ).rstrip("\n")
        lines = "\n".join(
            '<span class="line">' + line + "</span>" for line in html.split("\n")
        )
        code = Soup(
            f'<div class="source"><div class="codehead"><b>{e(lang)}</b><button type="button" class="toggleWrap" aria-pressed="false">自动换行</button><button class="clip">复制代码</button></div><pre class="shiki" tabindex="0"><code>{lines}</code></pre></div>',
            "html.parser",
        )
        if code.code.get_text() != raw:
            continue
        block.replace_with(code)
    if tree.p:
        tree.p.wrap(tree.new_tag("div", attrs={"class": "firstline"}))
    return str(tree), toc, n, text


def render(output, posts, put):
    data = [
        {k: a[k] for k in ["title", "id", "category", "tags", "summary"]} for a in posts
    ]
    cats = taxonomy.active(posts)

    def group(c):
        return [a for a in posts if a["category"] == c]

    def url(a):
        return "/posts/" + a["id"] + "/"

    def art(a):
        return a["cover"]

    def image(a):
        return f'<img src="{art(a)}" width="1200" height="800" alt="">'

    def fill(s):
        return s.replace("const data=[]", "const data=" + js(data))

    def story(a):
        return f"""<a class="storyRow" data-post="{a["id"]}" href="{url(a)}">{image(a)}<div><small>{a["date"]}　·　{a["category"]}　·　{a["n"]} 字</small><h2>{e(a["title"])}</h2><p>{e(a["summary"])}</p></div><i>↗</i></a>"""

    def entry(a, first=False):
        return f"""<a class="entry glass {"feature" if first else ""}" data-cat="{a["category"]}" href="{url(a)}"><div class="crop">{image(a)}</div><div class="copy"><div class="meta"><span class="tag">{"最新　·　" if first else ""}{a["category"]}</span><time>{a["date"]}</time></div><h2>{e(a["title"])}</h2><p>{e(a["summary"])}</p>{'<span class="jump">阅读全文</span>' if first else ""}</div></a>"""

    def nextlink(a, label):
        return f'<a class="glass" href="{url(a)}"><small>{label}</small><b>{e(a["title"])}</b></a>'

    template_html = template("post.html")
    index = {}
    for i, a in enumerate(posts):
        title = a["title"]
        summary = a["summary"]
        cat = a["category"]
        date = a["date"]
        slug = a["id"]
        raw = read(src / (slug + ".md"))
        body, toc, n, text = parse(raw)
        a["n"] = n
        a["rss"] = (
            markdown(raw, extensions=["tables", "fenced_code", "sane_lists"])
            .replace('href="/', f'href="{site}/')
            .replace('src="/', f'src="{site}/')
        )
        index[slug] = " ".join((title, cat, summary, text))
        s = fill(template_html)
        fields = dict(
            title=title,
            summary=summary,
            category=cat,
            date=date,
            slug=slug,
            cover=art(a),
            tags=", ".join(a["tags"]),
        )
        s = re.sub(
            r"{{(title|summary|category|date|slug|cover|tags)}}",
            lambda m: e(fields[m[1]]),
            s,
        )
        s = s.replace(
            "</head>",
            "".join(
                f'<meta content="{e(tag)}" property="article:tag"/>'
                for tag in a["tags"]
            )
            + "<style>"
            + read(styles / "labstyles.css")
            + "</style></head>",
        )
        s = s.replace(
            "<header>", "<style>" + read(styles / "notes.css") + "</style><header>", 1
        )
        s = s.replace("<!-- body -->", '<div class="prose">' + body + "</div>")
        s = s.replace(
            "</article>",
            """</article><script>document.querySelectorAll('.toggleWrap').forEach(button=>button.onclick=()=>{
   const wrap=button.closest('.source').classList.toggle('isWrapped')
   button.setAttribute('aria-pressed',wrap);button.textContent=wrap?'取消换行':'自动换行'
   window.dispatchEvent(new Event('resize'))
  })
  document.querySelectorAll('.tableMode').forEach(b=>b.onclick=()=>{
   const stacked=b.nextElementSibling.classList.toggle('stackRows')
   b.setAttribute('aria-pressed',stacked);b.textContent=stacked?'表格对比':'逐行阅读'
   window.dispatchEvent(new Event('resize'))
  })</script>""",
            1,
        )
        tags = "　".join(
            f'<a href="/tags/?tag={quote(tag)}"># {e(tag)}</a>' for tag in a["tags"]
        )

        s = s.replace("<!-- after -->", '<div class="after"><div>' + tags)
        siblings = ""
        if i:
            siblings += nextlink(posts[i - 1], "← 更新一篇")
        if i + 1 < len(posts):
            siblings += nextlink(posts[i + 1], "更早一篇 →")
        s = s.replace(
            "<!-- siblings -->", '<div class="siblings">' + siblings + "</div></div>"
        )
        s, count = re.subn(
            r'(<div class="tocList"[^>]*>).*?</div>',
            lambda m: m[1] + toc + "</div>",
            s,
            flags=re.S,
        )
        assert count == 2
        put("posts/" + slug + "/index.html", reader(s, a, posts))

    homepage = output / "home/home.js"
    home = read(homepage).replace(
        "let thumbs=[],posts=[]",
        "let thumbs=[],posts="
        + js(
            [
                [a["title"], a["id"], a["date"][5:].replace("-", "."), a["category"]]
                for a in posts
            ]
        ),
    )
    put(
        "home/home.js",
        home.replace(
            "const postCovers={}",
            "const postCovers=" + js({a["id"]: art(a) for a in posts}),
        ),
    )
    list_styles = """<style>.entry .crop,.entry .crop img,.storyRow img,.categoryGrid img{background:white;object-fit:contain;height:auto}.entry .crop img{height:100%}.entry .crop{aspect-ratio:1.5;min-height:0}.entry.feature .crop{align-self:center}.entry:hover .crop img,.storyRow:hover img{transform:scale(1.025)}.entry h2{line-height:1.35;text-wrap:pretty}.entry.feature h2{font-size:clamp(24px,2.4vw,44px)}.storyRow img,.categoryGrid img{aspect-ratio:1.5}.storyRow>div,.timeline a b{min-width:0;white-space:normal;overflow-wrap:anywhere}.timeline a b{line-height:1.5}.timeline .tag{white-space:normal}#tagBar{flex-wrap:wrap}</style>"""
    pages = ["404.html"] + [
        k + "/index.html"
        for k in [
            "about",
            "album",
            "archive",
            "atom",
            "blog",
            "booknav",
            "categories",
            "rss",
            "search",
            "series",
            "tags",
        ]
    ]
    for k in pages:
        s = fill(read(output / k))

        if k == "about/index.html":
            s = s.replace(
                "<!-- about -->",
                read(src / "about.html").replace("<!-- FLIGHT -->", plane),
            )
            s = s.replace(
                "</head>", "<style>" + read(styles / "about-me.css") + "</style></head>"
            )
        if k.startswith("blog/"):
            s = s.replace(
                "<!-- entries -->",
                entry(posts[0], True)
                + '<div class="cards">'
                + "".join(map(entry, posts[1:]))
                + "</div>",
            )
        elif k.startswith("archive/"):
            years = []
            for year, items in groupby(posts, key=lambda a: a["date"][:4]):
                years.append('<h2 class="year">' + year + "</h2>")
                rows = "".join(
                    f"""<a data-cat="{a["category"]}" href="{url(a)}"><time>{a["date"][5:]}</time><b>{e(a["title"])}</b><span class="tag"># {"　# ".join(map(e, a["tags"]))}</span><span>↗</span></a>"""
                    for a in items
                )
                years.append(rows)
            s = s.replace("<!-- archive -->", "".join(years))
        elif "<!-- stories -->" in s:
            s = s.replace("<!-- stories -->", "".join(map(story, posts)))
            s = s.replace("<!-- categories -->", taxonomy.grid(posts))
            if k.startswith("tags/"):
                counts = Counter(t for a in posts for t in a["tags"])
                bar = "".join(
                    f'<button data-value="{e(v)}"># {e(v)}　{count}</button>'
                    for v, count in counts.most_common()
                )

                s = s.replace(
                    "<!-- tags -->", '<button data-value="">全部</button>' + bar
                )
            if k.startswith("search/"):
                s = s.replace("const index={}", "const index=" + js(index))
        if 'storyRow"' in s or k.startswith(("blog/", "archive/")):
            s = s.replace("</head>", list_styles + "</head>")
        if k.startswith(("archive/", "blog/", "categories/")):
            s = s.replace(
                "</head>", "<style>" + read(styles / "taxonomy.css") + "</style></head>"
            )
        if k.startswith(("archive/", "blog/")):
            s = taxonomy.setup(s, posts, cats)
        if k == "blog/index.html":
            s = listing(s, posts)
        put(k, s)

    catTemplate = template("category.html")
    for c in cats:
        body = (
            '<div class="resources"><a href="/categories/">← 全部分类</a>'
            + "".join(
                f'<a href="/categories/{quote(x)}/">{x}</a>' for x in cats if x != c
            )
            + f'</div><section class="collection glass"><div class="kicker" id="resultCount">{len(group(c))} 篇文章</div>'
            + "".join(map(story, group(c)))
            + "</section>"
        )
        s = catTemplate.replace("<!-- category -->", body).replace("{{category}}", c)
        put(
            "categories/" + c + "/index.html",
            fill(s.replace("</head>", list_styles + "</head>")),
        )
    feeds(posts, put, cats)


def feeds(posts, put, cats):
    rss = f'''<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>SIWU</title><description>十五的个人网站</description><link>{site}/</link><language>zh-CN</language><atom:link href="{site}/rss.xml" rel="self" type="application/rss+xml"/>'''
    atom = f'''<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><id>{site}/</id><title>SIWU</title><author><name>十五</name></author><link href="{site}/"/><link rel="self" href="{site}/atom.xml"/><updated>{posts[0]["date"]}T00:00:00Z</updated>'''
    txt = ["# SIWU", "", "> 十五的个人博客", "", "## 文章", ""]
    for a in posts:
        u = site + "/posts/" + a["id"] + "/"
        cat = a["category"]
        date = a["date"] + "T00:00:00Z"
        pub = format_datetime(datetime.fromisoformat(date), usegmt=True)
        title = e(a["title"])
        summary = e(a["summary"])
        content = e('<p><img alt="" src="' + site + a["cover"] + '"></p>' + a["rss"])
        rss += f"<item><title>{title}</title><link>{u}</link><guid>{u}</guid><pubDate>{pub}</pubDate><category>{cat}</category><description>{summary}</description><content:encoded>{content}</content:encoded></item>"
        atom += f'<entry><id>{u}</id><title>{title}</title><link href="{u}"/><updated>{date}</updated><published>{date}</published><category term="{cat}"/><summary>{summary}</summary><content type="html">{content}</content></entry>'
        txt.append(f"- [{title}]({u}) — {summary}")
    put("rss.xml", rss + "</channel></rss>")

    put("atom.xml", atom + "</feed>")
    put("llms.txt", "\n".join(txt) + "\n")
    paths = [
        "/",
        "/about/",
        "/blog/",
        "/archive/",
        "/album/",
        "/booknav/",
        "/tags/",
        "/categories/",
    ]
    paths += ["/categories/" + quote(c) + "/" for c in cats] + [
        "/posts/" + a["id"] + "/" for a in posts
    ]
    put(
        "sitemap.xml",
        '<?xml version="1.0" encoding="utf-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join("<url><loc>" + site + p + "</loc></url>" for p in paths)
        + "</urlset>",
    )
    put(
        "robots.txt",
        f"User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /account/\nSitemap: {site}/sitemap.xml\n",
    )


def publish(output, target):
    """同盘切换站点目录，失败时避免临时目录清理掉上版站点。"""
    if target.is_symlink() or (target.exists() and not (target / ".siwu-generated").is_file()):
        raise SystemExit("dist 中有其他内容，请先移走它")
    (output / ".siwu-generated").touch()
    if not target.exists():
        output.rename(target)
        return

    backup = Path(tempfile.mkdtemp(dir=target.parent, prefix=".siwu-backup-"))
    previous = backup / "previous"
    try:
        target.rename(previous)
        try:
            output.rename(target)
        except BaseException:
            try:
                previous.rename(target)
            except OSError as error:
                raise RuntimeError(f"站点回滚失败，上一版保留在 {previous}") from error
            raise
        shutil.rmtree(previous)
    finally:
        if not previous.exists():
            backup.rmdir()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=root) as stage:
        output = Path(stage) / "dist"
        build(output)
        publish(output, dest)
