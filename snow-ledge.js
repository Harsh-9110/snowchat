/**
 * mountSnow(ledge, {stage, sample, onReadout}) returns the controls below.
 * Use a positioned, untransformed stage containing the ledge, e.g. a relative
 * section with overflow:hidden. Leave some space above the ledge for gestures.
 * Without a stage the canvas covers the viewport. Call destroy() on unmount.
 */
export function mountSnow(ledge, {stage = document.body, sample = false, onReadout = () => {}} = {}) {
  const canvas = document.createElement('canvas');
  const grip = document.createElement('div');
  const position = stage === document.body ? 'fixed' : 'absolute';
  canvas.style.cssText = 'position:'+position+';inset:0;width:100%;height:100%;z-index:2;pointer-events:none';
  // The DOM still owns the text field. Only the ledge has an interactive zone.
  grip.style.cssText = 'position:'+position+';z-index:3;touch-action:none;user-select:none;cursor:grab';
  for (const el of [canvas,grip]) { el.setAttribute('aria-hidden','true'); stage.append(el); }
  const ctx = canvas.getContext('2d'), abort = new AbortController();
  const listen = (el,name,fn) => el.addEventListener(name,fn,{signal:abort.signal});
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const rand = Math.random, tau = 2*Math.PI, step = 5;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = !reduced.matches, inspect = false, frame, last, clock=0, previousReadout='';
  let W,H,L,T,width,box,dpr,depth=[],flakes=[],stacks=[],flying=[],dust=[],hand=null;
  let pointer={x:0,y:0}, probe=.51;
  const col = x => clamp(Math.floor((x-L)/step),0,depth.length-1);
  const surface = x => T-depth[col(x)];
  const inside = x => x>=L && x<L+width;
  const flake = (initial=false) => {
    const z=rand();
    return {x:rand()*W,y:initial?rand()*H:-4,r:.55+1.6*z,vy:20+45*z,phase:rand()*tau};
  };
  function measure() {
    box=canvas.getBoundingClientRect();
    const b=ledge.getBoundingClientRect();
    W=box.width; H=box.height; L=b.left-box.left; T=b.top-box.top;
    const next=Math.max(1,b.width), scale=Math.min(2,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(W*scale)||canvas.height!==Math.round(H*scale)||scale!==dpr) {
      dpr=scale; canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
    }
    if(width!==next) {
      const n=Math.ceil(next/step),old=depth;
      depth=Array.from({length:n},(_,i)=>old[Math.floor(i*old.length/n)]||0);
      width=next;
    }
  }
  function reset() {
    canvas.hidden=false;
    measure();
    depth=depth.map((_,i)=>sample? 16+3*Math.cos(i*.19)+2*Math.sin(i*.41)+rand():0);
    const s=Math.min(1,width/465);
    stacks=sample?[{u:.18,r:[16*s,12*s]},{u:.64,r:[23*s,18*s,14*s]},{u:.83,r:[15*s]}]:[];
    flakes=Array.from({length:clamp(Math.ceil(W*H/4700),64,350)},()=>flake(true));
    hand=null; dust=[]; flying=[]; grip.style.cursor='grab'; paint();
  }
  // Keep the pile as a row of heights in CSS pixels. Share each hit with neighbors.
  function deposit(i) {
    for(let j=-3;j<=3;j++){
      const k=i+j;
      if(k>=0 && k<depth.length) depth[k]=Math.min(34,depth[k]+.85*(1-Math.abs(j)/4)*(1-depth[k]/34));
    }
  }
  function circles(stack) {
    const x=L+stack.u*width;
    let y=surface(x)+3;
    return stack.r.map(r=>{y-=r;const item={x,y,r};y-=r*.79;return item});
  }
  const topOf = s => circles(s).at(-1);
  function burst(x,y) {
    if(reduced.matches) return;
    for(let i=0;i<19;i++) dust.push({x,y,vx:rand()*170-85,vy:-rand()*160,t:.3+rand()*.35});
  }
  function stackBall(target,r) {
    const p=topOf(target);
    if(target.r.length===3) { stacks.splice(stacks.indexOf(target),1);burst(p.x,p.y+15); }
    else { target.r.push(Math.min(r,p.r*.84));burst(p.x,p.y-p.r); }
  }
  function land(b) {
    stacks.push({u:clamp((b.x-L)/width,0,1),r:[b.r]});
    if(stacks.length>40) stacks.shift();
  }
  function physics(dt) {
    clock+=dt;
    for(const f of flakes){
      const before=f.y;
      f.x=(f.x+(7+15*Math.sin(f.phase+clock*1.23))*dt+W)%Math.max(W,1);
      f.y+=f.vy*dt;
      const y=surface(f.x);
      if(inside(f.x)&&before<y&&f.y>=y){deposit(col(f.x)); Object.assign(f,flake());}
      else if(f.y>H+4) Object.assign(f,flake());
    }
    flying=flying.filter(b=>{
      const before=b.y+b.r;
      b.vy+=900*dt; b.y+=b.vy*dt; b.x+=b.vx*dt;
      for(const s of stacks) {
        const p=topOf(s);
        if(Math.abs(p.x-b.x)<p.r+b.r*.75 && before<=p.y-p.r && b.y+b.r>=p.y-p.r) {
          stackBall(s,b.r);return false;
        }
      }
      if(inside(b.x)&&before<=surface(b.x)&&b.y+b.r>=surface(b.x)){land(b);return false;}
      return b.y<H+40 && b.x>-45 && b.x<W+45;
    });
    dust=dust.filter(p=>{p.t-=dt;p.vy+=380*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;return p.t>0});
  }
  function dot(x,y,r,c){
    ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
  }
  function ball({x,y,r}){
    const g=ctx.createLinearGradient(x-r*.3,y-r,x+r*.15,y+r);
    g.addColorStop(0,'#fff');g.addColorStop(.65,'#eff7ff');g.addColorStop(1,'#b3cde3');
    dot(x,y,r,g);
  }
  function figure(s){
    const parts=circles(s), head=parts.at(-1), body=parts.at(-2);
    if(!body){ball(head);return;}
    const {x,y,r}=head;
    ctx.strokeStyle='#876458';ctx.lineWidth=2.2;ctx.lineCap='round';
    for(const sign of [-1,1]){
      ctx.beginPath();ctx.moveTo(x,body.y+body.r*.3);
      ctx.lineTo(x+sign*body.r*1.5,body.y-body.r*.6);
      ctx.moveTo(x+sign*body.r*1.26,body.y-body.r*.46);
      ctx.lineTo(x+sign*body.r*1.22,body.y-body.r*.83);ctx.stroke();
    }
    for(const p of parts) {
      ball(p);
      if(p!==head) for(const h of [-.24,.28]) dot(x,p.y+p.r*h,p.r*.095,'#34445b');
    }
    const dx=clamp((pointer.x-x)/120,-1,1),dy=clamp((pointer.y-y)/150,-1,1);
    for(const side of [-1,1])dot(x+(side*.34+dx*.17)*r,y+(-.2+.13*dy)*r,r*.115,'#172641');
    ctx.fillStyle='#fa8849';ctx.beginPath();ctx.moveTo(x+dx*r*.1,y-r*.04);
    ctx.lineTo(x+(dx>=0?1:-1)*r*.83,y+r*.22);ctx.lineTo(x+dx*r*.1,y+r*.21);ctx.fill();
    if(parts.length===3) {
      ctx.strokeStyle='#fa795c';ctx.lineWidth=.37*r;ctx.beginPath();
      ctx.moveTo(x-r*.8,y+r*.74);ctx.quadraticCurveTo(x,y+r*1.02,x+r*.8,y+r*.74);
      ctx.moveTo(x+r*.44,y+r*.86);ctx.lineTo(x+r*.69,y+r*1.55);ctx.stroke();
    }
  }
  function paint() {
    ctx.clearRect(0,0,W,H);
    grip.hidden=!enabled;canvas.hidden=!enabled;
    if(!enabled){onReadout({columns:depth.length,depth:0,snowmen:0});previousReadout='';return;}
    if(!W||!H)return;
    for(const f of flakes){
      ctx.globalAlpha=.2+f.r*.27;
      if(!inside(f.x)||f.y<T||f.y>T+ledgeHeight) dot(f.x,f.y,f.r,'#eef8ff');
    }
    ctx.globalAlpha=1;
    for(const s of stacks)figure(s);
    if(inspect){
      depth.forEach((h,i)=>{
        ctx.fillStyle=i===col(L+width*probe)?'#ffb784':'#83dcf4';
        ctx.fillRect(L+i*step,T-h,Math.min(step-1,width-i*step),h);
      });
      ctx.strokeStyle='#ffc192';ctx.setLineDash([4,4]);ctx.beginPath();
      ctx.moveTo(L,T);ctx.lineTo(L+width,T);ctx.stroke();ctx.setLineDash([]);
      const x=L+probe*width,y=surface(x);
      ctx.strokeStyle='#ffc192';ctx.beginPath();ctx.moveTo(x,T-93);ctx.lineTo(x,y);ctx.stroke();
      dot(x,y,4,'#ffb784');
      const ax=clamp(x,82,W-82);
      ctx.fillStyle='#ffceab';ctx.beginPath();ctx.roundRect(ax-74,T-118,148,26,7);ctx.fill();
      ctx.font='bold 12px monospace';ctx.fillStyle='#142235';ctx.textAlign='center';
      ctx.fillText('depth['+col(x)+'] = '+Math.round(T-y)+' px',ax,T-101);
    }else{
      ctx.beginPath();ctx.moveTo(L,T+2);
      depth.forEach((h,i)=>ctx.lineTo(L+i*step,T-h));
      ctx.lineTo(L+width,T-depth.at(-1));ctx.lineTo(L+width,T+2);ctx.closePath();
      ctx.fillStyle='#edf6ff';ctx.fill();
    }
    for(const p of dust) dot(p.x,p.y,1.6,'#edf6ff');
    for(const b of flying) ball(b);
    if(hand)ball(hand);
    // Bound the hit region to the snow, leaving the rest of the app clickable.
    const maxH=Math.max(45,...stacks.map(s=>{const p=topOf(s);return T-p.y+p.r+5}));
    Object.assign(grip.style,{left:L+'px',top:(T-maxH)+'px',width:width+'px',height:maxH+'px'});
    const data={columns:depth.length,depth:Math.round(depth[col(L+probe*width)]),snowmen:stacks.filter(s=>s.r.length>1).length};
    const id=JSON.stringify(data);
    if(id!==previousReadout){previousReadout=id;onReadout(data);}
  }
  function point(e){
    const b=canvas.getBoundingClientRect();
    pointer={x:e.clientX-b.left,y:e.clientY-b.top};
    if(inside(pointer.x))probe=(pointer.x-L)/width;
    return pointer;
  }
  listen(grip,'pointerdown',e=>{
    if(hand||e.button!==0)return;
    const {x,y}=point(e);
    const s=stacks.find(s=>circles(s).some(p=>Math.hypot(x-p.x,y-p.y)<=p.r+6));
    if(!s && y<surface(x)-20)return;
    const r=s?s.r.pop():6;
    if(s&&!s.r.length)stacks.splice(stacks.indexOf(s),1);
    hand={id:e.pointerId,x,y:Math.min(y,surface(x)-r),r,px:x,py:y,time:e.timeStamp,vx:0,vy:0,roll:!s};
    grip.setPointerCapture(e.pointerId);grip.style.cursor='grabbing';
  });
  listen(window,'pointermove',e=>{
    if(!enabled)return;
    const {x,y}=point(e),b=hand;
    if(!b||b.id!==e.pointerId)return;
    const elapsed=Math.max(.009,(e.timeStamp-b.time)/1000);
    if(b.roll&&inside(x)&&y>surface(x)-25&&y<T+18&&Math.abs(x-b.px)>0){
      for(let i=Math.min(col(b.px),col(x));i<=Math.max(col(b.px),col(x));i++){
        const removed=Math.min(depth[i],10);
        depth[i]-=removed;
        b.r=Math.min(26,Math.sqrt(b.r*b.r+removed*step/Math.PI));
      }
    }
    b.vx=clamp((x-b.px)/elapsed,-630,630);
    b.vy=clamp((y-b.py)/elapsed,-600,600);
    Object.assign(b,{x,y:inside(x)?Math.min(y,surface(x)-b.r):y,px:x,py:y,time:e.timeStamp});
  });
  function release(e) {
    const b=hand;if(!b||b.id!==e.pointerId)return;
    hand=null;grip.style.cursor='grab';
    const target=stacks.find(s=>{
      const p=topOf(s);
      return Math.abs(p.x-b.x)<p.r+b.r && b.y<=p.y+p.r && b.y>p.y-p.r-b.r-35;
    });
    if(target){stackBall(target,b.r);return;}
    if(e.timeStamp-b.time>80||e.type!=='pointerup'){b.vx=0;b.vy=0;}
    if(inside(b.x)&&b.y+b.r>=surface(b.x)-2&&b.vy>=-90&&Math.abs(b.vx)<380)land(b);
    else { if(inside(b.x))b.y=Math.min(b.y,surface(b.x)-b.r-1);flying.push(b); }
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])listen(grip,event,release);
  function tick(now) {
    if(!enabled||document.hidden)return;
    measure();
    if(!W||!H){frame=requestAnimationFrame(tick);return;}
    const dt=Math.min(.05,(now-(last||now))/1000);last=now;
    physics(dt);paint();frame=requestAnimationFrame(tick);
  }
  function start() {
    cancelAnimationFrame(frame);last=0;
    canvas.hidden=!enabled;grip.hidden=!enabled;
    if(enabled&&!document.hidden)frame=requestAnimationFrame(tick);
  }
  listen(document,'visibilitychange',start);
  listen(reduced,'change',()=>setEnabled(!reduced.matches));
  function setEnabled(value){
    enabled=!!value;hand=null;grip.style.cursor='grab';start();
  }
  let ledgeHeight=ledge.getBoundingClientRect().height;
  const observer=new ResizeObserver(()=>{ledgeHeight=ledge.getBoundingClientRect().height});
  observer.observe(ledge);
  reset();start();
  return {
    reset, setEnabled, get enabled(){return enabled},
    setInspect(v){inspect=!!v},
    addBall(){
      if(!enabled)setEnabled(true);
      const u=.42;
      const s=stacks.find(s=>Math.abs(s.u-u)*width<20);
      if(s)stackBall(s,16);else stacks.push({u,r:[20]});
    },
    destroy(){enabled=false;cancelAnimationFrame(frame);observer.disconnect();abort.abort();canvas.remove();grip.remove();}
  };
}
