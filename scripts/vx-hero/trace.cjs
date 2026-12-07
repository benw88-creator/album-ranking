const s=require('C:/Users/email_qufcjsy/OneDrive/vinall-lab/scripts/node_modules/sharp');
(async()=>{
const {data,info}=await s('.vx/n/hero.png').greyscale().blur(.8).raw().toBuffer({resolveWithObject:true});const W=info.width,H=info.height;
const L=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=W||y>=H)return 0;return data[y*W+x]};
function track(x,y,ang,steps){const pts=[[x,y]];let a=ang;for(let i=0;i<steps;i++){let best=-1,ba=a;for(let da=-.5;da<=.5;da+=.05){const aa=a+da;const nx=x+Math.cos(aa)*3,ny=y+Math.sin(aa)*3;
 // ridge: centre brighter than both sides perpendicular
 const px=-Math.sin(aa),py=Math.cos(aa);const c=L(nx,ny),sd=(L(nx+px*3,ny+py*3)+L(nx-px*3,ny-py*3))/2;const sc=c-sd*.9+ (c*.15);if(sc>best){best=sc;ba=aa}}
 a=a*.6+ba*.4;x+=Math.cos(a)*3;y+=Math.sin(a)*3;if(x<0||x>=W||y<600||y>1100)break;pts.push([+x.toFixed(1),+y.toFixed(1),L(x,y)])}return pts}
const seeds=JSON.parse(process.argv[2]);const out=[];
for(const [sx,sy] of seeds){// refine seed to local max along x
 let bx=sx,bv=-1;for(let x=sx-8;x<=sx+8;x++){const v=L(x,sy);if(v>bv){bv=v;bx=x}}
 const up=track(bx,sy,-Math.PI/2,200),dn=track(bx,sy,Math.PI/2,260);out.push({seed:[bx,sy],up,dn});}
require('fs').writeFileSync('.vx/n/trace.json',JSON.stringify(out));
let svg='<svg xmlns="http://www.w3.org/2000/svg" width="851" height="1150">';
for(const o of out)for(const arr of [o.up,o.dn])svg+='<polyline fill="none" stroke="#f00" stroke-width="1.2" points="'+arr.map(p=>p[0]+','+p[1]).join(' ')+'"/>';
svg+='</svg>';
const b=await s('.vx/n/hero.png').composite([{input:Buffer.from(svg)}]).png().toBuffer();await s(b).extract({left:0,top:600,width:851,height:550}).toFile('.vx/n/tr1.png');
})();
