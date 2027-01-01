'use strict';
// 手机端的两个入口页：知新 · 晨岸，温故 · 夜航。
// 原型里的手机外框、状态栏、示例切换与底部 Dock 只用于展示；
// 这里只保留页面本身，导航和上传等动作一律走站点现有的交互。

const HUB_PLACES = [
  {no:'一',key:'course',name:'知屿',note:'课程与考点'},
  {no:'二',key:'sea',name:'行海',note:'把知识连成线'},
  {no:'三',key:'threads',name:'线索',note:'跨资料追问'},
  {no:'四',key:'shelf',name:'观澜',note:'看大家分享的资料'}
];
const HUB_REVIEW_ROWS = [
  {key:'plan',name:'复习计划',note:'按考试节奏，排到每天',tone:'gold'},
  {key:'wrong',name:'错题本',note:'做错的题，再看一眼',tone:'blue'},
  {key:'tide',name:'记忆潮汐',note:'快忘的，趁现在回看',tone:'pale'}
];
const HUB_STAR = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 1.8 14.6 9.4 22.2 12 14.6 14.6 12 22.2 9.4 14.6 1.8 12 9.4 9.4Z" fill="currentColor"/></svg>';
const HUB_EMPTY_ART = `<svg class="hub-empty-art" viewBox="0 0 180 140" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 105c28-6 52-4 78 6 26-10 50-12 78-6"/>
    <path d="M12 110c28-6 52-4 78 6 26-10 50-12 78-6" opacity=".45"/>
    <path d="M90 34c-22-9-44-12-68-7v66c24-5 46-2 68 7 22-9 44-12 68-7V27c-24-5-46-2-68 7Z" fill="#fbf8ee"/>
    <path d="M90 34v66"/>
    <path d="M37 38c14-2 27 0 39 5M37 48c14-2 27 0 39 5M37 58c12-2 24 0 35 4" opacity=".5"/>
    <path d="M113 35c14-2 28 0 41 5M113 45c14-2 28 0 41 5" opacity=".5"/>
    <circle cx="137" cy="83" r="13" fill="#f3d9a6" stroke="none" opacity=".8"/>
    <path d="M137 69v28M123 83h28" opacity=".22"/>
    <path d="M124 105c10-2 20-2 30 0" opacity=".6"/>
  </g>
</svg>`;

function hubResumeHTML(){
  const c=recentCourses()[0];
  if(!c){
    return `<div class="hub-empty-day">
      ${HUB_EMPTY_ART}
      <div class="hub-empty-copy">
        <h3>${h(t('海面还空着。'))}</h3>
        <p>${h(t('放一份资料进来，从第一门课开始。'))}</p>
        <button type="button" class="hub-text-action" data-do="import">${h(t('上传一份资料'))}${ico('arrow',16)}</button>
      </div>
    </div>`;
  }
  const bits=[];
  if(c.sources?.length)bits.push(t('{n} 份资料',{n:c.sources.length}));
  if(c.points?.length)bits.push(t('{n} 个考点',{n:c.points.length}));
  return `<a class="hub-resume" href="#course/${h(c.id)}/files">
    <span class="hub-resume-seal" aria-hidden="true">${h(t('读'))}</span>
    <span class="hub-resume-copy">
      <span class="hub-resume-eyebrow">${h(t('接着读'))}</span>
      <span class="hub-resume-title">${h(c.name)}</span>
      <span class="hub-resume-meta">${bits.length?bits.join(' · '):h(t('还没有资料'))}</span>
    </span>
    <span class="hub-resume-go" aria-hidden="true">${ico('arrow',18)}</span>
  </a>`;
}

