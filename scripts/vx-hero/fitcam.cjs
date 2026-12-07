const fs=require('fs');
const tr=JSON.parse(fs.readFileSync('.vx/n/trace.json','utf8'))[0];
const rim=[];for(let x=0;x<=850;x+=10){if(x>300&&x<430)continue;}
// rim points measured earlier
const rimRaw="0:762 10:759 20:756 30:753 40:750 50:747 60:744 70:742 80:739 90:736 100:734 110:732 120:729 130:727 140:725 150:723 160:721 170:719 180:717 190:715 200:714 210:712 220:710 230:709 240:707 250:706 260:704 270:703 280:702 290:701 300:699 430:687 440:686 450:685 460:684 480:683 500:682 520:680 540:679 560:679 580:678 600:678 620:677 640:677 660:677 680:677 700:677 720:678 740:678 760:678 780:679 800:680 820:681 840:682 850:682".split(' ').map(t=>t.split(':').map(Number));
const arc=[];
// good arc: upper track until it veers (x<=520, y>=750), lower track x<=700
for(const p of tr.up){if(p[0]<=520&&p[1]>=752&&p[1]<=858)arc.push([p[0],p[1]])}
for(const p of tr.dn){if(p[0]<=700)arc.push([p[0],p[1]])}
const arcS=arc.filter((_,i)=>i%3==0);
console.log('rim',rimRaw.length,'arc',arcS.length);
function resid(P,pt){const [F,Y0,pitch,cx,cz,R]=P;const cp=Math.cos(pitch),sp=Math.sin(pitch);
 const dx=(pt[0]-425.5)/F,dy=(Y0-pt[1])/F;const rx=dx,ry=dy*cp-sp,rz=dy*sp+cp;if(ry>=-1e-4)return 10;const t=1/(-ry);return Math.hypot(rx*t-cx,rz*t-cz);}
function cost(P){const rho=P[6];let c=0;for(const p of rimRaw){const d=resid(P,p);c+=((d-P[5])/P[5])**2}
 for(const p of arcS){const d=resid(P,p);c+=((d-rho*P[5])/P[5])**2*1.5}
 c+=((P[1]-923)/3000)**2; if(P[6]<.3||P[6]>.9)c+=10; if(P[2]<.12||P[2]>.6)c+=10+Math.abs(P[2]-.3); if(P[0]<1500||P[0]>6000)c+=10+Math.abs(P[0]-3000)/1000; if(P[5]<.3||P[4]<P[5]*.5)c+=10; return c}
function nm(x0,iters){const n=x0.length;let S=[x0.slice()];for(let i=0;i<n;i++){const y=x0.slice();y[i]+=Math.abs(y[i])*.08+.02;S.push(y)}
 let f=S.map(cost);for(let it=0;it<iters;it++){const o=f.map((v,i)=>i).sort((a,b)=>f[a]-f[b]);S=o.map(i=>S[i]);f=o.map(i=>f[i]);
 const c=Array(n).fill(0);for(let i=0;i<n;i++)for(let j=0;j<n;j++)c[j]+=S[i][j]/n;
 const xr=c.map((v,j)=>v+(v-S[n][j])),fr=cost(xr);
 if(fr<f[0]){const xe=c.map((v,j)=>v+2*(v-S[n][j])),fe=cost(xe);if(fe<fr){S[n]=xe;f[n]=fe}else{S[n]=xr;f[n]=fr}}
 else if(fr<f[n-1]){S[n]=xr;f[n]=fr}else{const xc=c.map((v,j)=>v+.5*(S[n][j]-v)),fc=cost(xc);if(fc<f[n]){S[n]=xc;f[n]=fc}else{for(let i=1;i<=n;i++){S[i]=S[i].map((v,j)=>S[0][j]+.5*(v-S[0][j]));f[i]=cost(S[i])}}}}
 return {x:S[0],f:f[0]}}
let best=null;
for(let r=0;r<60;r++){const x0=[1600+Math.random()*3500,600+Math.random()*700,.15+Math.random()*.4,.3+Math.random()*1.2,2+Math.random()*3,.8+Math.random()*1.2,.4+Math.random()*.5];
 let res=nm(x0,2500);res=nm(res.x,2500);if(!best||res.f<best.f){best=res}}
console.log(JSON.stringify(best));
fs.writeFileSync('.vx/n/cam.json',JSON.stringify(best));
