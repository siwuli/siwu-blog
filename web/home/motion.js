const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const smooth=!reduced&&window.Lenis?new Lenis({lerp:.093,autoRaf:true}):null
const jump=y=>smooth?smooth.scrollTo(y,{duration:1.25}):window.scrollTo(0,y)
$('#down').onclick=()=>jump($('#bio').offsetTop)


$('#mini').onclick=()=>play.click()
for(const ev of ['play','pause'])song.addEventListener(ev,()=>$('#mini').classList.toggle('playing',!song.paused))
const lead=$('.hero>div'),jet=$('.jet'),curve=$('#route'),len=curve.getTotalLength()
let start=0,px=0,py=0,x=0,y=0,burst=[],fine=matchMedia('(pointer:fine)').matches
function fly(f){
 const a=curve.getPointAtLength(f*len),b=curve.getPointAtLength(f*len+1)
 jet.setAttribute('transform','translate('+a.x+' '+a.y+') rotate('+Math.atan2(b.y-a.y,b.x-a.x)*57.296+')')
}
fly(.995)
function enter(){
 if(document.body.classList.contains('ready'))return
 document.body.classList.add('ready')
 if(reduced)return
 start=performance.now()
 const ease='cubic-bezier(.19,1,.22,1)'
 ;['header','.eyebrow','h1','.hero p','.social','#mini','.walltools'].forEach((k,i)=>{
 $(k).animate([{opacity:0,transform:'translateY(44px) rotate(-2deg)'},{opacity:1,transform:'none'}],{duration:950,delay:240+i*95,easing:ease,fill:'backwards'})
 })
 const ink=$('.sign path'),size=ink.getTotalLength()
 ink.animate([{strokeDasharray:size,strokeDashoffset:size},{strokeDasharray:size,strokeDashoffset:0}],{duration:1050,delay:720,fill:'backwards',easing:'ease-out'})
 $('#arc').animate([{opacity:0},{opacity:.85}],{delay:450,duration:850,fill:'backwards'})
 setTimeout(()=>$('#intro')?.remove(),1000)
}
if(reduced)enter()
else{
 bg.addEventListener('load',enter,{once:true})
 if(bg.naturalWidth)enter()
 setTimeout(enter,3200)
}
const canvas=$('#dust'),ctx=canvas.getContext('2d')
function size(){canvas.width=innerWidth;canvas.height=innerHeight}
size();addEventListener('resize',size)
function sparks(e,n){
 if(reduced)return
 for(let i=0;i<n;i++){
 let angle=Math.random()*6.28,v=Math.random()*4+1
 burst.push({x:e.clientX,y:e.clientY,vx:Math.cos(angle)*v,vy:Math.sin(angle)*v,t:1,r:3+Math.random()*7})
 }
}
addEventListener('pointermove',e=>{
 if(!fine)return
 px=e.clientX/innerWidth-.5;py=e.clientY/innerHeight-.5

})

function star(x,y,r,alpha,color){
 ctx.fillStyle=color;ctx.globalAlpha=alpha;ctx.beginPath()
 ctx.moveTo(x,y-r);ctx.quadraticCurveTo(x,y,x+r*.72,y);ctx.quadraticCurveTo(x,y,x,y+r);ctx.quadraticCurveTo(x,y,x-r*.72,y);ctx.quadraticCurveTo(x,y,x,y-r);ctx.fill()
}
function frame(now){
 requestAnimationFrame(frame)
 if(document.hidden)return
 const w=innerWidth,h=innerHeight,progress=Math.min(1,Math.max(0,scrollY/h)),age=start?Math.max(0,now-start):0
 x+=(px-x)*.065;y+=(py-y)*.065
 bg.style.transform='translate3d('+(-x*2.6)+'%,'+(-y*2.6-progress*3)+'%,0) scale('+(1.035+progress*.17+.18*Math.pow(Math.max(0,1-age/1850),3))+')'
 lead.style.transform='translate3d('+x*25+'px,'+(y*20+progress*h*.28)+'px,0)'
 lead.style.opacity=Math.max(0,1-progress*1.65)
 if(age<2300)fly(.995*(1-Math.pow(1-Math.min(1,Math.max(0,age-430)/1700),3)))
 ctx.clearRect(0,0,w,h)
 if(scrollY<h){
 for(let i=0;i<38;i++){
 const dx=(i*397.43+now*.012*(1+i%4))%w,dy=(h+i*187.37-now*.014%h+Math.sin(i+now/1400)*19)%h
 star(dx,dy,4+i%8,.46+.43*Math.sin(now*.002+i),'#fff')
 }}
 burst=burst.filter(p=>p.t>0)
 burst.forEach((p,i)=>{p.x+=p.vx;p.y+=p.vy;p.vy+=.07;p.t-=.032;star(p.x,p.y,p.r*p.t,Math.max(0,p.t),i%2?'#ff735d':'#fff')})
}
if(!reduced)requestAnimationFrame(frame)
$('.hero').addEventListener('click',e=>{
 if(e.target!==$('.hero')||reduced||document.body.classList.contains('focus'))return
 const paper=$('.brand svg').cloneNode(true),pos=jet.getBoundingClientRect()
 const dx=e.clientX-pos.left,dy=e.clientY-pos.top
 Object.assign(paper.style,{position:'fixed',pointerEvents:'none',top:pos.top+'px',left:pos.left+'px',width:'42px',height:'42px',zIndex:6})
 document.body.append(paper)
 const turn=Math.atan2(dy,dx)*180/Math.PI+45
 paper.animate([{transform:'rotate('+turn+'deg) scale(.4)'},{transform:'translate('+dx*.58+'px,'+(dy*.5-95)+'px) rotate('+turn+'deg) scale(1.35)',offset:.52},{transform:'translate('+dx+'px,'+dy+'px) rotate('+(turn+32)+'deg) scale(.15)'}],{duration:850,easing:'ease-in-out'}).finished.then(()=>{paper.remove()})
})
