(()=>{
 const q=s=>document.querySelector(s),all=(s,e=document)=>[...e.querySelectorAll(s)],b=document.body,book=q('.folio'),text=q('.prose'),sheet=q('#pocket'),island=q('#island'),tops=all('.prose h2,.prose h3,.prose h4'),lists=all('.tocList'),links=lists.map(e=>all('a',e))
 let requested,active=-2,scheduled=false,preferred=Number(localStorage.getItem('siwu:font'))||(innerWidth<641?16:innerWidth>=1900?19:17)
 const headings=[q('.mast h1'),...tops]
 const levels=headings.map(h=>Number(h.tagName[1])-1)
 const parents=levels.map((level,i)=>levels.slice(0,i).findLastIndex(v=>v<level))
 const branches=levels.map((level,i)=>i>0&&level<levels[i+1])
 const folded=new Set()
 let auto=true,solo=false,ratio=0
 const icons={
  list:'M9 5H21M9 12H21M9 19H21M3 5H4M3 12H4M3 19H4',
  follow:'M4 6H14M4 12H11M4 18H14M16 9L19 6L22 9M16 15L19 18L22 15',
  fold:'M8 4L12 8L16 4M8 20L12 16L16 20',
  expand:'M8 8L12 4L16 8M8 16L12 20L16 16',
  solo:'M3 3H9V9H3ZM15 8H21V13H15ZM15 16H21V21H15ZM6 9V18.5H15M6 10.5H15',
  chevron:'M6 9L12 15L18 9'
 }
 const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[name]+'"/></svg>'
 function control(where,name,caption,fn){
   const el=document.createElement('button')
   el.className='tree-'+name;el.innerHTML=icon(name)
   el.title=caption;el.setAttribute('aria-label',caption)
   el.onclick=fn;where.append(el);return el
 }
 function ancestors(i){const result=[];while(i>0){i=parents[i];result.push(i)}return result}
 function isolate(i){
   const open=ancestors(i);open.push(i)
   folded.clear()
   branches.forEach((v,j)=>{if(v&&!open.includes(j))folded.add(j)})
 }
 const trees=lists.map((list,k)=>{
   const panel=list.closest('.toc'),head=qIn('.compass'),foot=qIn('.readTools')
   function qIn(s){return panel.querySelector(s)}
   head.querySelector('strong').innerHTML=icon('list')+'目录'
   foot.append(qIn('.percent'))
   const bar=document.createElement('div');bar.className='treeTools';head.append(bar)
   const followBtn=control(bar,'follow','自动跟随当前小节',()=>{
     auto=!auto;refresh(auto)
   })
   const foldBtn=control(bar,'fold','全部收起',()=>{
     solo=false
     const close=!folded.size
     folded.clear()
     if(close)branches.forEach((v,i)=>{if(v)folded.add(i)})
     refresh(true)
   })
   const soloBtn=control(bar,'solo','只展开正在阅读的章节',()=>{
     solo=!solo
     if(solo)isolate(active);else folded.clear()
     refresh(true)
   })
   if(!branches.some(Boolean)){foldBtn.hidden=true;soloBtn.hidden=true}
   const track=document.createElement('div');track.className='treeTrack'
   track.innerHTML='<svg class="treePath" aria-hidden="true"><path class="undone"/><path class="done"/><path class="tip" d="M-5 -5L0 6L5 -5L0 -3Z"/></svg>'
   const title=document.createElement('a');title.href='#opening';title.className='bookName'
   title.append(document.createElement('i'),document.createElement('span'));title.lastChild.textContent=headings[0].textContent
   const nodes=[title,...(tops.length?links[k]:[])]
   list.replaceChildren(track)
   const rows=nodes.map((a,i)=>{
     const row=document.createElement('div');row.className='treeRow'
     row.style.setProperty('--indent',Math.min(3,ancestors(i).length))
     a.querySelector('i').replaceChildren();a.querySelector('i').setAttribute('aria-hidden','true')
     row.append(a);track.append(row)
     if(branches[i]){
       const btn=control(row,'chevron','切换章节 '+a.innerText.trim(),()=>{
         solo=false
         if(folded.has(i))folded.delete(i);else folded.add(i)
         refresh(false)
       })
       btn.setAttribute('aria-expanded','true')
     }
     return row
   })
   const full=qIn('.undone'),solid=qIn('.done'),tip=qIn('.tip')
   let points=[],pos=0
   function draw(){
     if(!list.clientWidth)return
     const start=track.getBoundingClientRect()
     let prev,path='',length=0
     points=[]
     rows.forEach((r,i)=>{
       if(r.hidden)return
       const rect=r.querySelector('i').getBoundingClientRect(),x=rect.left+rect.width/2-start.left,y=rect.top+rect.height/2-start.top
       let seg=[]
       if(!prev)path='M'+x+' '+y
       else {
         const dx=x-prev.x,dy=y-prev.y
         if(dx){const h=Math.min(13,dy*.45);seg.push([prev.x,prev.y+(dy-h)/2],[x,y-(dy-h)/2])}
         seg.push([x,y])
         let a=prev.x,b=prev.y
         for(const [u,v] of seg){length+=Math.hypot(u-a,v-b);path+='L'+u+' '+v;a=u;b=v}
       }
       prev={i,x,y,length,seg};points.push(prev)
     })
     full.setAttribute('d',path);solid.setAttribute('d',path)
     pos=Math.max(0,points.findLastIndex(p=>p.i<=active))
     fill()
   }
   function fill(){
     const p=points[pos],next=points[pos+1]
     if(!p)return
     const t=next?Math.max(0,Math.min(1,(active+ratio-p.i)/(next.i-p.i))):0
     let d=next?11+Math.max(0,next.length-p.length-22)*t:0
     solid.style.strokeDasharray=(p.length+d)+' 999999'
     tip.style.display='none'
     if(!next)return
     let x=p.x,y=p.y
     for(const [u,v] of next.seg){
       const len=Math.hypot(u-x,v-y)
       if(d<=len){
         tip.style.display=''
         tip.setAttribute('transform','translate('+(x+(u-x)*d/len)+' '+(y+(v-y)*d/len)+') rotate('+(-Math.atan2(u-x,v-y)*180/Math.PI)+')')
         break
       }
       d-=len;x=u;y=v
     }
   }
   function follow(){
     const r=rows[points[pos]?.i]
     if(!r||!list.clientHeight)return
     const diff=r.getBoundingClientRect().top-list.getBoundingClientRect().top
     if(diff<5||diff+r.offsetHeight>list.clientHeight-5)list.scrollTo({top:list.scrollTop+diff-list.clientHeight*.39,behavior:reduced?'instant':'smooth'})
   }
   function sync(move){
     followBtn.setAttribute('aria-pressed',String(auto))
     soloBtn.setAttribute('aria-pressed',String(solo))
     foldBtn.title=folded.size?'全部展开':'全部收起'
     foldBtn.setAttribute('aria-label',foldBtn.title)
     foldBtn.querySelector('path').setAttribute('d',icons[folded.size?'expand':'fold'])
     let now=active
     rows.forEach((row,i)=>{
       row.hidden=ancestors(i).some(j=>folded.has(j))
       if(!row.hidden&&i<=active)now=i
       if(branches[i])row.lastChild.setAttribute('aria-expanded',String(!folded.has(i)))
     })
     nodes.forEach((a,i)=>{
       if(i===now)a.setAttribute('aria-current','location')
       else a.removeAttribute('aria-current')
       a.classList.toggle('past',i<now)
     })
     draw();if(move)follow()
   }
   new ResizeObserver(()=>{draw();if(auto)follow()}).observe(track)
   return {sync,fill}
 })
 function refresh(move){trees.forEach(t=>t.sync(move))}
 function paint(){
   scheduled=false
   const end=Math.min(document.documentElement.scrollHeight-innerHeight,book.getBoundingClientRect().bottom+scrollY-innerHeight+28)
   const frac=end<=1?1:Math.min(1,Math.max(0,scrollY/end))
   const n=frac>=.999?100:Math.floor(frac*100),label=end<=1?'全文一屏':n+'%'
   b.style.setProperty('--completion',frac*100+'%')
   all('.percent').forEach(el=>{if(el.textContent!==label)el.textContent=label})
   b.classList.toggle('scrolled',headings[0].getBoundingClientRect().bottom<12)
   const edge=Math.max(106,Math.min(innerHeight*.24,195))
   const stops=headings.map((el,j)=>j?Math.max(0,el.getBoundingClientRect().top+scrollY-edge):0)
   if(stops.at(-1)>end&&end>1){
     let j=stops.findIndex(y=>y>=end)
     const base=stops[j-1]
     for(let k=j;k<stops.length;k++)stops[k]=base+(end-base)*(k-j+1)/(stops.length-j)
   }
   let i=Math.max(0,stops.findLastIndex(y=>y<=scrollY+.5))
   if(n===100)i=stops.length-1
   if(requested&&Math.abs(scrollY-requested.y)<2)i=requested.i
   ratio=i+1<stops.length?Math.max(0,Math.min(1,(scrollY-stops[i])/Math.max(1,stops[i+1]-stops[i]))):0
   if(active===i){trees.forEach(t=>t.fill());return}
   active=i
   if(solo)isolate(i)
   else if(auto)ancestors(i).forEach(j=>folded.delete(j))
   q('.trail').textContent=headings[i].textContent.replace(/#$/,'')
   refresh(auto)
 }

 function tick(){if(!scheduled){scheduled=true;requestAnimationFrame(paint)}}
 function toggle(open){
   sheet.hidden=!open;island.setAttribute('aria-expanded',String(open))
   if(open)requestAnimationFrame(()=>refresh(auto))
 }
 function go(target,instant=false){
   const pos=target.id==='opening'?0:Math.max(0,target.getBoundingClientRect().top+scrollY-90)
   const y=Math.min(pos,document.documentElement.scrollHeight-innerHeight)
   requested={y,i:Math.max(0,headings.indexOf(target))}
   tick()
   if(smooth){smooth.resize();smooth.scrollTo(pos,{immediate:instant,duration:.65})}
   else scrollTo(0,pos)
 }
 island.onclick=()=>{toggle(sheet.hidden);if(!sheet.hidden)q('#shut').focus({preventScroll:true})}
 q('#shut').onclick=()=>{toggle(false);island.focus({preventScroll:true})}
 let drag
 sheet.addEventListener('touchstart',e=>{drag=e.target.closest('.tocList')?null:e.touches[0].clientY},{passive:true})
 sheet.addEventListener('touchend',e=>{if(drag!=null&&e.changedTouches[0].clientY-drag>50)toggle(false)},{passive:true})
 document.addEventListener('click',e=>{
   if(!sheet.hidden&&!e.composedPath().includes(sheet)&&!e.composedPath().includes(island))toggle(false)
   const a=e.target.closest('#book a[href^="#"],#pocket a[href^="#"]')
   if(!a||e.ctrlKey||e.metaKey||e.shiftKey)return
   const target=document.getElementById(decodeURIComponent(a.hash.slice(1)))
   if(!target)return
   e.preventDefault();toggle(false);history.replaceState(null,'',a.hash);go(target);target.focus({preventScroll:true})
 })
 function keepPosition(fn){
   const el=[...all('.prose>*')].find(el=>el.getBoundingClientRect().bottom>innerHeight*.32),top=el?.getBoundingClientRect().top
   fn()
   smooth?.resize()
   if(el&&scrollY>60){
    const y=scrollY+el.getBoundingClientRect().top-top
    if(smooth)smooth.scrollTo(y,{immediate:true});else scrollTo(0,y)
   }
   tick()
 }
 function resize(){
   preferred=Math.max(14,Math.min(23,preferred));text.style.setProperty('--type',preferred+'px')
   all('.size').forEach(el=>el.textContent=preferred+'px')
 }
 resize()
 all('[data-font]').forEach(btn=>btn.onclick=()=>keepPosition(()=>{preferred+=Number(btn.dataset.font);resize();localStorage.setItem('siwu:font',preferred)}))
 function focus(){keepPosition(()=>{
   const on=b.classList.toggle('readingOnly')
   all('.focusRead').forEach(e=>{e.textContent=on?'退出专注':'专注阅读';e.setAttribute('aria-pressed',String(on))})
   toggle(false)
 })}
 all('.focusRead').forEach(btn=>btn.onclick=focus)
 addEventListener('keydown',e=>{
   if(e.key!=='Escape'||q('dialog[open]'))return
   if(!sheet.hidden)q('#shut').click()
   else if(b.classList.contains('readingOnly'))focus()
 })
 all('.switcher').forEach((group,g)=>{
   const tabs=all('[role=tab]',group),panels=all('[role=tabpanel]',group)
   tabs.forEach((btn,i)=>{
    btn.id='tab-'+g+'-'+i;panels[i].id='view-'+g+'-'+i
    btn.setAttribute('aria-controls',panels[i].id);panels[i].setAttribute('aria-labelledby',btn.id)
    btn.tabIndex=i?-1:0
    btn.onclick=()=>tabs.forEach((other,j)=>{
      other.setAttribute('aria-selected',String(i===j));other.tabIndex=i===j?0:-1;panels[j].hidden=i!==j
    })
    btn.onkeydown=e=>{
     if(!['ArrowLeft','ArrowRight'].includes(e.key))return
     e.preventDefault();const next=tabs[(i+(e.key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length];next.click();next.focus()
    }
   })
 })
 all('.clip').forEach(btn=>btn.onclick=async()=>{
   const value=btn.closest('.source').querySelector('pre code').textContent
   try{await navigator.clipboard.writeText(value);btn.textContent='已复制 ✓';setTimeout(()=>btn.textContent='复制代码',1700)}
   catch{prompt('复制代码',value)}
 })
 all('.quiz').forEach(group=>all('button',group).forEach(btn=>btn.onclick=()=>{
   all('button',group).forEach(e=>e.setAttribute('aria-pressed',String(e===btn)))
   group.querySelector('output').textContent=(btn.dataset.good==='true'?'答对了！':'')+btn.dataset.result
 }))
 all('.zoomPlate').forEach(btn=>btn.onclick=()=>{
   const pic=btn.querySelector('img');q('#bigpic img').src=pic.src;q('#bigpic img').alt=pic.alt;q('#bigpic').showModal()
 })
 for (const name of ['wheel','touchstart','keydown','pointerdown'])addEventListener(name,()=>{requested=null},{passive:true})
 addEventListener('scroll',tick,{passive:true})
 addEventListener('resize',()=>{tick();refresh(auto)})
 new ResizeObserver(()=>{smooth?.resize();tick()}).observe(book)
 addEventListener('load',()=>{if(location.hash){const target=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(target)go(target,true)}tick()})
 paint()
})()
