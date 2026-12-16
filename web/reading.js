(()=>{
 const q=s=>document.querySelector(s),all=(s,e=document)=>[...e.querySelectorAll(s)],b=document.body,book=q('.folio'),text=q('.prose'),sheet=q('#pocket'),opener=q('#openToc'),tops=all('.prose h2,.prose h3,.prose h4'),lists=all('.tocList'),links=lists.map(e=>all('a',e))
 let requested,active=-2,scheduled=false,preferred=Number(localStorage.getItem('siwu:font'))||(innerWidth<641?16:innerWidth>=1900?19:17)
 const headings=[q('.mast h1'),...tops]
 const levels=headings.map(h=>Number(h.tagName[1])-1)
 const parents=levels.map((level,i)=>levels.slice(0,i).findLastIndex(v=>v<level))
 const branches=levels.map((level,i)=>i>0&&level<levels[i+1])
 const folded=new Set()
 let auto=true,ratio=0,previousScroll=scrollY,direction=1,scrollMoved=false
 const icons={
  list:'M9 5H21M9 12H21M9 19H21M3 5H4M3 12H4M3 19H4',
  follow:'M4 6H14M4 12H11M4 18H14M16 9L19 6L22 9M16 15L19 18L22 15',
  fold:'M8 4L12 8L16 4M8 20L12 16L16 20',
  expand:'M8 8L12 4L16 8M8 16L12 20L16 16',
  map:'M3 3H9V9H3ZM15 8H21V13H15ZM15 16H21V21H15ZM6 9V18.5H15M6 10.5H15',
  out:'M5 12H19',in:'M5 12H19M12 5V19',reset:'M3 10A9 9 0 1 1 5.5 19M3 4V10H9',
  max:'M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15',
  min:'M9 3V9H3M15 3V9H21M9 21V15H3M15 21V15H21',
  close:'M5 5L19 19M5 19L19 5',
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
 function createMap(){
   const dialog=document.createElement('dialog')
   dialog.id='mind';dialog.setAttribute('aria-labelledby','mindTitle');dialog.setAttribute('data-lenis-prevent','')
   dialog.innerHTML='<div class="mindHead"><strong id="mindTitle">'+icon('map')+'思维导图</strong><div class="mapTools"></div></div><div class="mapView" tabindex="0" aria-label="章节关系图，方向键平移，加减键缩放"><div class="mapPlane"><svg aria-hidden="true" class="mapEdges"></svg></div></div><div class="mapHint">拖动平移　·　缩放查看　·　点选章节跳转</div>'
   b.append(dialog)
   const toolbar=q('#mind .mapTools'),view=q('#mind .mapView'),plane=q('#mind .mapPlane'),edges=q('#mind .mapEdges')
   const colors=['#ed775b','#5996bc','#46a490','#9678c3','#d99a3e','#d67091']
   let x=0,y=0,scale=1,home,fitScale,compact,swallow=false
   let size='',pendingJump=null
   const fingers=new Map()
   const nodes=headings.map((heading,i)=>{
     const a=document.createElement('a')
     a.href=i?'#'+heading.id:'#opening'
     a.className='mapNode '+(i===0?'mapRoot':parents[i]===0?'mapMajor':'mapLeaf')
     a.textContent=heading.textContent.replace(/#$/,'')
     a.onclick=e=>{
       if(e.ctrlKey||e.metaKey||e.shiftKey)return
       e.preventDefault()
       if(e.detail&&swallow)return
       pendingJump=i
       closeMap()
     }
     plane.append(a)
     return {a,i,children:[]}
   })
   for(const item of nodes.slice(1))nodes[parents[item.i]].children.push(item)
   const center=nodes[0]
   center.children.forEach((n,j)=>{
     n.a.dataset.num=String(j+1).padStart(2,'0')
     function tint(v){
       v.color=colors[j%colors.length];v.a.style.setProperty('--branch',v.color)
       v.children.forEach(tint)
     }
     tint(n)
   })
   const minus=control(toolbar,'out','缩小',()=>zoom(scale/1.22))
   const percent=document.createElement('span');toolbar.append(percent)
   const plus=control(toolbar,'in','放大',()=>zoom(scale*1.22))
   control(toolbar,'reset','恢复全图',()=>home())
   const full=control(toolbar,'max','全屏',async()=>{
     if(document.fullscreenElement===dialog){await document.exitFullscreen();return}
     if(dialog.classList.contains('maximized')){dialog.classList.remove('maximized');updateFull();return}
     try{await dialog.requestFullscreen()}catch{dialog.classList.add('maximized');updateFull()}
   })
   control(toolbar,'close','关闭思维导图',closeMap)
   function updateFull(){
     const on=dialog.classList.contains('maximized')||document.fullscreenElement===dialog
     full.setAttribute('aria-label',full.title=on?'退出全屏':'全屏')
     full.innerHTML=icon(on?'min':'max')
   }
   document.addEventListener('fullscreenchange',updateFull)
   function apply(){
     plane.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+scale+')'
     percent.textContent=Math.round(scale*100)+'%'
     minus.disabled=scale<=Math.min(.25,fitScale)+.0001;plus.disabled=scale>=3.5
   }
   function zoom(to,cx=view.clientWidth/2,cy=view.clientHeight/2){
     const next=Math.max(Math.min(.25,fitScale),Math.min(3.5,to))
     x=cx-(cx-x)*next/scale;y=cy-(cy-y)*next/scale;scale=next;apply()
   }
   function layout(){
     if(!dialog.open)return
     const w=view.clientWidth,h=view.clientHeight
     if(!w||!h||size===w+','+h)return
     size=w+','+h
     compact=w<700
     dialog.classList.toggle('narrow',compact)
     const gap=compact?10:15,arm=compact?30:52,rowGap=compact?18:38
     edges.replaceChildren()
     for(const n of nodes){n.w=n.a.offsetWidth;n.h=n.a.offsetHeight}
     for(const n of [...nodes].reverse()){
       n.band=Math.max(n.h,n.children.reduce((v,c)=>v+c.band+gap,-gap))
     }
     function connect(n,fromX,fromY,toX,toY,spine=false){
       const path=document.createElementNS('http://www.w3.org/2000/svg','path')
       const half=(toX-fromX)*.52
       const d=spine?'M'+fromX+' '+fromY+'V'+(toY-13)+'q0 13 13 13H'+toX:
         'M'+fromX+' '+fromY+'C'+(fromX+half)+' '+fromY+' '+(toX-half)+' '+toY+' '+toX+' '+toY
       path.setAttribute('d',d);path.style.stroke=n.color
       if(n.a.classList.contains('route'))path.classList.add('route')
       edges.append(path)
     }
     function set(n,l,t){
       n.x=l;n.y=t;n.a.style.left=l+'px';n.a.style.top=t+'px'
     }
     function place(n,dir,left,mid){
       set(n,dir>0?left:left-n.w,mid-n.h/2)
       const box=n.children.reduce((v,c)=>v+c.band+gap,-gap)
       let top=mid-box/2
       const right=left+dir*n.w
       for(const c of n.children){
         const m=top+c.band/2
         connect(c,right,mid,right+dir*arm,m)
         place(c,dir,right+dir*arm,m)
         top+=c.band+gap
       }
     }
     if(compact){
       set(center,0,0)
       let top=center.h+24,spineY=center.h
       for(const c of center.children){
         connect(c,10,spineY,30,top+c.band/2,true)
         spineY=top+c.band/2-13;place(c,1,30,top+c.band/2);top+=c.band+rowGap
       }
     }else{
       set(center,-center.w/2,-center.h/2)
       const sides=[[],[]],totals=[0,0]
       for(const c of center.children){
         const index=totals[0]<=totals[1]?0:1
         sides[index].push(c);totals[index]+=c.band+rowGap
       }
       sides.forEach((side,k)=>{
         const dir=k?-1:1,start=dir*center.w/2
         let top=-(totals[k]-rowGap)/2
         for(const c of side){
           const mid=top+c.band/2,at=start+dir*76
           connect(c,start,0,at,mid)
           place(c,dir,at,mid);top+=c.band+rowGap
         }
       })
     }
     const left=Math.min(...nodes.map(n=>n.x)),top=Math.min(...nodes.map(n=>n.y))
     const right=Math.max(...nodes.map(n=>n.x+n.w)),bottom=Math.max(...nodes.map(n=>n.y+n.h))
     const pad=compact?22:85
     fitScale=Math.min(compact?1.12:1.55,(w-pad)/(right-left),(h-36)/(bottom-top))
     home=()=>{scale=fitScale;x=(w-(right+left)*scale)/2;y=(h-(bottom+top)*scale)/2;apply()}
     home()
   }
   new ResizeObserver(layout).observe(view)
   function open(){
     pendingJump=null;size='';swallow=false
     const path=ancestors(active)
     for(const n of nodes){
       n.a.classList.toggle('route',path.includes(n.i)||n.i===active)
       if(n.i===active)n.a.setAttribute('aria-current','location')
       else n.a.removeAttribute('aria-current')
     }
     dialog.showModal();smooth?.stop();layout();view.focus({preventScroll:true})
   }
   async function closeMap(){
     if(document.fullscreenElement===dialog)await document.exitFullscreen().catch(()=>{})
     dialog.close()
   }
   dialog.addEventListener('cancel',e=>{e.preventDefault();closeMap()})
   dialog.addEventListener('close',()=>{
     dialog.classList.remove('maximized');updateFull()
     fingers.clear();view.classList.remove('grabbing')
     smooth?.start()
     if(pendingJump===null)return
     const i=pendingJump,target=i?headings[i]:q('#opening')
     toggle(false)
     ancestors(i).forEach(j=>folded.delete(j))
     history.replaceState(null,'','#'+target.id)
     go(target);target.focus({preventScroll:true});refresh(auto)
   })
   dialog.onclick=e=>{if(e.target===dialog)closeMap()}
   view.addEventListener('wheel',e=>{
     e.preventDefault();const r=view.getBoundingClientRect()
     zoom(scale*Math.exp(-Math.max(-220,Math.min(220,e.deltaY*(e.deltaMode?16:1)))*.0017),e.clientX-r.left,e.clientY-r.top)
   },{passive:false})
   function gesture(){
     const [a,b]=fingers.values()
     return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}:a
   }
   let origin
   view.ondragstart=e=>e.preventDefault()
   view.onpointerdown=e=>{
     if(e.button!==0)return
     if(!fingers.size){swallow=false;origin={x:e.clientX,y:e.clientY}}
     fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
     if(fingers.size>1)swallow=true
     e.target.setPointerCapture(e.pointerId)
   }
   view.onpointermove=e=>{
     if(!fingers.has(e.pointerId))return
     if(!swallow&&Math.hypot(origin.x-e.clientX,origin.y-e.clientY)<5)return
     swallow=true;view.classList.add('grabbing')
     const a=gesture()
     fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
     const z=gesture();x+=z.x-a.x;y+=z.y-a.y
     if(a.d&&z.d){
       const r=view.getBoundingClientRect()
       zoom(scale*z.d/a.d,z.x-r.left,z.y-r.top)
     }else apply()
   }
   view.onpointercancel=view.onlostpointercapture=view.onpointerup=e=>{
     fingers.delete(e.pointerId);if(!fingers.size)view.classList.remove('grabbing')
   }
   dialog.onkeydown=e=>{
     if(e.ctrlKey||e.metaKey)return
     const move={ArrowUp:[0,48],ArrowDown:[0,-48],ArrowLeft:[48,0],ArrowRight:[-48,0]}[e.key]
     if(move){x+=move[0];y+=move[1];apply()}
     else if(e.key==='+'||e.key==='=')plus.click()
     else if(e.key==='-')minus.click()
     else if(e.key==='0')home()
     else return
     e.preventDefault()
   }
   return open
 }
 const openMap=createMap()


 opener.innerHTML=icon("list")+"目录"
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
     const close=!folded.size
     folded.clear()
     if(close)branches.forEach((v,i)=>{if(v)folded.add(i)})
     refresh(true)
   })
   const mapBtn=control(bar,'map','思维导图',openMap)
   mapBtn.setAttribute('aria-haspopup','dialog')
   if(!branches.some(Boolean))foldBtn.hidden=true
   const track=document.createElement('div');track.className='treeTrack'
   track.innerHTML='<svg class="treePath" aria-hidden="true"><path class="undone"/><path class="done"/></svg><span class="tip" aria-hidden="true"><svg viewBox="-9 -9 18 18"><path d="M-6 -6L0 7L6 -6L0 -3Z"/></svg></span>'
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
         if(folded.has(i))folded.delete(i);else folded.add(i)
         refresh(false)
       })
       btn.setAttribute('aria-expanded','true')
     }
     return row
   })
   const full=qIn('.undone'),solid=qIn('.done'),tip=qIn('.tip')
   let points=[],samples=[],target=0,current=null,lastFrame=0,frame=0
   let view=0,limit=0,followTarget=null,previousY=null
   // Keep the line, its fill and the arrow on the same measured curve.
   function draw(){
     if(!list.clientWidth){current=null;points=[];manual();return}
     const start=track.getBoundingClientRect(),old=full.getAttribute('d')
     view=list.clientHeight;limit=Math.max(0,list.scrollHeight-view)
     if(!limit)manual()
     let prev,path='',length=0
     points=[];samples=[]
     function add(x,y){
       const last=samples.at(-1)
       if(last)length+=Math.hypot(x-last.x,y-last.y)
       samples.push({x,y,length})
       path+=(last?'L':'M')+x.toFixed(3)+' '+y.toFixed(3)
     }
     rows.forEach((r,i)=>{
       if(r.hidden)return
       const rect=r.querySelector('i').getBoundingClientRect()
       const x=rect.left+rect.width/2-start.left,y=rect.top+rect.height/2-start.top
       if(prev&&Math.abs(x-prev.x)>.1){
         const h=Math.min(22,(y-prev.y)*.72),top=(y+prev.y-h)/2
         for(let j=0;j<=16;j++){
           const t=j/16
           add(prev.x+(x-prev.x)*t*t*(3-2*t),top+h*t)
         }
       }
       add(x,y)
       prev={i,x,y,length};points.push(prev)
     })
     if(old!==path){
       full.setAttribute('d',path);solid.setAttribute('d',path)
       current=null
     }
     fill()
   }
   function locate(distance){
     let lo=0,hi=samples.length-1
     while(hi-lo>1){
       const mid=(lo+hi)>>1
       if(samples[mid].length<=distance)lo=mid
       else hi=mid
     }
     const a=samples[lo],b=samples[hi],t=(distance-a.length)/(b.length-a.length||1)
     return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}
   }
   function render(now){
     frame=0
     if(!points.length)return
     const dt=lastFrame?Math.min(42,Math.max(1,now-lastFrame)):16
     lastFrame=now
     // Time-based easing works across different refresh rates and wheel step sizes.
     const ease=(a,b,ms)=>reduced||Math.abs(b-a)<.025?b:a+(b-a)*(-Math.expm1(-dt/ms))
     current= current===null?target:ease(current,target,54)
     const {x,y}=locate(current)
     solid.style.strokeDasharray=current+' 999999'
     tip.style.transform='translate3d('+x+'px,'+y+'px,0)'
     if(followTarget!==null){
       const start=previousY??list.scrollTop
       previousY=ease(start,followTarget,92)
       list.scrollTop=previousY
       if(previousY===followTarget)followTarget=null
     }
     if(current!==target||followTarget!==null)frame=requestAnimationFrame(render)
     else lastFrame=0
   }
   function wake(){
     if(!frame){
       if(reduced||current===null)render(performance.now())
       else frame=requestAnimationFrame(render)
     }
   }
   function follow(){
     if(!points.length||!limit)return
     followTarget=Math.max(0,Math.min(limit,locate(target).y-view*.43))
     wake()
   }
   function manual(){
     followTarget=null;previousY=null
   }
   for(const event of ['wheel','touchstart','pointerdown','keydown'])list.addEventListener(event,manual,{passive:true})
   function fill(){
     if(!points.length)return
     const pos=Math.max(0,points.findLastIndex(p=>p.i<=active))
     const p=points[pos],next=points[pos+1]
     const t=next?Math.max(0,Math.min(1,(active+ratio-p.i)/(next.i-p.i))):0
     const start=pos===0&&next?10:p.length
     target=next?start+(next.length-start)*t:p.length
     tip.classList.toggle('upward',direction<0)
     tip.hidden=points.length<2
     if(auto&&scrollMoved)follow()
     wake()
   }

   function sync(move){
     followBtn.setAttribute('aria-pressed',String(auto))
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
   const position=Math.max(0,scrollY)
   scrollMoved=position!==previousScroll
   if(scrollMoved)direction=position<previousScroll?-1:1
   previousScroll=position
   const end=Math.min(document.documentElement.scrollHeight-innerHeight,book.getBoundingClientRect().bottom+scrollY-innerHeight+28)
   const frac=end<=1?1:Math.min(1,Math.max(0,scrollY/end))
   const n=frac>=.999?100:Math.floor(frac*100),label=end<=1?'全文一屏':n+'%'

   const edge=Math.max(106,Math.min(innerHeight*.24,195))
   const stops=headings.map((el,j)=>j?Math.max(0,el.getBoundingClientRect().top+scrollY-edge):0)
   if(stops.at(-1)>end&&end>1){
     let j=stops.findIndex(y=>y>=end)
     const base=stops[j-1]
     for(let k=j;k<stops.length;k++)stops[k]=base+(end-base)*(k-j+1)/(stops.length-j)
   }
   let i=Math.max(0,stops.findLastIndex(y=>y<=scrollY+.5))
   if(position>=end)i=stops.length-1
   if(requested&&Math.abs(scrollY-requested.y)<2)i=requested.i
   ratio=i+1<stops.length?Math.max(0,Math.min(1,(scrollY-stops[i])/Math.max(1,stops[i+1]-stops[i]))):0
   b.style.setProperty('--completion',frac*100+'%')
   all('.percent').forEach(el=>{if(el.textContent!==label)el.textContent=label})
   if(active===i){trees.forEach(t=>t.fill());return}
   active=i
   if(auto)ancestors(i).forEach(j=>folded.delete(j))
   refresh(auto)
 }

 function tick(){if(!scheduled){scheduled=true;requestAnimationFrame(paint)}}
 function toggle(open){
   sheet.hidden=!open;opener.setAttribute('aria-expanded',String(open))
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
 opener.onclick=()=>{toggle(sheet.hidden);if(!sheet.hidden)q('#shut').focus({preventScroll:true})}
 q('#shut').onclick=()=>{toggle(false);opener.focus({preventScroll:true})}
 let drag
 sheet.addEventListener('touchstart',e=>{drag=e.target.closest('.tocList')?null:e.touches[0].clientY},{passive:true})
 sheet.addEventListener('touchend',e=>{if(drag!=null&&e.changedTouches[0].clientY-drag>50)toggle(false)},{passive:true})
 document.addEventListener('click',e=>{
   if(!sheet.hidden&&!e.composedPath().includes(sheet)&&!e.composedPath().includes(opener))toggle(false)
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
 addEventListener('resize',()=>{if(innerWidth>1024&&!b.classList.contains('readingOnly'))toggle(false);tick();refresh(auto)})
 new ResizeObserver(()=>{smooth?.resize();tick()}).observe(book)
 addEventListener('load',()=>{if(location.hash){const target=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(target)go(target,true)}tick()})
 paint()
})()
