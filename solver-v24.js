// Crossed Wires v24 | 8-frame motion tracking in mean wire coordinates.
const ROI_Y0 = 78;
const ROI_Y1 = 447;
const RH = ROI_Y1 - ROI_Y0 + 1; // 370
// Half as many transfers across the SDK boundary. Leave 550 ms
// for the host's image copies, initialization and dispatch.
const SAMPLE_TIMES = [0,400,800,1200,1600,2000,2400,2800];
const ROUND_BUDGET_MS = 950;
const STATE_FRAMES = [];
let STATE_BULB = -1;
let STATE_W = 720;
let STATE_DONE = false;
let STATE_CAPTURE_MS = 0;

function detectBulb(width, height, pixels) {
  const u32 = new Uint32Array(pixels.buffer, pixels.byteOffset, width * height);
  const scores = new Float32Array(12);
  const yHi = height < 72 ? height : 72;
  for (let y = 14; y < yHi; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const c = u32[row + x];
      const r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
      if (r > 180 && g > 140 && r - b > 60) {
        const idx = ((x - 29.5) / 60.0 + 0.5) | 0;
        if (idx >= 0 && idx < 12) scores[idx] += (r - b) + (g - b) * 0.5;
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 12; i++) if (scores[i] > scores[best]) best = i;
  return best;
}

function extractFrame(width, height, pixels) {
  const u32 = new Uint32Array(pixels.buffer, pixels.byteOffset, width * height);
  return u32.slice(ROI_Y0 * width, (ROI_Y1 + 1) * width);
}

// A node represents a point on the time-averaged wire. Its horizontal
// displacement is a*sin(t)+b*cos(t), and vertical displacement is
// ratio*(a*cos(t)-b*sin(t)). Motion coordinates here are in pixels.
const ratio = 7.5/9.5;
const sn = Array.from({length:8}, (_,i) => Math.sin(i*Math.PI/4));
const cs = Array.from({length:8}, (_,i) => Math.cos(i*Math.PI/4));
const turns = [0, -0.47, 0.47, -0.94, 0.94];
const turnSin = turns.map(Math.sin), turnCos = turns.map(Math.cos);

// Project the cross-section offsets onto the constant, sine and cosine
// components. The inverse rotation converts these to orbit corrections.
function advance(frames, W, s, dx, dy, stride) {
  const x = s.x+stride*dx, y = s.y+stride*dy;
  if (x<4 || x>W-5 || y<3 || y>RH-4) return null;
  const nx = -dy, ny = dx;
  const a = s.a+s.da, b = s.b+s.db;
  let z=0, u=0, v=0, missing=0;
  const count=8;
  // A projected point outside the image must not wrap to another row.
  const ox=nx*1.8, oy=ny*1.8;
  for(let j=0;j<count;j++){
    const i=j;
    const si=sn[i], co=cs[i], img=frames[i];
    const px=x+a*si+b*co+0.5, py=y+ratio*(a*co-b*si)+0.5;
    if(px<3 || px>=W-3 || py<3 || py>=RH-3)return null;
    const m=(img[(py|0)*W+(px|0)]>>>8)&255;
    const l=(img[((py-oy)|0)*W+((px-ox)|0)]>>>8)&255;
    const r=(img[((py+oy)|0)*W+((px+ox)|0)]>>>8)&255;
    let d=(r-l)*0.007;
    if(m<105){
      if(l<105 && r<105) {
        if(++missing>count*0.375) return null;
      } else d*=1.75;
    }
    z+=d; u+=d*si; v+=d*co;
  }
  const inv=2/(count*(nx*nx+ratio*ratio*ny*ny));
  const da=s.da+(u*nx+v*ny*ratio)*inv;
  const db=s.db+(v*nx-u*ny*ratio)*inv;
  const na=s.a+da, nb=s.b+db;
  if(na*na+nb*nb>155)return null;
  z/=count;
  const rx=x+z*nx, ry=y+z*ny;
  const vx=rx-s.x, vy=ry-s.y;
  const len=Math.sqrt(vx*vx+vy*vy);
  const bend=1-(vx*s.dx+vy*s.dy)/len;
  if(bend>1.2)return null;
  // Evaluate the fitted path at the endpoint and halfway along the step.
  let loss=0, worst=0;
  for(let j=0;j<count;j++){
    const i=j;
    const si=sn[i], co=cs[i], img=frames[i];
    const px=rx+na*si+nb*co+0.5, py=ry+ratio*(na*co-nb*si)+0.5;
    const mx=px-0.5*(vx+da*si+db*co), my=py-0.5*(vy+ratio*(da*co-db*si));
    if(px<1 || px>=W-1 || py<1 || py>=RH-1)return null;
    const g=(img[(py|0)*W+(px|0)]>>>8)&255;
    const h=(img[(my|0)*W+(mx|0)]>>>8)&255;
    const err=(g<200?(200-g)*0.006:0)+(h<180?(180-h)*0.006:0);
    loss+=err;
    if(err>worst)worst=err;
  }
  const accel=(da-s.da)*(da-s.da)+(db-s.db)*(db-s.db);
  const dc=loss*26/count+worst*1.8+bend*9+0.32*accel+0.08*(da*da+db*db);
  return {x:rx,y:ry,a:na,b:nb,dx:vx/len,dy:vy/len,da:0.55*da+0.35*s.da,db:0.55*db+0.35*s.db,
    cost:s.cost+dc,peak:Math.max(dc,s.peak)};
}

function orbitTrace(frames,W,start,dir,deadline,width=5,stride=5,partial=null){
  const origin=29.5+60*start;
  let beam=[{x:origin,y:dir===1?5:RH-6,dx:0,dy:dir,a:0,b:0,da:0,db:0,cost:0,peak:0}];
  const ends=[];
  let best=Infinity;
  for(let step=0;step<340 && beam.length;step++){
    if(Date.now()>=deadline)break;
    const next=[];
    for(const s of beam){
      if(partial && s.y>partial.y){partial.y=s.y;partial.x=s.x;}
      if(dir===1?s.y>RH-32:s.y<32){
        const p=Math.round((s.x-29.5)/60);
        if(p>=0 && p<12 && Math.abs(s.x-29.5-60*p)<19){
          const c=s.cost+3*s.peak;
          if(!ends[p]||c<ends[p].c)ends[p]={p,c,r:s.cost,steps:step};
          if(c<best)best=c;
        }
        continue;
      }
      if(step>8 && (dir===1?s.y<16:s.y>RH-16))continue;
      for(let j=0;j<turns.length;j++){
        const dx=s.dx*turnCos[j]-s.dy*turnSin[j];
        const dy=s.dx*turnSin[j]+s.dy*turnCos[j];
        const n=advance(frames,W,s,dx,dy,stride);
        if(n && n.cost<best+20 && n.cost<420)next.push(n);
      }
    }
    next.sort((a,b)=>a.cost-b.cost);
    beam=[];
    outer:for(const n of next){
      for(const q of beam){
        const x=n.x-q.x,y=n.y-q.y,a=n.a-q.a,b=n.b-q.b;
        if(x*x+y*y<6 && a*a+b*b<3 && n.dx*q.dx+n.dy*q.dy>0.89)continue outer;
      }
      beam.push(n);
      if(beam.length===width)break;
    }
  }
  return ends.filter(Boolean).sort((a,b)=>a.c-b.c);
}
function solveFromFrames(frames,W,bulb,captureMs){
  const start=Date.now(), deadline=start+ROUND_BUDGET_MS-Math.min(captureMs,ROUND_BUDGET_MS);
  const partial={x:29.5+60*bulb,y:0};
  const scores=new Float64Array(12);
  const phaseLogs=[], bwdLogs=[];
  // Complete the first pass before starting secondary searches. On slower
  // hosts this avoids abandoning every candidate at a per-pass deadline.
  for(const stride of [6,5,4]){
    if(Date.now()+55>=deadline)break;
    const res=orbitTrace(frames,W,bulb,1,deadline,4,stride,partial);
    phaseLogs.push(res.length ? res[0].p+1 : 0);
    for(const t of res)scores[t.p]+=Math.exp(-(t.c-res[0].c)*0.10-t.c*0.008);
  }

  // A path back to a different bulb is evidence against a plug. An
  // interrupted or empty search carries no evidence in either direction.
  const top=Array.from(scores.keys()).filter(p=>scores[p]>0)
    .sort((a,b)=>scores[b]-scores[a]).slice(0,2);
  for(const stride of [5,4,6]){
    for(const p of top){
      if(Date.now()+55>=deadline)break;
      const rev=orbitTrace(frames,W,p,-1,deadline,4,stride);
      bwdLogs.push([p+1,rev.length ? rev[0].p+1 : 0]);
      if(!rev.length)continue;
      if(rev[0].p===bulb){
        scores[p]+=1.2*Math.exp(-rev[0].c*0.008);
        if(phaseLogs.length===3 && phaseLogs.every(q=>q===p+1))break;
      }
      else if(rev.some(t=>t.p===bulb))scores[p]+=0.2;
      else scores[p]*=0.65;
    }
    if(phaseLogs.length===3 && phaseLogs.every(q=>q===phaseLogs[0]) && bwdLogs[0]?.[1]===bulb+1)break;
  }
  let plug=scores.indexOf(Math.max(...scores));
  const ran=phaseLogs.length+bwdLogs.length;
  if(!scores[plug]){
    plug=Math.max(0,Math.min(11,Math.round((partial.x-29.5)/60)));
    phaseLogs.push('partial@'+Math.round(partial.y));
  }
  return {plug,ran,ms:Date.now()-start,phaseLogs,bwdLogs};
}

function solve(challenge) {
  if (STATE_DONE) { challenge.wait(100); return; }
  const start = Date.now();
  const f = challenge.observe();
  if (STATE_BULB < 0) {
    STATE_BULB = detectBulb(f.width, f.height, f.pixels);
    STATE_W = f.width;
  }
  STATE_FRAMES.push(extractFrame(f.width, f.height, f.pixels));
  STATE_CAPTURE_MS += Date.now() - start;
  const idx = STATE_FRAMES.length;
  if (idx >= SAMPLE_TIMES.length) {
    const res = solveFromFrames(STATE_FRAMES, STATE_W, STATE_BULB, STATE_CAPTURE_MS);
    challenge.log({
      b: STATE_BULB + 1,
      p: res.plug + 1,
      ms: res.ms,
      n: res.ran,
      ph: res.phaseLogs,
      bw: res.bwdLogs,
    });
    challenge.click(29.5 + 60 * res.plug, 500);
    STATE_DONE = true;
    return;
  }
  challenge.wait(Math.max(20, SAMPLE_TIMES[idx] - f.time));
}
