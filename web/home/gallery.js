const film=$('#film'),strip=$('#strip'),viewer=$('#viewer'),desk=$('#desk'),letter=$('#letter'),clamp=v=>Math.min(1,Math.max(0,v))
const photos=[]
function fillFilm(list){
 film.hidden=!list.length;syncSections();if(!list.length)return;requestAnimationFrame(()=>lastScroll=-1)
 for(const [i,url] of list.entries()){
 const card=document.createElement('button'),img=new Image(),caption=document.createElement('span')
 img.src=url;img.alt='相册照片 '+(i+1);img.loading='lazy'
 caption.textContent='SIWU　/　0'+(i+1)+'　　　　↗'
 card.className='print';card.append(img,caption);strip.append(card);photos.push(card)
 card.onclick=()=>{viewer.querySelector('img').src=url.replace('size=small','size=large');viewer.showModal();smooth?.stop()}
 card.onfocus=()=>{if(card.matches(':focus-visible'))positionFilm(i)}
 }
 $('.meter b:last-of-type').textContent='0'+list.length
}
viewer.onclick=e=>{if(e.target.tagName!=='IMG')viewer.close()}
viewer.onclose=()=>smooth?.start()
viewer.oncancel=()=>smooth?.start()
let publicEmail='hello@example.com'
function multiline(element,value){
 const parts=value.split('\n')
 element.replaceChildren()
 parts.forEach((v,i)=>{if(i)element.append(document.createElement('br'));element.append(document.createTextNode(v))})
}
function applyHome(h){
 $('.hero .eyebrow').textContent=h.eyebrow
 multiline($('.hero p'),h.quote);multiline($('.bioType p'),h.bio)
 if(h.portrait)$('#portraitPic').src=photo(h.portrait,'small')
 for(const [id,title] of [['journal',h.journalTitle],['film',h.albumTitle],['desk',h.linksTitle]]){
  const el=$('#'+id+' .filmHead h3')
  if(el?.firstChild?.nodeType===3)el.firstChild.textContent=title+' '
 }
 $('.letterText h3').textContent=h.contactTitle
 multiline($('.letterText p'),h.contact)
 publicEmail=h.email
 $('#copyMail').textContent=publicEmail+'　⧉'
 $('#emailLink').href=$('.social a[href^="mailto:"]').href='mailto:'+publicEmail
 $('.social a[data-i="git"]').href=$('.address a:first-of-type').href=h.github
 $('.address a:last-of-type').href=h.bilibili
 fillFilm(h.gallery.map(id=>photo(id,'small')))
 window.ScrollTrigger?.refresh()
}
window.siwuHomepage=fetch(api+'homepage',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()})
window.siwuHomepage.then(applyHome).catch(()=>{
 if(!photos.length)fetch(api+'images?limit=5').then(r=>r.json()).then(d=>fillFilm(d.images.map(a=>photo(a.id,'small')))).catch(()=>fillFilm([]))
})

