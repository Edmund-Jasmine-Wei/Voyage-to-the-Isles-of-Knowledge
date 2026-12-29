'use strict';
// Voyager interactions + fixed-seed sky. Only the background is drawn on canvas;
// nodes, reading and controls stay keyboard-accessible HTML.
const initVoyager=(()=>{
 let grid=true,skyImage=null,sizeKey='',observer,frame,lastBound=null;
 const turn=Math.PI*2;
 function paint(ctx,w,h,cy,radius){
 function random(seed){
  let state=seed;
  return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296};
 }
 function nebula(w,h){
  const randomValue=random(431);
  const values=Float32Array.from({length:65536},randomValue);
  const mix=(x,y,u)=>x+(y-x)*u;
  function fog(x,y){
   const a=Math.floor(x),b=Math.floor(y),i=(a&255)+((b&255)<<8);
   const f=x-a,g=y-b,u=f*f*(3-2*f),v=g*g*(3-2*g);
   return mix(mix(values[i],values[(i+1)&65535],u),mix(values[(i+256)&65535],values[(i+257)&65535],u),v);
  }
  const layer=document.createElement('canvas'),W=layer.width=Math.min(830,Math.ceil(w*.9)),H=layer.height=Math.ceil(W*h/w);
  const lx=layer.getContext('2d');if(!lx)return;
  const im=lx.createImageData(W,H),d=im.data;
  for(let j=0,m=0;j<H;j++){
   for(let i=0;i<W;i++,m+=4){
    const x=i/W,y=j/H,q=3*i/H,r=3*y;
    const cloud=fog(q,r)*.43+fog(q*2.1,r*2.1)*.25+fog(q*4.5,r*4.5)*.17+fog(q*11,r*11)*.09+fog(q*23,r*23)*.06;
    const band=(y-.96+x*.86+(cloud-.5)*.42);
    const bright=Math.exp(-band*band*20)*cloud*cloud*2.4;
    const glow=(Math.sin(Math.PI*y)*(.66+cloud*.45)+cloud*.33);
    const strength=bright*Math.pow(Math.sin(Math.PI*y),.5),grain=(randomValue()-.5)*3;
    d[m]=7+glow*6+strength*21+grain;
    d[m+1]=16+glow*14+strength*31+grain;
    d[m+2]=30+glow*23+strength*47+grain;
    d[m+3]=255;
   }
  }
  lx.putImageData(im,0,0);ctx.drawImage(layer,0,0,w,h);
 }
 function stars(w,h){
  const rng=random(144);
  for(let i=0;i<w*h*.0045;i++){
   const band=i%3===0,x=rng()*w,y=(band ? .96-x/w*.86+(rng()+rng()-1)*.21 : rng())*h;
   const mag=Math.pow(rng(),6),radius=.22+mag*.83;
   ctx.fillStyle=rng()<.13?'#f5dbac':'#d2e6ff';
   ctx.globalAlpha=(.16+mag*.58+rng()*.15)*(y<h*.18 ? .37 : 1)*(band ? .49 : 1);
   ctx.beginPath();ctx.arc(x,y,radius,0,turn);ctx.fill()
  }
  ctx.globalAlpha=1;
  const anchors=[[.095,.43],[.126,.682],[.254,.417],[.37,.69],[.44,.24],[.57,.398],[.613,.856],[.671,.497],[.721,.238],[.817,.701],[.932,.339],[.914,.826]];
  for(const [u,v] of anchors){
   const x=w*u,y=h*v,r=1.2+rng()*.9;
   const g=ctx.createRadialGradient(x,y,.1,x,y,r*7);
   g.addColorStop(0,'#dbeaff');g.addColorStop(.14,'#b7d9fc8a');g.addColorStop(.43,'#b8dbff18');g.addColorStop(1,'#aed9ff00');
   ctx.fillStyle=g;ctx.fillRect(x-r*7,y-r*7,r*14,r*14);
   ctx.fillStyle='#d7eaffbc';ctx.beginPath();ctx.moveTo(x-r*2.6,y);
   ctx.quadraticCurveTo(x,y,x,y-r*4);ctx.quadraticCurveTo(x,y,x+r*2.6,y);
   ctx.quadraticCurveTo(x,y,x,y+r*4);ctx.quadraticCurveTo(x,y,x-r*2.6,y);ctx.fill();
  }
 }
 function scale(w,h,cx,cy,r){
  ctx.save();ctx.translate(cx,cy);
  const ring=(radius,color,weight=.7)=>{
   ctx.lineWidth=weight;ctx.strokeStyle=color;ctx.beginPath();ctx.arc(0,0,radius,0,turn);ctx.stroke()
  };
  ring(r,'#a9cce643');ring(r-7,'#a9cce628');ring(.71*r,'#a9cce62d');ring(.4*r,'#a9cce62c');
  ctx.setLineDash([2,5]);ring(r*1.22,'#bddffa2f');ring(.56*r,'#bddffa2f');ctx.setLineDash([]);
  ctx.font='italic '+(w<530?10:12)+'px Georgia,serif';ctx.textAlign='center';ctx.textBaseline='middle';
  for(let i=0;i<360;i+=w<520?2:1){
   const theta=i/360*turn,x=Math.sin(theta),y=-Math.cos(theta),long=i%30===0;
   const tick=long?12:i%10===0?7:3;
   ctx.lineWidth=long?1:.7;ctx.strokeStyle=long?'#c9d9e88f':'#a9cce65a';
   ctx.beginPath();ctx.moveTo(x*r,y*r);ctx.lineTo(x*(r+tick),y*(r+tick));ctx.stroke();
   if(long){
    ctx.fillStyle='#aac6e0aa';
    if(i%90===0||w>600)ctx.fillText(i%90===0?'NESW'[i/90]:i+'°',x*(r+25),y*(r+25));
    ctx.strokeStyle='#afcced23';ctx.lineWidth=.6;ctx.setLineDash([2,4]);
    ctx.beginPath();ctx.moveTo(x*(r*.16),y*(r*.16));ctx.lineTo(x*(r-8),y*(r-8));ctx.stroke();ctx.setLineDash([]);
   }
  }
  ctx.rotate(-.38);
  for(let i=-2;i<=2;i++){
   ctx.strokeStyle=i===0?'#bad5e340':'#9abede24';ctx.lineWidth=.75;ctx.beginPath();
   ctx.moveTo(-w,r*(.2+i*.41));ctx.quadraticCurveTo(0,r*(-.61+i*.51),w,r*(.2+i*.41));ctx.stroke();
  }
  ctx.restore();
 }
 function sea(w,h){
  const rng=random(309),line=h*.886;
  const skyColor=ctx.createLinearGradient(0,line-h*.105,0,line);
  skyColor.addColorStop(0,'#3f658300');skyColor.addColorStop(1,'#61829c64');
  ctx.fillStyle=skyColor;ctx.fillRect(0,line-h*.105,w,h*.106);
  for(let k=0;k<2;k++){
   ctx.beginPath();ctx.moveTo(0,line);
   for(let i=0,extra=0;i<=w+2;i+=2){
    const u=i/w,n=Math.pow(Math.abs(u-.54)*2,2.8);
    extra=extra*.79+(rng()-.5)*1.6;
    ctx.lineTo(i,line-Math.max(0,(Math.sin(27*u+4*k)*.34+Math.sin(u*93)*.09+.89)*n*h*(.073-k*.035)+extra*.6))
   }
   ctx.lineTo(w,line+1);ctx.lineTo(0,line+1);ctx.closePath();ctx.fillStyle=k?'#0b192c':'#20334b';ctx.fill()
  }
  const seaColor=ctx.createLinearGradient(0,line,0,h);
  seaColor.addColorStop(0,'#1e344d');seaColor.addColorStop(.33,'#102139');seaColor.addColorStop(1,'#091526');ctx.fillStyle=seaColor;
  ctx.fillRect(0,line,w,h-line);
  for(let i=0;i<w*.91;i++){
   const x=rng()*w,u=rng()**2;
   ctx.fillStyle='rgba(153,195,221,'+(rng()*.2*(1-u))+')';
   ctx.fillRect(x,line+u*h*.07,1+rng()*(4+12*u),.55+rng()*.48)
  }
  const sail=w<520 ? .58 : .92;
  ctx.save();ctx.translate(w*.405,line+1);ctx.scale(sail,sail);
  ctx.fillStyle='#c9d9e3';ctx.beginPath();ctx.moveTo(0,-33);ctx.lineTo(0,-5);ctx.lineTo(-13,-5);ctx.closePath();ctx.fill();
  ctx.fillStyle='#9fafc5';ctx.beginPath();ctx.moveTo(2,-25);ctx.lineTo(12,-5);ctx.lineTo(2,-5);ctx.closePath();ctx.fill();
  ctx.fillStyle='#081524';ctx.beginPath();ctx.moveTo(-16,-3);ctx.lineTo(16,-3);ctx.lineTo(9,1);ctx.lineTo(-12,1);ctx.closePath();ctx.fill();
  ctx.fillStyle='#edd3a1';ctx.fillRect(1,-4.5,2,2);
  for(let i=0;i<9;i++){ctx.fillStyle='rgba(210,223,231,'+(.38-.04*i)+')';ctx.fillRect(-8+rng()*6,2+i*1.75,rng()*13+.6,1)}
  ctx.restore();
 }

  nebula(w,h);
  stars(w,h);
  if(grid&&radius>7)scale(w,h,w*.5,cy,radius);
  sea(w,h);
 }
 function refresh(){
  const sky=document.querySelector('#voyager .v-sky');
  if(!sky){observer?.disconnect();skyImage=null;sizeKey='';return}
  const chart=sky.querySelector('.v-map'),canvas=sky.querySelector('#v-field');
  const ctx=canvas?.getContext('2d');
  if(!ctx)return;
  const w=sky.clientWidth,h=sky.clientHeight;
  if(!w||!h)return;
  const d=Math.min(2,window.devicePixelRatio||1);
  const cy=chart.offsetTop+chart.offsetHeight*.49;
  const radius=Math.min(w*.405,chart.offsetHeight*.452);
  const key=[w,h,d,cy,radius,grid].join('/');
  if(sizeKey!==key){
   const img=document.createElement('canvas');
   img.width=Math.round(w*d);img.height=Math.round(h*d);
   const off=img.getContext('2d');
   if(!off)return;
   off.scale(d,d);
   paint(off,w,h,cy,radius);
   skyImage=img;sizeKey=key;
  }
  if(canvas.width!==skyImage.width||canvas.height!==skyImage.height){
   canvas.width=skyImage.width;canvas.height=skyImage.height;
  }
  ctx.drawImage(skyImage,0,0);
 }
 function queue(){cancelAnimationFrame(frame);frame=requestAnimationFrame(refresh)}
 function expand(btn,open){
  const box=document.getElementById(btn.getAttribute('aria-controls'));
  if(!box)return;
  box.hidden=!open;
  btn.setAttribute('aria-expanded',String(open));
  if(btn.hasAttribute('data-vcheck'))btn.textContent=open?t('收起答案'):t('核对答案');
 }
 function bind(root){
  root.addEventListener('click',e=>{
   const node=e.target.closest('.v-node');
   if(node)return seaSelect(+node.dataset.vi);
   const step=e.target.closest('[data-vstep]');
   if(step)return seaSelect(seaVisit.index+Number(step.dataset.vstep));
   const rel=e.target.closest('[data-vrel]');
   if(rel){
    seaSelect(+rel.dataset.vrel);
    const name=document.querySelector('#voyager .v-name');
    name?.setAttribute('tabindex','-1');name?.focus({preventScroll:true});
    return;
   }
   const src=e.target.closest('.v-source');
   if(src)return expand(src,src.getAttribute('aria-expanded')!=='true');
   const mini=e.target.closest('.v-mini');
   if(mini)return expand(mini,mini.getAttribute('aria-expanded')!=='true');
   const aqOpt=e.target.closest('[data-aq-opt]');
   if(aqOpt){if(typeof seaQuizAnswer==='function')return seaQuizAnswer('choice',aqOpt.dataset.aqOpt);return}
   if(e.target.closest('[data-aq-next]')){if(typeof seaQuizAdvance==='function')return seaQuizAdvance();return}
   if(e.target.closest('[data-aq-restart]')){if(typeof seaQuizRestart==='function')return seaQuizRestart();return}
   if(e.target.closest('[data-aq-branch-toggle]')){if(typeof seaQuizBranch==='function')return seaQuizBranch();return}
   if(e.target.closest('[data-aq-branch-close]')){if(typeof seaQuizBranch==='function')return seaQuizBranch(false);return}
   const check=e.target.closest('[data-vcheck]');
   if(check)return expand(check,check.getAttribute('aria-expanded')!=='true');
   const modes=e.target.closest('.v-modes');
   if(modes){
    grid=!grid;
    modes.setAttribute('aria-pressed',String(grid));
    modes.querySelector('span').textContent=grid?t('隐藏网格'):t('显示网格');
    return queue();
   }
   const menu=e.target.closest('.v-menu');
   if(menu){
    const list=document.getElementById('v-navlist'),open=!list.classList.contains('open');
    list.classList.toggle('open',open);menu.setAttribute('aria-expanded',String(open));return;
   }
   if(!e.target.closest('.v-navlist'))document.getElementById('v-navlist')?.classList.remove('open');
  });
  root.addEventListener('submit',e=>{
   const form=e.target.closest('[data-aq-form]');
   if(form){e.preventDefault();if(typeof seaQuizAnswer==='function'){const input=form.querySelector('[data-aq-input]');seaQuizAnswer('fill',input?input.value:'')}return}
   const branch=e.target.closest('[data-aq-branch-form]');
   if(branch){e.preventDefault();if(typeof seaBranchAsk==='function'){const input=branch.querySelector('[data-aq-branch-input]');seaBranchAsk(input?input.value:'')}}
  });
  root.addEventListener('keydown',e=>{
   if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
   if(!e.target.closest('.v-node'))return;
   e.preventDefault();
   seaSelect(seaVisit.index+(e.key==='ArrowRight'?1:-1));
   document.querySelector('#voyager .v-node[aria-pressed=true]')?.focus({preventScroll:true});
  });
 }
 function init(){
  const root=document.getElementById('voyager');
  if(!root){observer?.disconnect();skyImage=null;sizeKey='';lastBound=null;return}
  if(lastBound!==root){
   lastBound=root;
   bind(root);
   observer?.disconnect();
   if(typeof ResizeObserver==='function'){observer=new ResizeObserver(queue);observer.observe(root.querySelector('.v-sky'))}
   else window.addEventListener('resize',queue);
  }
  sizeKey='';queue();
 }
 return init;
})();
