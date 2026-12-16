
const $=s=>document.querySelector(s), icons={
search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',menu:'M3 6h18M3 12h18M3 18h18',
arrow:'M3 12h17m-6-6 6 6-6 6',up:'M5 19 19 5M6 5h13v13',mail:'M3 5h18v14H3ZM3 6l9 7 9-7',rss:'M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9M5 19h.5v.5H5Z',git:'M9 22v-4c-4 1-4-2-6-2m12 6v-4q0-2-1-2c7-1 8-7 5-10l-.3-4-4 2q-3-1-6 0l-4-2L5 6c-3 3-2 9 5 10q-1 0-1 2',
shuffle:'M3 6h3c4 0 8 12 12 12h3m-3-3 3 3-3 3M3 18h3l3-3m6-7 2-2h4l-3-3m3 3-3 3',pen:'M3 21l2-6L17 3q1-1 3 1t1 3L9 19ZM14 6l4 4M14 21h7',pic:'M3 4h18v16H3ZM3 17l6-6 5 5 3-3 4 4M15 8h1v1h-1Z',music:'M9 17V5l11-2v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',play:'M7 4l13 8-13 8Z',pause:'M8 5v14M16 5v14',prev:'M4 9a9 9 0 1 1 0 7M4 4v5h5M9 12v3m4-3h2v3h-2Z',next:'M20 9a9 9 0 1 0 0 7M20 4v5h-5M9 12v3m4-3h2v3h-2Z'}
function icon(k){return '<svg viewBox="0 0 24 24" style="display:block"><path d="'+icons[k]+'"/></svg>'}
document.querySelectorAll('[data-i]').forEach(e=>e.innerHTML=icon(e.dataset.i))
const api='/api/siwu/',photo=(id,size='thumb')=>api+'images/'+id+'?size='+size
const bg=$('#scene')
let thumbs=[],posts=[]
const postCovers={}
function render(el,items){
 el.replaceChildren()
 const home=el.id==='posts'
 for(const [i,[title,slug,date,category]] of items.entries()){
 const a=document.createElement('a');a.className='post';a.href='/posts/'+encodeURIComponent(slug)+'/'
 const time=document.createElement('time'),imageURL=postCovers[slug]||thumbs[i%thumbs.length]
 time.textContent=date
 if(home){
 const num=document.createElement('span'),details=document.createElement('div'),titleEl=document.createElement('strong'),type=document.createElement('small'),arrow=document.createElement('i')
 num.className='ordinal';num.textContent=String(i+1).padStart(2,'0')
 titleEl.textContent=title;type.textContent=category||'文章';details.append(titleEl,type);arrow.textContent='↗';a.append(num,details,time,arrow)
 const folio=$('.folio')
 a.onpointerenter=e=>{
 const rect=a.getBoundingClientRect();a.style.setProperty('--from',e.clientY>rect.top+rect.height/2?'100%':'0%')
 if(e.pointerType!=='mouse'||innerWidth<950||reduced)return
 folio.querySelector('img').src=imageURL;folio.querySelector('span').textContent=category+'　/　'+date
 folio.classList.add('active');a.onpointermove(e)
 }
 a.onpointermove=e=>{
 if(!folio.classList.contains('active'))return
 const r=a.getBoundingClientRect()
 folio.style.transform='translate3d('+(r.left+r.width*.555+e.clientX*.024)+'px,'+(Math.min(innerHeight-160,Math.max(110,e.clientY)) - folio.offsetHeight/2)+'px,0) rotate('+(i%2?5:-5)+'deg)'
 }
 a.onpointerleave=()=>folio.classList.remove('active')
 a.onclick=e=>{
 if(innerWidth<850||reduced||!imageURL||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
 e.preventDefault();const frame=document.createElement('img');frame.src=imageURL
 const r=(folio.classList.contains('active')?folio:a).getBoundingClientRect()
 Object.assign(frame.style,{position:'fixed',objectFit:'cover',inset:0,width:'100%',height:'100%',zIndex:50,pointerEvents:'none'})
 document.body.append(frame)
 const cx=r.x+r.width/2,cy=r.y+r.height/2
 frame.animate([{clipPath:'circle(0px at '+cx+'px '+cy+'px)'},{clipPath:'circle(150vmax at '+cx+'px '+cy+'px)'}],{duration:470,easing:'cubic-bezier(.55,.02,.25,1)',fill:'both'})
 setTimeout(()=>{location.assign(a.href);setTimeout(()=>frame.remove(),1000)},390)
 window.addEventListener('pageshow',()=>{frame.remove();a.onpointerleave()},{once:true})
 }
 }else{const img=new Image();img.src=imageURL;img.alt='';a.append(img,title,time)}
 el.append(a)
 }
 if(!items.length)el.textContent='没有匹配的文章'
}
async function init(){

 document.body.classList.toggle('dark',(()=>{const x=sessionStorage.getItem('siwu-tone'),h=new Date().getHours();return x?x==='dark':h<6||h>=18})())
 const get=path=>fetch(api+path).then(r=>r.json())
 const data=await get('images?limit=12').catch(()=>({images:[]}))
 thumbs=data.images.map(i=>photo(i.id))
 if(!thumbs.length)thumbs=['/favicon/siwu-plane.svg']
 document.querySelectorAll('.stack img').forEach((img,i)=>img.src=thumbs[(4+i)%thumbs.length])
 render($('#posts'),posts.slice(0,4))
}
init()
function focusMode(on){
 document.body.classList.toggle('focus',on)
 document.querySelectorAll('header,.hero>div:first-child,.wrap>section,#stops,footer').forEach(e=>e.inert=on)
 $('#focus').title=on?'退出纯壁纸':'查看纯壁纸'
 $('#focus').setAttribute('aria-label',$('#focus').title)
}
$('#focus').onclick=()=>focusMode(!document.body.classList.contains('focus'))
document.addEventListener('keydown',e=>{if(e.key==='Escape')focusMode(false)})
fetch('/rss.xml?v=sections2').then(r=>r.text()).then(xml=>{
 const items=[...new DOMParser().parseFromString(xml,'application/xml').querySelectorAll('item')]
 const fresh=items.map(item=>{
 const val=k=>item.querySelector(k)?.textContent||''
 const slug=new URL(val('link'),location.href).pathname.split('/posts/')[1]?.replace(/\/$/,'')
 const day=new Date(val('pubDate')).toISOString().slice(5,10).replace('-','.')
 return [val('title'),slug,day,posts.find(p=>p[1]===slug)?.[3]||val('category')]
 }).filter(p=>p[1])
 if(fresh.length&&fresh.every(p=>postCovers[p[1]])){posts=fresh;if(thumbs.length)render($('#posts'),posts.slice(0,4))}
}).catch(()=>{})

$('#menu').onclick=()=>$('nav').classList.toggle('open')
$('#search').onclick=()=>{$('dialog:not(#viewer)').showModal();$('#query').value='';$('#query').oninput()}
$('#query').oninput=()=>render($('#results'),posts.filter(p=>p.join(' ').toLowerCase().includes($('#query').value.trim().toLowerCase())))
const song=$('#song'),play=$('#play'),seek=$('#seek')
play.onclick=()=>song.paused?song.play().catch(()=>$('#clock').textContent='无法播放'):song.pause()
song.onplay=song.onpause=()=>{play.innerHTML=icon(song.paused?'play':'pause');$('.disc').style.animationPlayState=song.paused?'paused':'running'}
song.ontimeupdate=()=>{let s=Math.floor(song.currentTime);$('#clock').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');seek.value=1000*song.currentTime/song.duration||0}
seek.oninput=()=>{if(song.duration)song.currentTime=seek.value*song.duration/1000}
$('#prev').onclick=()=>song.currentTime=Math.max(0,song.currentTime-10)
$('#next').onclick=()=>song.currentTime+=10