function bookmarks(groups){
 desk.hidden=!groups.length;syncSections()
 const tabs=$('#groups'),shelf=$('#shelf')
 tabs.replaceChildren()
 groups.forEach((g,i)=>{
 const tab=document.createElement('button');tab.textContent=g.name;tabs.append(tab)
 tab.onclick=()=>{
 for(const el of tabs.children){el.classList.toggle('active',el===tab);el.setAttribute('aria-pressed',el===tab)}
 shelf.replaceChildren()
 for(const [j,item] of g.items.entries()){
 if(!/^https?:\/\//i.test(item.url))continue
 const link=document.createElement('a');link.href=item.url;link.target='_blank';link.rel='noopener noreferrer'
 for(const [tag,val] of [['small',new URL(item.url).hostname],['b',item.title],['span',item.desc]]){
 const node=document.createElement(tag);node.textContent=val;link.append(node)
 }
 shelf.append(link)
 if(!reduced)link.animate([{opacity:0,transform:'translateY(26px) rotate(2deg)'},{opacity:1,transform:'none'}],{duration:450,delay:j*65,easing:'ease-out',fill:'backwards'})
 }
 }
 if(!i)tab.click()
 })
}
fetch(api+'links',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(data=>bookmarks(data.groups)).catch(()=>bookmarks([{"name":"代码与文档","desc":"托管项目、查阅 Web 标准","items":[{"title":"GitHub","url":"https://github.com","desc":"浏览开源仓库，管理代码与协作开发"},{"title":"MDN Web Docs","url":"https://developer.mozilla.org","desc":"查阅 HTML、CSS 与 JavaScript 用法"}]},{"name":"前端框架","desc":"搭建网站、编写组件和样式","items":[{"title":"Astro","url":"https://astro.build","desc":"用 Markdown 和组件构建内容型网站"},{"title":"Svelte","url":"https://svelte.dev","desc":"编写交互组件，构建前端应用"},{"title":"Tailwind CSS","url":"https://tailwindcss.com","desc":"用工具类组合布局、颜色和间距"}]},{"name":"图标素材","desc":"搜索图标与矢量素材","items":[{"title":"Iconify","url":"https://icon-sets.iconify.design","desc":"跨图标集搜索，复制 SVG 或组件代码"},{"title":"iconfont","url":"https://www.iconfont.cn","desc":"查找矢量图标，管理项目图标库"}]},{"name":"图像工具","desc":"压缩、转换和生成图片","items":[{"title":"Squoosh","url":"https://squoosh.app","desc":"对比压缩效果，转换图片格式"},{"title":"TinyPNG","url":"https://tinypng.com","desc":"批量压缩图片，减小文件体积"},{"title":"Carbon","url":"https://carbon.now.sh","desc":"把代码片段排成便于分享的图片"}]},{"name":"博客主题","desc":"Firefly 源码和配置指南","items":[{"title":"Firefly","url":"https://github.com/CuteLeaf/Firefly","desc":"查看 Astro 博客主题的源码与版本更新"},{"title":"Firefly Docs","url":"https://docs-firefly.cuteleaf.cn","desc":"查阅 Firefly 的安装和配置指南"}]}]))
$('#homeward').onclick=()=>jump(0)
const trail=$('#comet'),brush=trail.getContext('2d'),pen=fine&&!reduced,root=document.documentElement
if(fine){
 const halo=document.createElement('div')
 halo.id='halo';halo.setAttribute('aria-hidden','true');document.body.append(halo)
 const outline=document.createElement('div')
 outline.id='frame';outline.setAttribute('aria-hidden','true');document.body.append(outline)
 let cx=0,cy=0,fx=0,fy=0,fw=24,fh=24,fr=12,task=0,active=null
 function paint(){
  task=0
  if(!root.classList.contains('haloOn'))return
  const el=document.elementFromPoint(cx,cy)?.closest('button:not(:disabled),a,input[type=range],summary,[role=button]')
  const btn=el&&!el.closest('dialog,#posts,.portrait,#stops,.print,.turnplate')?el:null
  let x=cx,y=cy,w=24,h=24,r=12
  if(btn){
   const b=btn.getBoundingClientRect()
   x=b.left+b.width/2;y=b.top+b.height/2;w=b.width+8;h=b.height+8
   const radius=getComputedStyle(btn).borderTopLeftRadius
   r=radius.includes('%')?Math.min(w,h)/2:Math.min(w/2,h/2,parseFloat(radius)+4||12)
   if(r<=4)r=Math.min(14,h/2)
  }
  if(btn!==active){active=btn;outline.classList.toggle('fit',!!btn)}
  const ease=(a,b)=>reduced||Math.abs(a-b)<.18?b:a+(b-a)*.32
  fw=ease(fw,w);fh=ease(fh,h);fr=ease(fr,r)
  fx=btn||fw!==24?ease(fx,x):x;fy=btn||fh!==24?ease(fy,y):y
  Object.assign(outline.style,{width:fw+'px',height:fh+'px',borderRadius:fr+'px',transform:'translate3d('+(fx-fw/2)+'px,'+(fy-fh/2)+'px,0)'})
  if(btn||fw!==w||fh!==h||fr!==r||fx!==x||fy!==y)schedule()
 }
 function schedule(){if(!task)task=requestAnimationFrame(paint)}
 addEventListener('scroll',schedule,{passive:true})
 addEventListener('resize',schedule)
 const off=()=>{root.classList.remove('haloOn');halo.className='';outline.className='';active=null;fw=fh=24;fr=12}
 const move=e=>{
  if(e.pointerType!=='mouse')return off()
  halo.style.transform='translate3d('+e.clientX+'px,'+e.clientY+'px,0)'
  cx=e.clientX;cy=e.clientY;if(!root.classList.contains('haloOn')){fx=cx;fy=cy}root.classList.add('haloOn');schedule()
 }
 document.addEventListener('pointermove',move,{passive:true})
 document.addEventListener('pointerover',move,{passive:true})
 document.addEventListener('pointerdown',e=>{move(e);halo.classList.add('down');outline.classList.add('press')})
 addEventListener('pointerup',()=>{halo.classList.remove('down');outline.classList.remove('press')})
 document.addEventListener('pointerleave',off)
 addEventListener('blur',off)
 addEventListener('keydown',e=>{if(e.key==='Tab')off()})
}
let points=[],lastScroll=-1
function resizeTrail(){trail.width=innerWidth;trail.height=innerHeight;lastScroll=-1}
resizeTrail();addEventListener('resize',resizeTrail)
if(pen)addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||!e.target.closest('.hero')||e.target.closest('button,a,input')||document.body.classList.contains('focus'))return
 const now=performance.now(),prev=points.at(-1)
 if(prev&&(now-prev.time<85||Math.hypot(e.clientX-prev.x,e.clientY-prev.y)<52))return
 points.push({x:e.clientX,y:e.clientY,time:now})
 if(points.length>5)points.shift()
})
function drawTrail(now){
 if(!points.length)return
 brush.clearRect(0,0,innerWidth,innerHeight)
 points=points.filter(p=>now-p.time<820)
 for(const p of points){
 const a=clamp((now-p.time)/820)
 brush.globalAlpha=.62*Math.sin(a*Math.PI)
 brush.fillStyle=document.body.classList.contains('dark')?'#fff3da':'#ea765b'
 brush.fillRect(p.x-1,p.y+9*a-1,2,2)
 brush.font='12px Georgia'
 brush.fillText('✦',p.x-5,p.y+4+9*a)
 }
}
const sound=$('#sound'),bio=$('#bio'),sleeve=$('.envelope'),mail=$('.mailcard'),shelf=$('#shelf'),bar=$('#flight'),plane=$('.wayline'),stage=$('#stops'),pin=$('.pin')
const sections=[$('.hero'),bio,$('#journal'),film,sound,desk,letter]
const labels=['首页','关于','文章','相册','音乐','书签','联系']
sections.forEach((el,i)=>{
 const b=document.createElement('button');b.setAttribute('aria-label',labels[i]);b.title=labels[i];stage.append(b)
 b.onclick=()=>jump(el.offsetTop+(el===film?Math.max(0,film.offsetHeight-innerHeight)*.5:0))
})

