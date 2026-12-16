(()=>{
const base='/'
const sections=[
 {label:'首页',icon:'home',url:base,group:'站内',caption:'回到十五的主页'},
 {label:'文章',icon:'pen',url:base+'blog/',group:'站内',caption:'随笔、设计与运维'},
 {label:'相册',icon:'pic',url:base+'album/',group:'站内',caption:'随手拍的，随手存的'},
 {label:'书签',icon:'book',url:base+'booknav/',group:'站内',caption:'常去的网站和工具'},
 {label:'关于',icon:'user',url:base+'about/',group:'站内',caption:'关于十五和这个站'},
 {label:'时间归档',icon:'calendar',url:base+'archive/',group:'站内',caption:'按时间翻阅文章',extra:true},
 {label:'RSS 订阅',icon:'rss',url:'/rss.xml',group:'订阅与联系',caption:'用阅读器订阅文章',extra:true},
 {label:'GitHub',icon:'code',url:'https://github.com/',group:'订阅与联系',caption:'代码与开源项目',extra:true},
 {label:'哔哩哔哩',icon:'tv',url:'https://www.bilibili.com/',group:'订阅与联系',caption:'视频与日常',extra:true},
 {label:'写邮件',icon:'mail',url:'mailto:hello@example.com',group:'订阅与联系',caption:'打开邮件应用',extra:true}
]
const paths={
 home:'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 pen:'M4 20l1-5L17 3q1-1 3 1t1 3L9 19ZM14 6l4 4M13 21h8',
 pic:'M3 4h18v16H3ZM3 17l6-6 5 5 3-3 4 4M15 8h1v1h-1Z',
 book:'M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1ZM9 8h6',
 user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21c0-9 16-9 16 0',
 calendar:'M3 6h18v15H3ZM3 11h18M8 3v5m8-5v5m-9 7h2m4 0h2',
 rss:'M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9M5 19h.5v.5H5Z',
 code:'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',
 tv:'M4 7h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V9q0-2 2-2ZM7 2l5 5 5-5M8 13v3m8-3v3',
 mail:'M3 5h18v14H3ZM3 6l9 7 9-7',
 grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 17.5h7M17.5 14v7',
 close:'M5 5l14 14M5 19 19 5'
}
const svg=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[k]||paths.grid)+'"/></svg>'
const el=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text)e.textContent=text;return e}
const header=document.querySelector('header'),nav=header.querySelector('nav'),menu=header.querySelector('#menu')
nav.className='routebar';nav.replaceChildren();nav.setAttribute('aria-label','主导航')
const panel=el('section','mapSheet'),groups=el('div','mapGroups'),preview=el('a','mapCover'),name=el('b',''),caption=el('span',''),toggle=el('button','mapToggle')
panel.hidden=true;panel.id='siteMap';panel.setAttribute('data-lenis-prevent','');panel.setAttribute('aria-label','探索站点')
const info={
 home:['主页','#375875','#e6aaa0'],
 pen:['文章列表','#513f64','#fac08a'],
 pic:['浏览相册','#146960','#b0ddbf'],
 book:['站点收藏','#86502f','#ffce89'],
 user:['关于十五','#644376','#e6bbe5'],
 calendar:['历史文章','#41567b','#accef7'],
 rss:['订阅源','#a34d18','#ffbd70'],
 code:['访问主页','#273e58','#99c3f4'],
 tv:['访问空间','#933a60','#ffa0b9'],
 mail:['发送邮件','#335b86','#ffcc9e']
}
const poster=el('div','mapPoster'),mark=el('div','mapMark'),kind=el('small','mapKind'),dest=el('span','mapAddress')
poster.setAttribute('aria-hidden','true')
poster.append(mark)
preview.append(poster,kind,name,caption,dest)
panel.append(groups,preview);header.append(panel)
toggle.innerHTML=svg('grid')+'探索';toggle.setAttribute('aria-controls',panel.id);menu.setAttribute('aria-controls',panel.id)
const current=sections.find(s=>s.url===location.pathname)||sections.find(s=>location.pathname.startsWith(base+'posts/')&&s.url===base+'blog/')
let visible=false,last=null
function display(item){
 if(!item||last===item)return
 last=item
 const [action,bg,accent]=info[item.icon]
 const u=new URL(item.url,location.origin)
 preview.style.setProperty('--routeBg',bg);preview.style.setProperty('--routeInk',accent)
 preview.dataset.place=item.icon
 mark.innerHTML=svg(item.icon)
 kind.textContent=action
 name.textContent=item.label+' ↗'
 caption.textContent=item.caption||''
 dest.textContent=u.protocol==='mailto:'?u.pathname:u.hostname+u.pathname.replace(/\/$/,'')
 preview.href=item.url
 preview.setAttribute('aria-label',item.label+'，'+dest.textContent)
 for(const a of groups.querySelectorAll('a'))a.classList.toggle('previewing',a.dataset.place===item.icon)
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)mark.animate([{opacity:0,transform:'scale(.8) rotate(-15deg)'},{opacity:1,transform:'scale(1) rotate(-6deg)'}],{duration:290,easing:'ease-out'})
}
function contacts(data){
 const author=document.querySelector('aside.profile img')
 if(author&&data.portrait)author.src='/api/siwu/images/'+encodeURIComponent(data.portrait)+'?size=small'
 for(const item of sections){
   if(item.icon==='mail'&&data.email){item.url='mailto:'+data.email;item.caption='打开邮件应用'}
   if(item.icon==='code'&&data.github){item.url=data.github;item.caption='代码与开源项目'}
   if(item.icon==='tv'&&data.bilibili)item.url=data.bilibili
   if(!['mail','code','tv'].includes(item.icon))continue
   const link=groups.querySelector('[data-place="'+item.icon+'"]')
   if(link)link.href=item.url
 }
 if(last){const selected=last;last=null;display(selected)}
}

