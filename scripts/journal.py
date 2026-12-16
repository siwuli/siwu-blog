import math
import re
from html import escape
from pathlib import Path
from urllib.parse import quote

root = Path(__file__).resolve().parents[1] / "styles"


def read(name):
    return (root / name).read_text("utf-8-sig")


icons = {
    "date": "M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5 M8 3V7 M16 3V7 M3 10H21 M8 15H10",
    "words": "M6 4H18Q20 4 20 6V18Q20 20 18 20H6Q4 20 4 18V6Q4 4 6 4 M8 9H16 M8 12H16 M8 15H12",
    "clock": "M21 12A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 M12 7V12L15 14",
    "arrow": "M20 12H4M11 5L4 12 11 19",
    "zoom": "M15 4H20V9 M4 9V4H9 M15 20H20V15 M4 15V20H9",
    "close": "M6 6L18 18 M18 6L6 18",
    "copy": "M9 9H20V20H9Z M5 15H4V4H15V5",
    "share": "M10 13A4 4 0 0 0 16 13L20 9A4 4 0 0 0 14 3L12 5 M14 11A4 4 0 0 0 8 11L4 15A4 4 0 0 0 10 21L12 19",
    "star": "M12 1 Q12 11 23 12 Q12 13 12 23 Q12 13 1 12 Q12 11 12 1Z",
}


def ico(n):
    return (
        '<svg class="inkIcon '
        + n
        + '" viewBox="0 0 24 24" aria-hidden="true"><path d="'
        + icons[n]
        + '"/></svg>'
    )


plane = """<svg class="paperFlight" viewBox="0 0 216 110" aria-hidden="true"><path class="flightline" d="M4 95C46 110 104 72 97 53C89 29 54 51 77 66C101 82 155 56 179 24"/><g class="airmail"><path d="M157 25L207 4L193 52L181 33Z" fill="#ff795e" stroke="#fff" stroke-width="2.4"/><path d="M178 34L177 46L185 37L200 11Z" fill="#ffb895" stroke="none"/><path d="M178 34L200 11L184 37L177 46Z" fill="#fffcf6" stroke="none"/></g></svg>"""


def title(text):
    if "，" not in text:
        return text
    a, b = text.split("，", 1)
    return f'<span class="titleTop">{a}<span class="breakComma">，</span></span><span class="titleBottom">{b}</span>'


def jacket(a):
    name = escape(a["title"])
    cat = a["category"]
    d = a["date"]
    pic = a["cover"]
    return f'''<div class="mast jacket" id="opening" data-file="{a["file"]}">
<div class="jacketText"><div class="stamp"><a href="/blog/">{ico("arrow")}文章</a><span>/</span><a href="/categories/{quote(cat)}/">{cat}</a></div>
<h1>{title(name)}</h1>
<div class="byline"><time datetime="{d}">{ico("date")}{d.replace("-", ".")}</time><span>{ico("words")}{a["n"]:,} 字</span><span>{ico("clock")}约 {math.ceil(a["n"] / 330)} 分钟</span></div></div>
<button class="artwork" type="button" aria-label="放大封面" aria-haspopup="dialog"><img src="{pic}" alt="" width="1200" height="800" fetchpriority="high"><span>{ico("zoom")}</span></button>
{plane}<i class="mastStars" aria-hidden="true">{ico("star")}{ico("star")}</i></div>'''


def reader(s, post, posts):
    start = s.index('<main id="book">')
    s = (
        s[:start]
        + '<main id="book">'
        + jacket(post)
        + '<div class="column"><article class="folio" aria-label="'
        + escape(post["title"])
        + '">'
        + s[s.index('<div class="prose">', start) :]
    )
    s = s.replace(
        '<div class="endmark"><span>✦</span>', f'<div class="endmark">{ico("star")}'
    )
    s = s.replace(
        '<button id="copy">复制链接', f'<button id="copy">{ico("share")}复制链接'
    )
    for p in posts:
        u = "/posts/" + p["id"] + "/"
        s = s.replace(
            f'<a class="glass" href="{u}"><small>',
            f'<a class="glass" href="{u}"><img src="{p["cover"]}" loading="lazy" alt=""><small>',
        )
    s = re.sub(
        r"(<h2 [^>]+>)([一二三四五六七八九十]+、)",
        r'\1<span class="hanOrder">\2</span>',
        s,
    )
    s = s.replace(
        '<div class="codehead"><b>',
        '<div class="codehead"><b><span aria-hidden="true">&lt;/&gt;</span>',
    )
    s = s.replace("el&&!el.closest('dialog')", "el&&!el.closest('dialog,.artwork')")
    mark = '<button id="openToc"'
    dialog = f'''<dialog id="artZoom" aria-label="文章封面" data-lenis-prevent><button type="button" data-close aria-label="关闭封面">{ico("close")}</button><img alt="{escape(post["title"])}封面"></dialog>'''
    assert mark in s
    s = s.replace(mark, dialog + "<script>" + read("jacket.js") + "</script>" + mark)
    s = s.replace(
        "</style><header>",
        "</style><style>" + read("journal.css") + "</style><header>",
        1,
    )
    assert "#book .jacketText" in s
    return s


def listing(s, posts):
    s = s.replace("<main>", '<main id="journalShelf">', 1)
    s = s.replace('<main class="">', '<main id="journalShelf">', 1)
    assert 'id="journalShelf"' in s
    for a in posts:
        t = escape(a["title"])
        s = s.replace("<h2>" + t + "</h2>", f"<h2>{title(t)}</h2>")
        s = s.replace(
            f"<time>{a['date']}</time>", f"<time>{a['date'].replace('-', '.')}</time>"
        )
    s = s.replace(
        '<span class="jump">阅读全文</span>',
        '<span class="jump">阅读全文</span>' + plane,
        1,
    )
    return s.replace("</head>", "<style>" + read("shelf.css") + "</style></head>")
