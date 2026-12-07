const s=require('C:/Users/email_qufcjsy/OneDrive/vinall-lab/scripts/node_modules/sharp');
(async()=>{
const f='C:/Users/email_qufcjsy/OneDrive/Vinall improvement refs/sign in ref/ref 1.png';
const {data,info}=await s(f).extract({left:0,top:0,width:851,height:1150}).raw().toBuffer({resolveWithObject:true});
const W=info.width,H=info.height,c=3;let seed=7;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const px=(x,y,k)=>data[(y*W+x)*c+k];
// wordmark: vertical interpolation between clean rows, feathered at the sides
const y0=436,y1=552,x0=150,x1=700;
for(let x=x0;x<x1;x++){const fx=Math.min(1,Math.min(x-x0,x1-1-x)/30);
 for(let k=0;k<3;k++){const a=px(x,y0,k),b=px(x,y1,k);
  for(let y=y0+1;y<y1;y++){const t=(y-y0)/(y1-y0);const v=a+(b-a)*t+(rnd()-.5)*1.2;const o=(y*W+x)*c+k;data[o]=Math.max(0,Math.round(data[o]*(1-fx)+v*fx));}}}
// status bar: near-black
for(let y=24;y<96;y++)for(let x=0;x<W;x++){if(!((x>50&&x<200)||(x>600)))continue;const fx=1;for(let k=0;k<3;k++){const o=(y*W+x)*c+k;data[o]=Math.min(data[o],Math.round(rnd()*1.2));}}
// bottom: make sure it ends in pure black
for(let y=1080;y<H;y++){const t=1-(y-1080)/70;for(let x=0;x<W;x++)for(let k=0;k<3;k++){const o=(y*W+x)*c+k;data[o]=Math.round(data[o]*Math.max(0,t));}}
await s(data,{raw:{width:W,height:H,channels:3}}).png().toFile('../.vx/n/hero.png');
await s(data,{raw:{width:W,height:H,channels:3}}).webp({quality:90}).toFile('../assets/auth-hero.webp');
console.log('ok');})();