function link(item,cls){
 const a=el('a',cls);a.href=item.url;a.dataset.place=item.icon;a.innerHTML=svg(item.icon);a.append(el('span','',item.label))
 if(item===current)a.setAttribute('aria-current','page')
 a.addEventListener('click',()=>setOpen(false))
 return a
}
const mains=sections.filter(s=>!s.extra).map(s=>link(s,'routeLink'))
nav.append(...mains,toggle)
for(const group of new Set(sections.map(s=>s.group))){
 const column=el('div','mapGroup');column.append(el('h3','',group))
 for(const item of sections.filter(s=>s.group===group)){
  const a=link(item,'mapLink')
  a.onmouseenter=a.onfocus=()=>display(item);column.append(a)
 }
 groups.append(column)
}
function setOpen(open){
 visible=open;panel.hidden=!open
 for(const btn of [toggle,menu])btn.setAttribute('aria-expanded',String(open))
 menu.innerHTML=open?svg('close'):svg('grid')
 menu.setAttribute('aria-label',open?'关闭导航':'探索站点')
 if(open){
  display(current||sections[0])
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)panel.animate([{opacity:0,transform:'translateY(-10px) scale(.98)'},{opacity:1,transform:'none'}],{duration:240,easing:'ease-out'})
 }
}
function fit(){
 const small=innerWidth<=900
 nav.hidden=small
 if(!small){
  const limit=header.clientWidth-2*Math.max(header.querySelector('.brand').offsetWidth,header.querySelector('.tools').offsetWidth)-44
  mains.forEach(a=>a.hidden=true)
  for(const a of mains){a.hidden=false;if(nav.offsetWidth>limit){a.hidden=true;break}}
  toggle.classList.toggle('containsPage',!!current&&!mains.some(a=>!a.hidden&&a.hasAttribute('aria-current')))
 }
}
toggle.onclick=menu.onclick=()=>setOpen(!visible)
document.addEventListener('pointerdown',e=>{if(visible&&!panel.contains(e.target)&&!toggle.contains(e.target)&&!menu.contains(e.target))setOpen(false)})
document.addEventListener('keydown',e=>{
 if(!visible)return
 if(e.key==='Escape'){setOpen(false);(nav.hidden?menu:toggle).focus()}
 else if((e.key==='ArrowDown'||e.key==='Tab'&&!e.shiftKey)&&[toggle,menu].includes(document.activeElement)){
 e.preventDefault();groups.querySelector('a')?.focus()
 }
})
document.addEventListener('focusin',e=>{if(visible&&!header.contains(e.target))setOpen(false)})
const data=window.siwuHomepage||fetch('/api/siwu/homepage',{cache:'no-store'}).then(r=>r.json())
 data.then(contacts).catch(()=>{})
 setOpen(false);fit();new ResizeObserver(fit).observe(header.querySelector('.tools'));addEventListener('resize',fit)
})()
