import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {abyssPhases,abyssParticlePoint} from '../Modified/1.mod/Content/Explosion/ExplosionAbyss.js';
const src=readFileSync(new URL('../Modified/1.mod/Content/Projectiles/Stick/Legendary/CrimsonArchmageStaffProjectile.js',import.meta.url),'utf8');
const code=src.slice(src.indexOf('const ABYSS_SHADES ='),src.indexOf('\nfunction spawnPrismSparkle'));
const calls=[];
const ctx={Math,abyssPhases,abyssParticlePoint,
 Color:{new:(r,g,b,a)=>({r,g,b,a})},
 glow:(r,g,b,k)=>({r:Math.round(r*k),g:Math.round(g*k),b:Math.round(b*k),a:0}),
 originFor:(key,x,y)=>({X:x,Y:y}),
 fastDraw:(tex,x,y,col,rot,org,sx,sy)=>calls.push({tex,x,y,col,sx,sy}),
 whiteTint:(k)=>({r:Math.round(255*k),g:Math.round(255*k),b:Math.round(255*k),a:Math.round(255*k)}),
 drawGlow:()=>{},drawFlare:()=>{}};
vm.createContext(ctx);vm.runInContext(code,ctx);
const st={tx:450,ty:400}, tex={Width:128,Height:64}, textures=[tex,tex,tex], star={Width:128,Height:128};
for(const sec of [3,12,20,28,35,43]) {
 const counts=[];
 for(const front of [false,true]) {
  calls.length=0;ctx.drawAbyssParticles(st,sec,false,1,textures,star,100,200,1,front);
  const streaks=calls.filter(c=>c.tex===tex);
  assert.ok(streaks.length>0,`${sec}: ${front} pass empty`);
  assert.ok(streaks.some(c=>c.col.a===0) && streaks.some(c=>c.col.a>0), `${sec}: both material and additive glints required`);
  assert.ok(streaks.some(c=>c.col.b>=100),`${sec}: particles too dim`);
  for(const c of calls) assert.ok([c.x,c.y,c.sx,c.sy,c.col.b].every(Number.isFinite));
  assert.ok(streaks.every(c=>c.sy>=18/64));
  counts.push(calls.length);
 }
 assert.ok(counts[0]+counts[1]<=278,`budget exceeded at ${sec}`);
}
calls.length=0;ctx.drawAbyssParticles(st,0,false,1,textures,star,100,200,1,false);assert.equal(calls.length,0);
console.log('Mocked particle draw path: both depth passes emit bright bounded sprites across heavy-cast timeline');
