const $=s=>document.querySelector(s), icons={
search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',menu:'M3 6h18M3 12h18M3 18h18',
arrow:'M3 12h17m-6-6 6 6-6 6',up:'M5 19 19 5M6 5h13v13',mail:'M3 5h18v14H3ZM3 6l9 7 9-7',rss:'M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9M5 19h.5v.5H5Z',git:'M9 22v-4c-4 1-4-2-6-2m12 6v-4q0-2-1-2c7-1 8-7 5-10l-.3-4-4 2q-3-1-6 0l-4-2L5 6c-3 3-2 9 5 10q-1 0-1 2',
shuffle:'M3 6h3c4 0 8 12 12 12h3m-3-3 3 3-3 3M3 18h3l3-3m6-7 2-2h4l-3-3m3 3-3 3',pen:'M3 21l2-6L17 3q1-1 3 1t1 3L9 19ZM14 6l4 4M14 21h7',pic:'M3 4h18v16H3ZM3 17l6-6 5 5 3-3 4 4M15 8h1v1h-1Z',music:'M9 17V5l11-2v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',play:'M7 4l13 8-13 8Z',pause:'M8 5v14M16 5v14',prev:'M4 9a9 9 0 1 1 0 7M4 4v5h5M9 12v3m4-3h2v3h-2Z',next:'M20 9a9 9 0 1 0 0 7M20 4v5h-5M9 12v3m4-3h2v3h-2Z'}
function icon(k){return '<svg viewBox="0 0 24 24" style="display:block"><path d="'+icons[k]+'"/></svg>'}
document.querySelectorAll('[data-i]').forEach(e=>e.innerHTML=icon(e.dataset.i))

