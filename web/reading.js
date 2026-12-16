(()=>{
 const q=s=>document.querySelector(s),all=(s,e=document)=>[...e.querySelectorAll(s)],b=document.body,book=q('.folio'),text=q('.prose'),sheet=q('#pocket'),island=q('#island'),tops=all('.prose h2,.prose h3,.prose h4'),lists=all('.tocList'),links=lists.map(e=>all('a',e))
 let requested,active=-2,scheduled=false,preferred=Number(localStorage.getItem('siwu:font'))||(innerWidth<641?16:innerWidth>=1900?19:17)
 function follow(i){
   for(const [k,list] of lists.entries()){
    if(!list.clientHeight) continue
    const el=links[k][i]
    if(!el)continue
    const diff=el.getBoundingClientRect().top-list.getBoundingClientRect().top
    if(diff<14||diff+el.offsetHeight>list.clientHeight-14)list.scrollTo({top:list.scrollTop+diff-list.clientHeight*.4,behavior:reduced?'instant':'smooth'})
   }
 }
 function paint(){
   scheduled=false
   const end=Math.min(document.documentElement.scrollHeight-innerHeight,book.getBoundingClientRect().bottom+scrollY-innerHeight+28)
   const frac=end<=1?1:Math.min(1,Math.max(0,scrollY/end))
   const n=frac>=.999?100:Math.floor(frac*100),label=end<=1?'全文一屏':n+'%'
   b.style.setProperty('--completion',frac*100+'%')
   all('.percent').forEach(el=>{if(el.textContent!==label)el.textContent=label})
   b.classList.toggle('scrolled',q('.mast h1').getBoundingClientRect().bottom<12)
   let i=tops.findLastIndex(h=>h.getBoundingClientRect().top<=Math.max(106,innerHeight*.26))
   if(n===100&&end>1)i=tops.length-1
   if(requested&&Math.abs(scrollY-requested.y)<2)i=requested.i
   i=Math.max(0,i)
   if(i===active)return
   active=i
   for(const group of links)group.forEach((a,j)=>{
    if(i===j)a.setAttribute('aria-current','location')
    else a.removeAttribute('aria-current')
    a.classList.toggle('past',j<i)
   })
   q('.trail').textContent=tops[i]&&tops.length>1?tops[i].textContent.replace(/#$/,''):q('.mast h1').textContent
   follow(i)
 }
 function tick(){if(!scheduled){scheduled=true;requestAnimationFrame(paint)}}
 function toggle(open){
   sheet.hidden=!open;island.setAttribute('aria-expanded',String(open))
   if(open)requestAnimationFrame(()=>follow(active))
 }
 function go(target,instant=false){
   const pos=Math.max(0,target.getBoundingClientRect().top+scrollY-90)
   const y=Math.min(pos,document.documentElement.scrollHeight-innerHeight)
   requested=tops.includes(target)?{y,i:tops.indexOf(target)}:null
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
   if(!sheet.hidden&&!sheet.contains(e.target)&&!island.contains(e.target))toggle(false)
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
 addEventListener('resize',()=>{tick();follow(active)})
 new ResizeObserver(()=>{smooth?.resize();tick()}).observe(book)
 addEventListener('load',()=>{if(location.hash){const target=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(target)go(target,true)}tick()})
 paint()
})()
