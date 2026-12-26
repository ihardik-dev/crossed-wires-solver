// Crossed Wires v23. Bidirectional search with local path agreement.
// Twelve short searches start at the plugs. They can meet the bulb's
// route before either search has reached the opposite edge.
const PERIOD = 3200;
const N = 16;
const TOP = 80;
const HEIGHT = 366;
const ASPECT = 0.81;
const frames = [];
let origin = -1, used = 0, sent = false;

function findLight(image) {
  const votes = new Uint32Array(12);
  for (let y=16; y<61; y+=2) {
    for (let x=0; x<image.width; x+=2) {
      const k = (y*image.width+x)*4, data = image.pixels;
      if (data[k]>210 && data[k+1]>150 && data[k+2]<150) votes[Math.floor(x/60)]++;
    }
  }
  return votes.indexOf(Math.max(...votes));
}

function strip(image) {
  const w=image.width;
  return new Uint32Array(image.pixels.buffer,image.pixels.byteOffset+TOP*w*4,HEIGHT*w).slice();
}

// Cross sections are measured at multiple instants on the same cycle.
// Fit the mean offset and first harmonic to a local intensity centroid.
const sine = [], cosine = [];
for (let i=0;i<N;i++) {
  sine.push(Math.sin(2*Math.PI*i/N));
  cosine.push(Math.cos(2*Math.PI*i/N));
}
const fan = [0,-0.54,0.54,-1.08,1.08];
const left = fan.map(Math.sin), ahead = fan.map(Math.cos);
function probe(images,w,node,ux,uy,step,offset,skip) {
  let px=node.x+ux*step, py=node.y+uy*step;
  const ax=node.a+node.va, by=node.b+node.vb;
  const dx=-uy*1.65, dy=ux*1.65;
  let sum=0, s=0, c=0, energy=0, gaps=0, wide=0;
  const n=N/skip;
  for (let i=offset;i<N;i+=skip) {
    const im=images[i], sn=sine[i], cs=cosine[i];
    const x=px+ax*cs+by*sn+0.5, y=py+ASPECT*(by*cs-ax*sn)+0.5;
    if (x<4 || x>=w-4 || y<4 || y>=HEIGHT-4) return;
    const mid=((im[(y|0)*w+(x|0)]>>8)&255)-30;
    const a=((im[((y+dy)|0)*w+((x+dx)|0)]>>8)&255)-30;
    const b=((im[((y-dy)|0)*w+((x-dx)|0)]>>8)&255)-30;
    let num=a-b, den=mid+a+b;
    if (den<100 && ++gaps>n/4) return;
    if (a>50) {
      const l=((im[((y+2*dy)|0)*w+((x+2*dx)|0)]>>8)&255)-30;
      num+=2*l; den+=l;
    }
    if (b>50) {
      const r=((im[((y-2*dy)|0)*w+((x-2*dx)|0)]>>8)&255)-30;
      num-=2*r; den+=r;
    }
    // A very wide stripe often contains two wires. Limit its influence.
    const d=den<100 ? 0 : 1.65*num/(den>760 ? 2*den : den);
    if (den>760) wide++;
    sum+=d;
    s+=d*sn;
    c+=d*cs;
    energy+=d*d;
  }
  const lateral=sum/n, sinPart=2*s/n, cosPart=2*c/n;
  const scale=1/(uy*uy+ASPECT*ASPECT*ux*ux);
  const da=-(cosPart*uy+sinPart*ASPECT*ux)*scale;
  const db=(cosPart*ASPECT*ux-sinPart*uy)*scale;
  const a=ax+da, b=by+db;
  if (a*a+b*b>150) return;
  px-=uy*lateral;
  py+=ux*lateral;
  const vx=px-node.x, vy=py-node.y, norm=1/Math.sqrt(vx*vx+vy*vy);
  const turn=1-(vx*node.u+vy*node.v)*norm;
  if (turn>1.05) return;
  const residual=energy/n-lateral*lateral-(sinPart*sinPart+cosPart*cosPart)/2;
  // Require support between adjacent cross sections as well. A jump
  // over a dark gap can otherwise look like an excellent continuation.
  let unsupported=0;
  for(let i=offset;i<N;i+=skip) {
    const sn=sine[i], cs=cosine[i];
    const x=px+a*cs+b*sn+0.5, y=py+ASPECT*(b*cs-a*sn)+0.5;
    const gx=x-0.5*(vx+(a-node.a)*cs+(b-node.b)*sn);
    const gy=y-0.5*(vy+ASPECT*((b-node.b)*cs-(a-node.a)*sn));
    const im=images[i];
    if (((im[(y|0)*w+(x|0)]>>8)&255)<165) unsupported++;
    if (((im[(gy|0)*w+(gx|0)]>>8)&255)<140) unsupported++;
  }
  const cost=turn*5+residual*0.7+unsupported*18/n+0.20*(da*da+db*db)+
    (gaps*6+wide*0.10)/n+0.03*((a-node.a)**2+(b-node.b)**2);
  return {x:px,y:py,u:vx*norm,v:vy*norm,a,b,
    va:0.9*node.va+0.6*da,vb:0.9*node.vb+0.6*db,
    cost:node.cost+cost,peak:Math.max(node.peak,cost),prev:node};
}