function learnHub(){
  const places=HUB_PLACES.map(p=>`<a class="hub-place" href="#${h(navTarget(p.key))}">
    <span class="hub-place-no" aria-hidden="true">${h(t(p.no))}</span>
    <span class="hub-place-copy"><span class="hub-place-name">${h(t(p.name))}</span><span class="hub-place-note">${h(t(p.note))}</span></span>
    <span class="hub-place-go" aria-hidden="true">${ico('right',18)}</span>
  </a>`).join('');
  return `<div class="hub-page hub-page--day">
    <header class="hub-hero hub-hero--day" aria-labelledby="hub-learn-title">
      <img class="hub-coast" src="assets/coast-1440.webp" srcset="assets/coast-960.webp 960w, assets/coast-1440.webp 1440w, assets/coast.webp 2172w" sizes="100vw" width="2172" height="724" alt="" aria-hidden="true" fetchpriority="high" decoding="async">
      <div class="hub-veil" aria-hidden="true"></div>
      <div class="hub-hero-copy">
        <p class="hub-kicker">${h(t('卷一 · 晨岸'))}</p>
        <h1 class="hub-title" id="hub-learn-title">${h(t('知新'))}</h1>
        <p class="hub-line">${h(t('读一点新的，就好。'))}</p>
      </div>
    </header>
    <div class="hub-body">
      ${hubResumeHTML()}
      <section class="hub-contents" aria-labelledby="hub-learn-places">
        <div class="hub-contents-head"><h2 id="hub-learn-places">${h(t('四处可去'))}</h2><span>${h(t('按你此刻想做的事'))}</span></div>
        <nav class="hub-place-list" aria-label="${h(t('知新去处'))}">${places}</nav>
      </section>
    </div>
  </div>`;
}

function reviewHub(){
  const empty=!state.courses.length;
  const rows=HUB_REVIEW_ROWS.map(r=>`<a class="hub-night-row" href="#${h(navTarget(r.key))}">
    <span class="hub-star hub-star--${r.tone}" aria-hidden="true">${HUB_STAR}</span>
    <span class="hub-night-copy"><span class="hub-night-name">${h(t(r.name))}</span><span class="hub-night-note">${h(t(r.note))}</span></span>
    <span class="hub-night-side" aria-hidden="true">${ico('right',18)}</span>
  </a>`).join('');
  return `<div class="hub-page hub-page--night">
    <header class="hub-hero hub-hero--night" aria-labelledby="hub-review-title">
      <canvas class="hub-sky" aria-hidden="true"></canvas>
      <div class="hub-night-veil" aria-hidden="true"></div>
      <div class="hub-hero-copy">
        <p class="hub-kicker">${h(t('卷二 · 夜航'))}</p>
        <h1 class="hub-title" id="hub-review-title">${h(t('温故'))}</h1>
        <p class="hub-line">${h(t('今晚，只看一处也好。'))}</p>
      </div>
    </header>
    <div class="hub-body hub-body--night">
      ${empty?`<div class="hub-night-empty"><p>${h(t('没有要回看的。今晚很静，也很好。'))}</p><a class="hub-text-action" href="#learn">${h(t('去知新'))}${ico('arrow',16)}</a></div>`:''}
      <section aria-labelledby="hub-review-places">
        <div class="hub-night-head"><h2 id="hub-review-places">${h(t(empty?'三处都在':'今夜可去'))}</h2><span>${h(t(empty?'可以慢慢来':'挑一处就好'))}</span></div>
        <nav class="hub-night-list" aria-label="${h(t('温故去处'))}">${rows}</nav>
      </section>
      <p class="hub-night-quiet">${h(t('潮水会记得你停在哪里。'))}</p>
    </div>
  </div>`;
}

