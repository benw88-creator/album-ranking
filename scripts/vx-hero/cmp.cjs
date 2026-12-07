const sharp=require('C:/Users/email_qufcjsy/OneDrive/vinall-lab/scripts/node_modules/sharp');
const [a,out]=process.argv.slice(2);
(async()=>{const r=await sharp('C:/Users/email_qufcjsy/OneDrive/Vinall improvement refs/sign in ref/ref 1.png').resize({height:1688}).toBuffer({resolveWithObject:true});
const b=await sharp(a).resize({height:1688}).toBuffer();
await sharp({create:{width:r.info.width+780+20,height:1688,channels:3,background:'#444'}}).composite([{input:r.data,left:0,top:0},{input:b,left:r.info.width+20,top:0}]).png().toFile(out);})();