function walk(images,w,index,dir,step,width,offset,skip,end) {
  let tip={x:29.5+60*index,y:dir>0?5:HEIGHT-6,u:0,v:dir,
    a:0,b:0,va:0,vb:0,cost:0,peak:0,prev:null};
  let active=[tip], best=null, value=Infinity, plug=-1;
  for (let t=0;t<300 && active.length;t++) {
    if (Date.now()>=end) break;
    const options=[];
    for (const node of active) {
      const distance=dir>0 ? HEIGHT-node.y : node.y;
      if (distance<30) {
        const dest=Math.round((node.x-29.5)/60);
        const score=node.cost+2*node.peak;
        if (dest>=0 && dest<12 && Math.abs(node.x-29.5-dest*60)<20 && score<value) {
          plug=dest; best=node; value=score;
        }
        continue;
      }
      if (t>9 && distance>HEIGHT-18) continue;
      for (let j=0;j<fan.length;j++) {
        const ux=node.u*ahead[j]-node.v*left[j];
        const uy=node.v*ahead[j]+node.u*left[j];
        const next=probe(images,w,node,ux,uy,step,offset,skip);
        if (next && next.cost<value && next.cost<300) options.push(next);
      }
    }
    options.sort((x,y)=>x.cost-y.cost);
    active=[];
    choose:for (const q of options) {
      for (const r of active) {
        if ((q.x-r.x)**2+(q.y-r.y)**2<5 && (q.a-r.a)**2+(q.b-r.b)**2<4) continue choose;
      }
      active.push(q);
      if (active.length===width) break;
    }
    if (active.length && (active[0].y-tip.y)*dir>0) tip=active[0];
  }
  return {plug,tip:best||tip};
}
// Index each route in coarse spatial cells. Points are compared in
// continuous coordinates after the lookup. Reverse tangents must oppose
// the forward tangent and their displacement coefficients must agree.
function indexPath(tip) {
  const bins=[];
  for (let p=tip;p;p=p.prev) {
    const k=(p.x>>4)+48*(p.y>>4);
    if (!bins[k]) bins[k]=[];
    bins[k].push(p);
  }
  return bins;
}

function overlap(bins,tip) {
  let run=0,longest=0;
  for (let q=tip;q;q=q.prev) {
    const k=((q.x-7)>>4)+48*((q.y-7)>>4);
    let best=0;
    for (let r=0;r<=48;r+=48) for(let i=k+r;i<=k+r+1;i++) {
      const cell=bins[i];
      if(!cell) continue;
      for(const p of cell) {
        const align=-(p.u*q.u+p.v*q.v);
        if(align<0.72) continue;
        const metric=(p.x-q.x)**2+(p.y-q.y)**2+3*((p.a-q.a)**2+(p.b-q.b)**2);
        if(metric<49) best=Math.max(best,align*(1-metric/49));
      }
    }
    run=best>0 ? run+best : Math.max(0,run-2);
    if(run>longest)longest=run;
  }
  return longest;
}

function connect(images,w,source,end) {
  const routes=[], weights=new Float64Array(12), tested=[];
  function forward(step,width,phase,skip=2) {
    const path=walk(images,w,source,1,step,width,phase,skip,end);
    routes.push({plug:path.plug,bins:indexPath(path.tip)});
    if(path.plug>=0) weights[path.plug]+=1;
  }
  // Use the complete cycle for the primary trace, then half cycles for speed.
  forward(6,4,0,1);
  if (Date.now()+65<end) forward(5,4,1);
  const order=Array.from(weights.keys()).sort((a,b)=>weights[b]-weights[a]);
  // Prioritize forward leads. A plug absent from every forward result
  // can still win by meeting two long partial paths.
  for(const p of order) {
    if(Date.now()+35>=end)break;
    const back=walk(images,w,p,-1,6,2,1,2,end);
    tested.push(p);
    if(back.plug===source)weights[p]+=1.6;
    else if(back.plug>=0)weights[p]-=0.3;
    for(const f of routes) {
      const match=overlap(f.bins,back.tip);
      weights[p]+=Math.min(1.6,match/20);
    }
  }
  if(Date.now()+70<end)forward(4.5,5,0);
  let plug=weights.indexOf(Math.max(...weights));
  if(weights[plug]<=0)plug=source;
  return {plug,tested:tested.length,forward:routes.map(f=>f.plug)};
}

function solve(challenge) {
  if(sent){ challenge.wait(20); return; }
  const start=Date.now(), image=challenge.observe();
  if(origin<0)origin=findLight(image);
  frames.push(strip(image));
  used+=Date.now()-start;
  if(frames.length<N) {
    challenge.wait(Math.max(20,frames.length*PERIOD/N-image.time));
    return;
  }
  const result=connect(frames,image.width,origin,Date.now()+Math.max(0,1230-used));
  challenge.log({bulb:origin, ...result});
  challenge.click(30+result.plug*60,500);
  sent=true;
}
