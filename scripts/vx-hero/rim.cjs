const s=require('C:/Users/email_qufcjsy/OneDrive/vinall-lab/scripts/node_modules/sharp');
(async()=>{const {data,info}=await s('.vx/n/hero.png').greyscale().raw().toBuffer({resolveWithObject:true});const W=info.width,H=info.height;
const L=(x,y)=>data[y*W+x];
const pts=[];
for(let x=0;x<W;x+=10){let best=-1,by=0;for(let y=560;y<820;y++){// rim = peak of lum whose lower neighbour (y+6) is much darker
 const v=L(x,y);const below=L(x,Math.min(H-1,y+7));const sc=v-below*.9; if(sc>best){best=sc;by=y}}
 pts.push([x,by,best])}
console.log(JSON.stringify(pts.map(p=>p.join(':'))));})()
