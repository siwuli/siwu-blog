"""一级分类由本站定义，标签由文章自由指定。"""

from collections import Counter
from html import escape
from urllib.parse import quote

# 名称、简介、图标
SECTIONS = {
    "技术": (
        "编程、工具与工程实践",
        "M7 6L1.5 12 7 18 M17 6L22.5 12 17 18 M14 3L10 21",
    ),
    "作品": (
        "独立项目与创作展示",
        "M12 2L22 7.5 12 13 2 7.5Z M2 12L12 17.5 22 12 M2 16.5L12 22 22 16.5",
    ),
    "生活": (
        "日常、旅行与兴趣爱好",
        "M3 8H7L9 5H15L17 8H21Q22 8 22 10V18Q22 20 20 20H4Q2 20 2 18V10Q2 8 3 8Z M16 13.5A4 4 0 1 1 8 13.5A4 4 0 1 1 16 13.5Z",
    ),
    "随笔": (
        "读书笔记与个人思考",
        "M4 16L17 3Q18 2 19 3L21 5Q22 6 21 7L8 20 3 21Z M14 6L18 10 M12 21H21",
    ),
}


def active(posts):
    used = {p["category"] for p in posts}
    if used - SECTIONS.keys():
        raise ValueError("未定义的文章分类 " + str(used - SECTIONS.keys()))
    return [c for c in SECTIONS if c in used]


def grid(posts):
    counts = Counter(p["category"] for p in posts)
    cards = []
    for c, (desc, icon) in SECTIONS.items():
        n = counts[c]
        body = f'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="{icon}"/></svg><small>{n} 篇</small><h2>{c}</h2><p>{desc}</p>'
        if n:
            cards.append(
                f'<a class="glass sectionCard" href="/categories/{quote(c)}/">{body}<i aria-hidden="true">↗</i></a>'
            )
        else:
            cards.append(f'<div class="glass sectionCard empty">{body}</div>')
    return '<div class="sectionGrid">' + "".join(cards) + "</div>"


def filter_bar(posts, cats):
    def opt(kind, key, count):
        prefix = "# " if kind == "tag" else ""
        return f'<option value="{kind}:{escape(key)}">{prefix}{escape(key)} ({count})</option>'

    tags = Counter(t for a in posts for t in a["tags"])
    counts = Counter(a["category"] for a in posts)
    options = (
        '<option value="">'
        + ("全部文章" if len(cats) > 1 else "全部标签")
        + "</option>"
    )
    if len(cats) > 1:
        options += (
            '<optgroup label="分类">'
            + "".join(opt("cat", c, counts[c]) for c in cats)
            + "</optgroup>"
        )
    options += (
        '<optgroup label="标签">'
        + "".join(opt("tag", t, n) for t, n in tags.most_common())
        + "</optgroup>"
    )
    return f"""<div class="line articleFilter"><output aria-live="polite" for="articleFilter">共 {len(posts)} 篇文章</output><label class="glass"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6H21M6 12H18M10 18H14"/></svg><select aria-label="筛选文章" id="articleFilter">{options}</select><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9L12 15 18 9"/></svg></label></div>"""


def setup(s, posts, cats):
    s = s.replace(
        '<div class="line"><div class="chips"></div></div>', filter_bar(posts, cats)
    )
    i = s.index("if($('.entry')||$('.timeline')){")
    j = s.index("if($('#wall')){", i)
    return (
        s[:i]
        + """{
 const field=$('#articleFilter'), count=$('.articleFilter output')
 const bySlug=new Map(data.map(p=>[p.id,p]))
 const links=[...document.querySelectorAll('a[data-cat]')]
 function showArticles(){
  const v=field.value,key=v.slice(4)
  for(const link of links){
   const post=bySlug.get(link.pathname.split('/').filter(Boolean).pop())
   link.hidden=v.startsWith('cat:')?post.category!==key:!!v&&!post.tags.includes(key)
  }
  const visible=links.filter(a=>!a.hidden)
  count.textContent='共 '+visible.length+' 篇文章'
  field.parentElement.classList.toggle('selected',!!v)
  reveal(visible)
 }
 field.addEventListener('change',showArticles)
 if(field.value)showArticles()
 addEventListener('pageshow',e=>{if(e.persisted)showArticles()})
}
"""
        + s[j:]
    )