const data=[]
const fallback=[]
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches,fine=matchMedia('(pointer:fine)').matches,root=document.documentElement
const smooth=!reduced&&window.Lenis?new Lenis({autoRaf:true,lerp:.11}):null
const base='/',api='/api/siwu/',pic=(id,size='thumb')=>api+'images/'+id+'?size='+size
const get=key=>fetch(api+key).then(r=>{if(!r.ok)throw Error();return r.json()})
document.body.classList.toggle('dark',(()=>{const x=sessionStorage.getItem('siwu-tone'),h=new Date().getHours();return x?x==='dark':h<6||h>=18})())
$('#menu').onclick=()=>$('#menu').setAttribute('aria-expanded',$('nav').classList.toggle('open'))
const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e}
function reveal(items){
 if(reduced)return
 items.forEach((e,i)=>e.animate([{opacity:0,transform:'translateY(22px)'},{opacity:1,transform:'none'}],{duration:480,delay:Math.min(i,8)*45,easing:'cubic-bezier(.2,.7,.2,1)',fill:'backwards'}))
}
reveal([...document.querySelectorAll('.heading,.entry,.reader,.timeline')])
$('#search').onclick=()=>{$('#lookup').showModal();$('#query').focus();$('#query').oninput()}
$('#query').oninput=()=>{
 const box=$('#matches'),q=$('#query').value.trim().toLowerCase()
 box.replaceChildren()
 for(const p of data.filter(p=>[p.title,p.category,p.summary,...p.tags].join(' ').toLowerCase().includes(q))){
 const a=node('a',p.title+'　·　'+p.category);a.href=base+'posts/'+p.id+'/';box.append(a)
 }
 if(!box.children.length)box.textContent='没有匹配的文章'
}
document.querySelectorAll('dialog').forEach(d=>{d.onclick=e=>{if(e.target===d)d.close()};d.querySelector('[data-close]').onclick=()=>d.close()})
function filter(labels,fn){
 const group=$('.chips');group.replaceChildren()
 labels.forEach((label,i)=>{
 const b=node('button',label);group.append(b)
 b.onclick=()=>{for(const el of group.children){el.classList.toggle('active',b===el);el.setAttribute('aria-pressed',b===el)}fn(i)}
 if(i===0)b.click()
 })
}
if($('.entry')||$('.timeline')){
 const options=['全部',...new Set(data.map(p=>p.category))]
 filter(options,i=>{
 const list=[...document.querySelectorAll('[data-cat]')]
 for(const a of list)a.hidden=!!i&&a.dataset.cat!==options[i]
 reveal(list.filter(a=>!a.hidden))
 })
}
if($('#wall')){
 const grid=$('#wall'),modal=$('#zoom')
 let current=[],pos=0
 function show(i){
 pos=(i+current.length)%current.length;const p=current[pos]
 $('#big').src=pic(p.id,'large');$('#big').alt=p.name
 $('#counter').textContent=(pos+1)+' / '+current.length
 $('#full').href=pic(p.id,'original')
 if(!modal.open)modal.showModal()
 }
 $('#left').onclick=()=>show(pos-1);$('#right').onclick=()=>show(pos+1)
 modal.onkeydown=e=>{if(e.key==='ArrowLeft')show(pos-1);if(e.key==='ArrowRight')show(pos+1)}
 let startX
 modal.ontouchstart=e=>startX=e.touches[0].clientX
 modal.ontouchend=e=>{const dx=e.changedTouches[0].clientX-startX;if(Math.abs(dx)>60)show(pos-Math.sign(dx))}
 $('#layout').onclick=()=>$('#layout').textContent=grid.classList.toggle('tiles')?'原比例':'整齐网格'
 const more=node('button','加载更多')
 more.hidden=true
 grid.after(more)
 let selection=0
 get('albums').then(({albums})=>{
  filter(['全部',...albums.map(a=>a.name)],i=>{
   const request=++selection,params=new URLSearchParams({limit:'60'})
   if(i)params.set('album',albums[i-1].name)
   current=[];grid.replaceChildren();more.hidden=true
   async function loadPage(){
    more.disabled=true
    params.set('offset',current.length)
    try{
     const {images,total}=await get('images?'+params)
     if(request!==selection)return
     const items=[]
     for(const p of images){
      const j=current.push(p)-1
      const b=node('button',''),im=new Image()
      im.loading='lazy';im.src=pic(p.id);im.alt=p.name;im.width=p.width;im.height=p.height
      b.append(im);b.onclick=()=>show(j);items.push(b)
     }
     grid.append(...items);reveal(items)
     if(!current.length)grid.textContent='相册里暂时没有照片'
     more.hidden=!images.length||current.length>=total
     more.textContent='加载更多'
    }catch{
     if(request!==selection)return
     more.hidden=false;more.textContent='加载失败，点击重试'
    }finally{
     if(request===selection)more.disabled=false
    }
   }
   more.onclick=loadPage
   loadPage()
  })
 }).catch(()=>grid.textContent='相册加载失败，请刷新重试')
}
if($('#links')){
 const box=$('#links'),q=$('.find')
 function render(groups){
 filter(['全部',...groups.map(g=>g.name)],i=>{
 q.oninput=()=>{
 box.replaceChildren()
 groups.forEach((g,n)=>{
 if(i&&i!==n+1)return
 for(const item of g.items){
 if(!/^https?:\/\//i.test(item.url)||![item.title,item.url,item.desc].join(' ').toLowerCase().includes(q.value.trim().toLowerCase()))continue
 const a=node('a','');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';a.className='glass'
 a.append(node('em',item.title[0]),node('b',item.title),node('span','↗'),node('p',item.desc),node('small',g.name+'　/　'+new URL(item.url).hostname))
 box.append(a)
 }
 })
 if(!box.children.length)box.textContent='没有匹配的书签'
 reveal([...box.children])
 }
 q.oninput()
 })
 }
 get('links').then(d=>render(d.groups)).catch(()=>render(fallback))
}
if($('#copy'))$('#copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(location.href);$('#copy').textContent='链接已复制'}catch{prompt('复制文章链接',location.href)}
}
$('#up').onclick=()=>smooth?smooth.scrollTo(0):scrollTo(0,0)
function progress(){$('#progress').style.transform='scaleX('+scrollY/Math.max(1,root.scrollHeight-innerHeight)+')';$('#up').hidden=scrollY<450}
addEventListener('scroll',progress,{passive:true});progress()
if($('.rail')){
 const reader=$('.reader'),rail=$('.rail'),links=[]
 for(const heading of reader.querySelectorAll('h2')){
 const a=node('a',heading.textContent.trim());a.href='#'+encodeURIComponent(heading.id)
 a.onclick=e=>{e.preventDefault();if(smooth)smooth.scrollTo(heading,{offset:-32});else heading.scrollIntoView()}
 rail.insertBefore(a,$('.fonts'));links.push([a,heading])
 }
 function mark(){
 let active=links.filter(([a,h])=>h.getBoundingClientRect().top<innerHeight*.38).at(-1)
 for(const item of links)item[0].classList.toggle('chosen',item===active)
 }
 addEventListener('scroll',mark,{passive:true});mark()
 const resize=n=>{
 const size=Math.min(26,Math.max(15,n))
 reader.style.setProperty('--size',size+'px')
 sessionStorage.setItem('siwu-type',size)
 }
 if(sessionStorage.getItem('siwu-type'))resize(+sessionStorage.getItem('siwu-type'))
 $('#minus').onclick=()=>resize(parseFloat(getComputedStyle(reader).fontSize)-1)
 $('#plus').onclick=()=>resize(parseFloat(getComputedStyle(reader).fontSize)+1)
}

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
  const btn=el&&!el.closest('dialog')?el:null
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