function hubDrawSky(canvas){
  if(!canvas)return;
  const w=Math.round(canvas.clientWidth), h=Math.round(canvas.clientHeight);
  if(!w||!h)return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const tw=Math.round(w*dpr), th=Math.round(h*dpr);
  if(canvas.width!==tw||canvas.height!==th){canvas.width=tw;canvas.height=th}
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  const turn=Math.PI*2;
  function random(seed){
    let state=seed;
    return()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296};
  }
  function nebula(){
    const randomValue=random(431);
    const values=Float32Array.from({length:65536},randomValue);
    const mix=(x,y,u)=>x+(y-x)*u;
    function fog(x,y){
      const a=Math.floor(x),b=Math.floor(y),i=(a&255)+((b&255)<<8);
      const f=x-a,g=y-b,u=f*f*(3-2*f),v=g*g*(3-2*g);
      return mix(mix(values[i],values[(i+1)&65535],u),mix(values[(i+256)&65535],values[(i+257)&65535],u),v);
    }
    const layer=document.createElement('canvas');
    const W=layer.width=Math.min(830,Math.ceil(w*.9));
    const H=layer.height=Math.ceil(W*h/w);
    const lx=layer.getContext('2d');
    if(!lx)return;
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
    lx.putImageData(im,0,0);
    ctx.drawImage(layer,0,0,w,h);
  }
  function stars(){
    const rng=random(144);
    for(let i=0;i<w*h*.0045;i++){
      const band=i%3===0,x=rng()*w,y=(band?.96-x/w*.86+(rng()+rng()-1)*.21:rng())*h;
      const mag=Math.pow(rng(),6),radius=.22+mag*.83;
      ctx.fillStyle=rng()<.13?'#f5dbac':'#d2e6ff';
      ctx.globalAlpha=(.16+mag*.58+rng()*.15)*(y<h*.18?.37:1)*(band?.49:1);
      ctx.beginPath();ctx.arc(x,y,radius,0,turn);ctx.fill();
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
  function scaleGrid(cx,cy,r){
    ctx.save();ctx.translate(cx,cy);
    const ring=(radius,color,weight=.7)=>{
      ctx.lineWidth=weight;ctx.strokeStyle=color;ctx.beginPath();ctx.arc(0,0,radius,0,turn);ctx.stroke();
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
  function sea(){
    const rng=random(309),line=h*.886;
    const skyColor=ctx.createLinearGradient(0,line-h*.105,0,line);
    skyColor.addColorStop(0,'#3f658300');skyColor.addColorStop(1,'#61829c64');
    ctx.fillStyle=skyColor;ctx.fillRect(0,line-h*.105,w,h*.106);
    for(let k=0;k<2;k++){
      ctx.beginPath();ctx.moveTo(0,line);
      for(let i=0,extra=0;i<=w+2;i+=2){
        const u=i/w,n=Math.pow(Math.abs(u-.54)*2,2.8);
        extra=extra*.79+(rng()-.5)*1.6;
        ctx.lineTo(i,line-Math.max(0,(Math.sin(27*u+4*k)*.34+Math.sin(u*93)*.09+.89)*n*h*(.073-k*.035)+extra*.6));
      }
      ctx.lineTo(w,line+1);ctx.lineTo(0,line+1);ctx.closePath();ctx.fillStyle=k?'#0b192c':'#20334b';ctx.fill();
    }
    const seaColor=ctx.createLinearGradient(0,line,0,h);
    seaColor.addColorStop(0,'#1e344d');seaColor.addColorStop(.33,'#102139');seaColor.addColorStop(1,'#091526');
    ctx.fillStyle=seaColor;ctx.fillRect(0,line,w,h-line);
    for(let i=0;i<w*.91;i++){
      const x=rng()*w,u=rng()**2;
      ctx.fillStyle='rgba(153,195,221,'+(rng()*.2*(1-u))+')';
      ctx.fillRect(x,line+u*h*.07,1+rng()*(4+12*u),.55+rng()*.48);
    }
    const sail=w<520?.58:.92;
    ctx.save();ctx.translate(w*.745,line+1);ctx.scale(sail,sail);
    ctx.fillStyle='#c9d9e3';ctx.beginPath();ctx.moveTo(0,-33);ctx.lineTo(0,-5);ctx.lineTo(-13,-5);ctx.closePath();ctx.fill();
    ctx.fillStyle='#9fafc5';ctx.beginPath();ctx.moveTo(2,-25);ctx.lineTo(12,-5);ctx.lineTo(2,-5);ctx.closePath();ctx.fill();
    ctx.fillStyle='#081524';ctx.beginPath();ctx.moveTo(-16,-3);ctx.lineTo(16,-3);ctx.lineTo(9,1);ctx.lineTo(-12,1);ctx.closePath();ctx.fill();
    ctx.fillStyle='#edd3a1';ctx.fillRect(1,-4.5,2,2);
    for(let i=0;i<9;i++){ctx.fillStyle='rgba(210,223,231,'+(.38-.04*i)+')';ctx.fillRect(-8+rng()*6,2+i*1.75,rng()*13+.6,1);}
    ctx.restore();
  }
  nebula();stars();scaleGrid(w*.70,h*.60,Math.min(w*.25,h*.28));sea();
}
let hubResizeTimer=0;
function hubMount(){
  const canvases=[...document.querySelectorAll('#app canvas.hub-sky')];
  for(const canvas of canvases)requestAnimationFrame(()=>hubDrawSky(canvas));
  if(hubResizeTimer)return;
  window.addEventListener('resize',()=>{
    window.clearTimeout(hubResizeTimer);
    hubResizeTimer=window.setTimeout(()=>{
      document.querySelectorAll('#app canvas.hub-sky').forEach(hubDrawSky);
    },140);
  });
  hubResizeTimer=-1;
}
