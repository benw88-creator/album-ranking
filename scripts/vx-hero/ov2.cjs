const s=require('C:/Users/email_qufcjsy/OneDrive/vinall-lab/scripts/node_modules/sharp');const fs=require('fs');
const [F,Y0,pitch,cx,cz,R]=JSON.parse(fs.readFileSync('.vx/n/cam.json','utf8')).x;
const cp=Math.cos(pitch),sp=Math.sin(pitch);
function proj(X,Z){const dx=X,dy=-1,dz=Z;// rd -> dc (inverse rotation)
 const cdy=dy*cp+dz*sp,cdz=-dy*sp+dz*cp;if(cdz<=0.01)return null;return [425.5+dx/cdz*F,Y0-cdy/cdz*F]}
let svg='<svg xmlns="http://www.w3.org/2000/svg" width="851" height="1150">';
for(const f of [1,.9,.8,.7,.6,.55,.5,.45,.4,.3,.2]){let pts=[];for(let a=0;a<6.2832;a+=.02){const p=proj(cx+Math.cos(a)*R*f,cz+Math.sin(a)*R*f);if(p)pts.push(p.map(v=>v.toFixed(1)).join(','))}
 svg+='<polyline fill="none" stroke="'+(f==1?'#f00':f==.517?'#ff0':'#0f0')+'" stroke-width="1" opacity=".8" points="'+pts.join(' ')+'"/>'}
const c=proj(cx,cz);svg+='<circle cx="'+c[0]+'" cy="'+c[1]+'" r="4" fill="#f0f"/></svg>';
console.log('centre px',c);
(async()=>{const b=await s('.vx/n/hero.png').composite([{input:Buffer.from(svg)}]).png().toBuffer();await s(b).extract({left:0,top:600,width:851,height:550}).toFile('.vx/n/ov2.png');})();
