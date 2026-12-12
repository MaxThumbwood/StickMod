import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../Modified/1.mod/Content/Projectiles/Stick/Legendary/CrimsonArchmageStaffProjectile.js', import.meta.url), 'utf8');
assert.match(source, /buff\(npc,\s*BuffID\.OnFire3,\s*600\)/);
assert.doesNotMatch(source, /buff\(npc,\s*(?:189|BuffID\.Daybreak)\s*,/);
assert.match(source, /triggerExplosionExhaustion\(player\)/);
console.log('Explosion applies Hellfire for 10 seconds; player cooldown remains.');
