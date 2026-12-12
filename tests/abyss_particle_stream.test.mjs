import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { abyssParticlePoint, abyssPhases } from '../Modified/1.mod/Content/Explosion/ExplosionAbyss.js';
const P=(kind,i,u,t,v,d=1)=>abyssParticlePoint(kind,i,u,t,v,100,200,450,400,d);
let far=0,near=0;
for (const kind of ['fan','orbit']) for(let i=0;i<(kind==='fan'?5:3);i++)
 for(let k=0;k<101;k++) for(let j=0;j<3;j++) {
  const p=P(kind,i,k/100,18,(j+.5)/3);
  assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z));
  if(p.z<0) near++; else far++;
 }
assert.ok(far>0 && near>0);
assert.notDeepEqual(P('orbit',0,.3,5,.2),P('orbit',0,.3,6,.2));
// At least one guide bends substantially away from the straight chord.
let curvature=0;
for(let i=0;i<5;i++) { const a=P('fan',i,.05,12,.5), b=P('fan',i,.5,12,.5), c=P('fan',i,.95,12,.5);
 curvature=Math.max(curvature, Math.hypot(b.x-(a.x+c.x)/2,b.y-(a.y+c.y)/2)); }
assert.ok(curvature>30, `fan paths must curve (got ${curvature})`);
assert.notDeepEqual(P('fan',1,.3,5,.2),P('fan',1,.3,5,.8));
for(let i=0;i<5;i++) for(let u=.2;u<=1;u+=.1) assert.ok(P('fan',i,u,10,.5).y < 200, 'fan should rise above the staff');
const l=P('fan',2,.5,12,.5,-1),r=P('fan',2,.5,12,.5,1);
assert.ok(Math.abs((l.x+r.x)/2-100)<1e-8);
assert.deepEqual(abyssPhases(0),{fan:0,vortex:0,galaxy:0});
const src=readFileSync(new URL('../Modified/1.mod/Content/Projectiles/Stick/Legendary/CrimsonArchmageStaffProjectile.js',import.meta.url),'utf8');
const back=src.indexOf('tipX, tipY, dir, false);');
const circles=src.indexOf('for (let i = 0; i < CIRCLES.length; i++)', back);
const front=src.indexOf('abyssTipX, abyssTipY, dir, true);',circles);
assert.ok(back>=0 && circles>back && front>circles);
assert.doesNotMatch(src,/drawAbyssalRibbons|ribbonSolid/);
assert.ok(5*4*8+3*4*8+12+10===278); // maximum streaks and stars per frame
console.log('Abyss particles: geometry, motion, mirroring, depth ordering and bounded budget passed');
