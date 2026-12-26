// Pixel-only measurements on fixed cuts through the animated wire area.
import sharp from 'sharp';
import { loadSuites } from './suites.mjs';
import { join } from 'node:path';

const {folder,labels}=loadSuites().dev;
const stats=[[],[]];
for(const id of Object.keys(labels).slice(0,12)){
  const frames=await Promise.all(Array.from({length:16},(_,i)=>
    sharp(join(folder,id,'ms'+i*200+'.png')).extractChannel('green').raw().toBuffer()));
  for(const vertical of [0,1]){
    const stride=vertical?720:1;
    for(let y=110;y<415;y+=5)for(let x=20;x<700;x+=5){
      const k=y*720+x;
      if(frames[0][k]<190)continue;
      const track=[];
      let last=0;
      for(const f of frames){
        let mid=Math.round(last),left=mid,right=mid;
        for(let d=1;d<=5;d++){
          if(f[k+left*stride]>125)break;
          left=mid+(f[k+(mid+d)*stride]>125?d:-d);
        }
        if(f[k+left*stride]<=125)break;
        right=left;
        while(left>-22&&f[k+(left-1)*stride]>125)left--;
        while(right<22&&f[k+(right+1)*stride]>125)right++;
        if(right-left>4 || right-left<2)break;
        const center=(left+right)*0.5;
        if(Math.abs(center-last)>5)break;
        track.push(center);
        last=center;
      }
      if(track.length!==16 || Math.abs(track[15]-track[0])>5)continue;
      let a=0,b=0,s=0;
      track.forEach((d,i)=>{
        a+=Math.cos(i*Math.PI/8)*d/8;
        b+=Math.sin(i*Math.PI/8)*d/8;
        s+=d/16;
      });
      const rms=Math.sqrt(track.reduce((v,d,i)=>
        v+(d-s-a*Math.cos(i*Math.PI/8)-b*Math.sin(i*Math.PI/8))**2,0)/16);
      if(rms<1.0)stats[vertical].push(Math.hypot(a,b));
    }
  }
}
for(const [i,v] of stats.entries()){
  v.sort((a,b)=>a-b);
  console.log(i?'vertical':'horizontal',v.length,'p25, median, p75, p90, p95',
    [0.25,0.5,0.75,0.9,0.95].map(p=>v[Math.floor(p*v.length)]?.toFixed(2)));
}
