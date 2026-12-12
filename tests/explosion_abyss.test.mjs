import assert from 'node:assert/strict';
import { abyssPhases, abyssFanPoint, abyssVortexPoint } from '../Modified/1.mod/Content/Explosion/ExplosionAbyss.js';
assert.deepEqual(abyssPhases(0), { fan: 0, vortex: 0, galaxy: 0 });
assert.ok(abyssPhases(5).fan > 0.9);
assert.ok(abyssPhases(20).vortex > 0.9);
assert.ok(abyssPhases(28).galaxy > 0.9);
assert.deepEqual(abyssPhases(44.05), { fan: 0, vortex: 0, galaxy: 0 });
for (let i = 0; i < 5; i++) {
  const p = abyssFanPoint(i, 0, 18, 100, 200, -1);
  assert.equal(p.x, 100); assert.equal(p.y, 200);
}
for (let t = 0; t <= 45; t += 0.25) {
 for (let i = 0; i < 5; i++) for (let n = 0; n <= 14; n++) {
  const u = n/14;
  for (const p of [abyssFanPoint(i,u,t,100,200,1), abyssVortexPoint(i,u,t,100,200)]) {
   assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && p.width > 0);
  }
 }
 const a=abyssPhases(t), b=abyssPhases(t+0.001);
 for (const k of ['fan','vortex','galaxy']) assert.ok(a[k]>=0 && a[k]<=1 && Math.abs(a[k]-b[k])<0.01);
}
console.log('Abyss timeline, anchor, continuity and geometry checks passed');
