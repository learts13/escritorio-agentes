import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import os from 'node:os';
const root = process.env.PIXELCORE_ROOT || path.join(os.homedir(), '.codex/skills/pixelcore');
const {createSprite, shapeRect, shapePoly, formFlat, paintSurface} = await import(pathToFileURL(path.join(root, 'assets/engine/pixelcore.js')));
const {encodePNG} = await import(pathToFileURL(path.join(root, 'scripts/lib/png.mjs')));
const out = path.join(import.meta.dirname, 'pecas'); fs.mkdirSync(out,{recursive:true});
const R=(s,x,y,w,h,c)=>paintSurface(s,shapeRect(x,y,w,h),formFlat(),{ramp:[c],body:0},{ztest:false});
const P=(s,pts,c)=>paintSurface(s,shapePoly(pts),formFlat(),{ramp:[c],body:0},{ztest:false});
function save(name,s){let a=Uint8Array.from(s.albedo); for(let i=0;i<a.length;i+=4) a[i+3]=s.aux[i]?255:0; fs.writeFileSync(`${out}/${name}.png`,encodePNG({width:s.w,height:s.h,data:a}));}
{
 const s=createSprite(24,26);R(s,1,2,22,24,0x575b57);R(s,2,4,20,20,0x395b5d);R(s,3,5,8,18,0x608e8b);R(s,13,5,8,18,0x608e8b);
 P(s,[[3,17],[3,13],[9,7],[11,7],[11,9]],0x86ac9f);P(s,[[13,17],[13,13],[19,7],[21,7],[21,9]],0x86ac9f);
 R(s,0,0,24,3,0x755440);R(s,1,0,22,1,0xc59b72);R(s,11,4,2,20,0x6e736d);R(s,3,19,8,3,0x547772);R(s,13,19,8,3,0x547772);
 R(s,9,13,1,3,0xd9c397);R(s,14,13,1,3,0xd9c397);R(s,0,24,24,2,0x9e8d79);R(s,1,24,22,1,0xd4c5a9);save('porta',s);
}
{
 const s=createSprite(22,27);R(s,1,0,20,25,0x656b64);R(s,3,2,16,21,0x477875);R(s,4,3,14,19,0x628f89);
 P(s,[[4,16],[4,12],[13,3],[17,3]],0x8eb3a4);R(s,10,2,2,21,0x6d7e75);R(s,3,19,16,3,0x537b76);
 R(s,0,24,22,3,0xa99882);R(s,1,24,20,1,0xdac9ad);save('janela',s);
}
{
 const s=createSprite(8,20);P(s,[[3,0],[5,0],[7,3],[8,15],[6,18],[5,20],[3,20],[2,18],[0,15],[1,3]],0x555754);
 R(s,1,4,6,11,0x7c7566);R(s,2,5,4,9,0xb29d7c);R(s,3,6,2,7,0xd4c39a);R(s,1,4,6,1,0x918a77);R(s,1,15,6,2,0x6a655e);R(s,3,18,2,2,0x666158);save('arandela',s);
}
{
 const s=createSprite(26,18);P(s,[[2,7],[24,7],[22,17],[4,17]],0x9f6749);R(s,0,7,26,3,0xb9805a);R(s,3,11,20,1,0xcc9368);R(s,5,16,16,2,0x795440);
 for(const [x,y] of [[3,6],[6,4],[9,5],[12,3],[15,4],[18,1],[21,5]]) {R(s,x,y,2,6,0x4c7554);R(s,x+1,y-1,3,3,0x72975e);}
 save('floreira',s);
}
// Recepção: balcão em madeira com tampo de pedra e terminal central.
{
 const s=createSprite(37,21);
 R(s,0,6,37,14,0x805e4c);R(s,2,8,33,10,0xad8060);R(s,4,9,9,7,0xb98e6a);R(s,14,9,9,7,0xb98e6a);R(s,24,9,9,7,0xb98e6a);
 R(s,0,4,37,4,0xbdb09a);R(s,1,4,35,1,0xe0d3b9);R(s,1,19,35,2,0x634c40);
 R(s,15,0,8,5,0x414e4c);R(s,16,1,6,3,0x6c8d83);R(s,18,5,2,1,0x575954);save('recepcao',s);
}
// Banco de calçada: réguas de madeira e apoios metálicos.
{
 const s=createSprite(36,22);
 R(s,1,1,34,11,0x465451);R(s,2,2,32,3,0xa86e4d);R(s,2,6,32,3,0xb78059);R(s,2,10,32,2,0xa36a4a);
 R(s,0,12,36,3,0xbd8961);R(s,2,15,32,2,0x775b49);R(s,3,17,3,5,0x4c5753);R(s,30,17,3,5,0x4c5753);
 R(s,1,0,2,13,0x596a63);R(s,33,0,2,13,0x596a63);save('banco',s);
}