$('.vinylBadge').onclick=e=>{e.preventDefault();jump(sound.offsetTop)}
$('#copyMail').onclick=async()=>{
 try{await navigator.clipboard.writeText(publicEmail);$('#copyMail').textContent='邮箱已复制 ✓';setTimeout(()=>$('#copyMail').textContent=publicEmail+'　⧉',1800)}catch{prompt('复制邮箱地址',publicEmail)}
}
$('#emailLink').addEventListener('click',()=>{
 if(!reduced)plane.animate([{opacity:1,transform:'translate(32vw,55vh) rotate(-30deg)'},{opacity:0,transform:'translate(105vw,-5vh) rotate(-12deg)'}],{duration:850,easing:'ease-in'})
})
const visual=$('#soundWave'),paintAudio=visual.getContext('2d')
let ac,analyser,freq
function audioSetup(){
 if(!window.AudioContext||ac)return
 try{
 ac=new AudioContext();analyser=ac.createAnalyser();analyser.fftSize=512;analyser.smoothingTimeConstant=.81
 const input=ac.createMediaElementSource(song);input.connect(ac.destination);input.connect(analyser)
 freq=new Uint8Array(analyser.frequencyBinCount)
 }catch{analyser=null}
}
play.addEventListener('click',()=>{audioSetup();if(ac?.state==='suspended')ac.resume()},{capture:true})
$('#spin').onclick=()=>play.click()
$('#loop').onclick=()=>{$('#loop').setAttribute('aria-pressed',song.loop=!song.loop)}
$('#mute').onclick=()=>{$('#mute').setAttribute('aria-pressed',song.muted=!song.muted)}
function timestamp(t){return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')}
function syncSong(){
 sound.classList.toggle('live',!song.paused)
 if(isFinite(song.duration)){$('#total').textContent=timestamp(song.duration);sound.style.setProperty('--angle',13+song.currentTime/song.duration*20+'deg')}
 drawSound()
}
for(const ev of ['play','pause','timeupdate','loadedmetadata','ended'])song.addEventListener(ev,syncSong)
function drawSound(){
 const c=paintAudio;c.clearRect(0,0,720,92)
 if(analyser&&!song.paused)analyser.getByteFrequencyData(freq)
 for(let i=0;i<60;i++){
 const u=i/60,level=analyser&&!song.paused?freq[Math.floor(1+u*u*116)]/255:0
 const h=5+Math.max(level*82,Math.abs(Math.sin(i*7.3)*Math.cos(i*.182))*26)
 c.fillStyle=u<song.currentTime/song.duration?'#ffac8b':'#fff8e5c2';c.beginPath();c.roundRect(i*12,46-h/2,6,h,3);c.fill()
 }
}
syncSong()
let drag=null,skipOpen=false,activePhoto=0
function positionFilm(i){
 if(!photos.length)return
 const dest=Math.min(photos.length-1,Math.max(0,i))
 if(reduced||innerHeight<=490){photos[dest].focus();return}
 const target=film.offsetTop+(.18+.64*dest/Math.max(1,photos.length-1))*(film.offsetHeight-innerHeight)
 if(smooth)smooth.scrollTo(target,{duration:.65,force:true});else scrollTo(0,target)
}
$('#earlier').onclick=()=>positionFilm((activePhoto+photos.length-1)%photos.length)
$('#later').onclick=()=>positionFilm((activePhoto+1)%photos.length)
strip.addEventListener('pointerdown',e=>{
 if(e.button!==0||reduced||innerHeight<=490||!e.target.closest('button'))return
 drag={x:e.clientX,y:e.clientY,dx:0,id:e.pointerId,i:activePhoto};skipOpen=false
})
strip.addEventListener('pointermove',e=>{
 if(!drag||drag.id!==e.pointerId)return
 const diff=e.clientX-drag.x
 if(!skipOpen){
 if(Math.abs(diff)<8||Math.abs(diff)<Math.abs(e.clientY-drag.y))return
 strip.setPointerCapture(e.pointerId);strip.classList.add('dragging');skipOpen=true
 }
 drag.dx=diff;lastScroll=-1
})
function endDrag(e){
 if(!drag)return
 const d=drag;drag=null;strip.classList.remove('dragging')
 if(skipOpen&&e.type!=='pointercancel')positionFilm(d.i+(Math.abs(d.dx)>22?-Math.sign(d.dx):0))
 lastScroll=-1;setTimeout(()=>skipOpen=false,180)
}
addEventListener('pointerup',endDrag);addEventListener('pointercancel',endDrag)
strip.addEventListener('click',e=>{if(skipOpen){e.stopImmediatePropagation();e.preventDefault()}},true)
strip.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();positionFilm(activePhoto+(e.key==='ArrowLeft'?-1:1))}}
const dotButtons=[...stage.children]
let activeSection=-1
function syncSections(){
 let n=0
 sections.forEach((el,i)=>{
  dotButtons[i].hidden=el.hidden
  if(el.hidden)return
  const label=el.querySelector('.filmHead small,.letterText small')
  if(label)label.textContent=label.textContent.replace(/^\d+/,String(n).padStart(2,'0'))
  n++
 })
 activeSection=-1;lastScroll=-1
}
function layoutScroll(now){
 if(pen)drawTrail(now)
 const h=innerHeight,w=innerWidth,scroll=scrollY
 if(!song.paused&&!reduced&&Math.abs(scroll-sound.offsetTop)<h)drawSound()
 if(lastScroll===scroll)return
 lastScroll=scroll
 bar.style.transform='scaleX('+scroll/Math.max(1,root.scrollHeight-h)+')'
 const mid=scroll+h*.46
 let index=0;sections.forEach((el,i)=>{if(!el.hidden&&el.offsetTop<=mid)index=i})
 if(index!==activeSection){dotButtons.forEach((b,i)=>b.setAttribute('aria-current',i===index));activeSection=index}
 if(reduced)return
 const f=film.getBoundingClientRect(),p=clamp(-f.top/Math.max(1,f.height-h)),spread=clamp((p+.18)/.36),idx=clamp((p-.18)/.64)*(photos.length-1)
 if(h>490&&f.top<h&&f.bottom>0&&photos.length){
 const step=w<751?w*.51:Math.min(.251*w,.415*h)
 activePhoto=Math.round(idx)
 const pos=drag&&skipOpen?drag.i-drag.dx/step:idx
 photos.forEach((el,i)=>{
 const delta=i-pos,d=Math.min(1,Math.abs(delta)),fan=(i-2)*Math.min(.165*w,.27*h),late=clamp((p-.83)/.17)
 const horizontal=(1-spread)*fan+spread*delta*step
 const angle=(1-spread)*(i-2)*12+spread*Math.max(-12,Math.min(12,delta*7))
 el.style.transform='translate3d('+horizontal+'px,'+((1-spread)*Math.abs(i-2)*h*.052+spread*d*25+late*late*h*(i%2?-.55:.65))+'px,0) rotate('+(angle+late*7*i)+'deg) scale('+(1-.15*d*spread)+')'
 el.style.zIndex=10-Math.round(2*Math.abs((1-spread)*2+spread*pos-i))+''
 })
 $('.meter b').textContent='0'+(activePhoto+1)
 $('.meter span').style.transform='scaleX('+(.05+.95*idx/Math.max(1,photos.length-1))+')'
 }
 const visible=sections.filter(el=>!el.hidden)
 const segment=Math.max(0,visible.findIndex((v,i)=>i===visible.length-1||visible[i+1].offsetTop>scroll))
 const a=visible[segment],end=visible[segment+1],t=clamp((scroll-a.offsetTop)/Math.max(1,(end?.offsetTop||root.scrollHeight-h)-a.offsetTop))
 const way=[[.34,.30],[(w<=750 ? .83 : .455),.27],[.835,.14],[.72,.155],[.525,.25],[.69,.14],[.68,.26],[.93,.06]]
 for(let i=sections.length-1;i>=0;i--)if(sections[i].hidden)way.splice(i,1)
 const from=way[segment],to=way[segment+1],move=a===film?clamp((t-.65)/.35):t
 function path(u){
 const sweep=Math.sin(u*Math.PI),side=segment%2?1:-1
 return [(from[0]+(to[0]-from[0])*u+side*sweep*.14)*w,(from[1]+(to[1]-from[1])*u+sweep*.42)*h]
 }
 const [ax,ay]=path(move),[bx,by]=path(move+.004)
 plane.style.transform='translate3d('+ax+'px,'+ay+'px,0) rotate('+Math.atan2(by-ay,bx-ax)+'rad)'
 const fade=clamp(scroll/(h*.18))
 plane.style.opacity=fade*(1-clamp((segment===visible.length-1?t:0)*1.7))*(w<751?.72:1)
 jet.style.opacity=1-fade
}
function tick(now){layoutScroll(now);requestAnimationFrame(tick)}
requestAnimationFrame(tick)
new ResizeObserver(()=>{lastScroll=-1}).observe(document.body)
if(!reduced&&window.gsap&&window.ScrollTrigger){
 gsap.registerPlugin(ScrollTrigger)
 smooth?.on('scroll',ScrollTrigger.update)
 const enterScene=(trigger,start,end)=>gsap.timeline({defaults:{ease:'none'},scrollTrigger:{trigger,start,end,scrub:.38,invalidateOnRefresh:true}})
 enterScene(bio,'top 97%','top 13%').from('.portrait',{y:130,rotation:-17,opacity:0,duration:1}).from('.tape,.vinylBadge',{opacity:0,y:-38,scale:1.3,duration:.34},.76).from('.bioType>*',{opacity:0,y:55,stagger:.1,duration:.56},.22)
 enterScene(bio,'top bottom','bottom top').fromTo('.airType',{xPercent:7},{xPercent:-18})
 enterScene('#journal','top 92%','top 23%').from('#journal .filmHead',{y:40,opacity:0}).from('#posts',{clipPath:'inset(0 0 100% 0)',duration:1},.12)
 enterScene(sound,'top bottom','bottom top').fromTo('#room',{yPercent:-6},{yPercent:6})
 enterScene(sound,'top 95%','top 16%').from('.deck',{rotation:-23,xPercent:-18,opacity:0}).from('.songtext',{y:60,opacity:0},.1)
 enterScene(desk,'top 94%','top 25%').from('#shelf',{y:80,opacity:0})
 enterScene(letter,'top 92%','top 12%').fromTo('.flap',{rotationX:0},{rotationX:175,duration:.5}).fromTo('.pocket',{scaleY:1},{scaleY:.34,duration:.6},.2).fromTo(mail,{yPercent:20,rotation:3,opacity:0},{yPercent:-20,rotation:0,opacity:1,duration:.8},.26).from('.stamp',{scale:1.8,opacity:0,duration:.2},.95)
}
// Only published records can populate the home player.
;(()=>{
 const picker=$('#recordPicker'),mini=$('#mini'),badge=$('.vinylBadge')
 syncSections()
 const notice=$('#trackStatus')
 song.addEventListener('error',()=>{if(song.getAttribute('src'))notice.textContent='无法播放这首歌，请换一首或稍后重试'})
 song.addEventListener('playing',()=>notice.textContent='')
 fetch('/api/siwu/music',{cache:'no-store'}).then(r=>r.json()).then(({tracks})=>{
  if(!Array.isArray(tracks)||!tracks.length)return
  const n=tracks.length
  let current=0
  function selectTrack(index,start=false){
   current=(index+n)%n
   const t=tracks[current],base='/api/siwu/music/'+t.id
   song.pause();notice.textContent=''
   seek.value=0;$('#clock').textContent='0:00';$('#total').textContent='–:––'
   sound.style.setProperty('--angle','13deg')
   $('#trackName').textContent=t.title;$('#performer').textContent=t.artist
   $('#performer').hidden=!t.artist;$('#miniTitle').textContent=t.title
   mini.setAttribute('aria-label','播放或暂停音乐 · '+t.title)
   picker.value=String(current)
   const art=t.art?base+'/cover?v='+t.art:'/favicon/siwu-plane.svg'
   for(const img of [$('#cover'),$('#mini img'),$('.vinylBadge img')])img.src=art
   song.src=base+'/audio'
   if(start)play.click()
  }
  tracks.forEach((t,i)=>picker.add(new Option((i+1)+' / '+n+'　'+t.title+(t.artist?' · '+t.artist:''),i)))
  $('#recordBar').hidden=n<2
  picker.onchange=()=>selectTrack(Number(picker.value),true)
  $('#trackBefore').onclick=()=>selectTrack(current-1,true)
  $('#trackAfter').onclick=()=>selectTrack(current+1,true)
  song.addEventListener('ended',()=>{if(!song.loop&&current+1<n)selectTrack(current+1,true)})
  selectTrack(0)
  sound.hidden=mini.hidden=badge.hidden=false
  syncSections()
  activeSection=-1;lastScroll=-1
  window.ScrollTrigger?.refresh()
 }).catch(()=>{})
})()
