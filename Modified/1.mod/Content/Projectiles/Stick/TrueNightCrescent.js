import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickWave } from './../../Sticks/StickWave.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';

const { Vector2 } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const tore = new Set(); // crescents that already tore a rift

// True Shade Stick crescent. ai0 = size, ai1 = mode, ai2 = orbit start angle (mode 1):
//   0 crescent - the first enemy it hits gets a Nightmare Rift torn open on it
//   1 twin moon - circles the player twice, then flies out toward ai2's final direction
//   3 giant    - passes through walls and pierces everything
// Inflicts Shadowflame; giants also Cursed Inferno.
export class TrueNightCrescent extends StickWave {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    Outer = [110, 40, 210];
    Mid = [70, 235, 120];
    Core = [230, 255, 235];
    Light = [0.35, 0.7, 0.45];
    Dusts = [107, 27, 75];

    WaveInit(proj, size, mode) {
        tore.delete(proj.whoAmI);
        if (mode === 1) {
            proj.penetrate = -1; proj.tileCollide = false; proj.timeLeft = 150; proj.localNPCHitCooldown = 25;
            const lai = new ProjAI(proj, true);
            lai[2] = Main.player[proj.owner].direction || 1; // orbit direction, locked at launch
        }
        if (mode === 3) { proj.penetrate = -1; proj.tileCollide = false; proj.timeLeft = 80; }
    }

    WaveAI(proj, age) {
        if (this.mode(proj) !== 1) return;
        const player = Main.player[proj.owner];
        const orbitTicks = 100; // updates (2 per tick)
        if (age <= orbitTicks) {
            const a0 = proj.ai.get_Item(2);
            const dir = proj.localAI.get_Item(2) || 1;
            const a = a0 + dir * age / orbitTicks * Math.PI * 4;
            const r = 70 + 12 * Math.sin(age * 0.1);
            const tx = player.Center.X + Math.cos(a) * r, ty = player.Center.Y + Math.sin(a) * r * 0.8;
            proj.velocity = Vector2.new(tx - proj.Center.X, ty - proj.Center.Y);
            if (age === orbitTicks) {
                const out = a + dir * Math.PI / 2;
                proj.velocity = Vector2.new(Math.cos(out) * 13, Math.sin(out) * 13);
            }
        }
    }

    WaveHit(proj, npc) {
        const mode = this.mode(proj);
        try { npc.AddBuff(BuffID.ShadowFlame, 180, false); if (mode === 3) npc.AddBuff(BuffID.CursedInferno, 240, false); } catch (e) { }
        if (mode !== 0 || tore.has(proj.whoAmI) || proj.owner !== Main.myPlayer) return;
        tore.add(proj.whoAmI);
        try {
            NewProjectile(proj.GetProjectileSource_FromThis(), npc.Center, Vector2.new(0, 0),
                ModProjectile.getTypeByName('NightmareRift'), Math.max(1, Math.round(proj.damage * 0.35)), 0, proj.owner, 64, 0, 0, null);
        } catch (e) { }
    }

    WaveKill(proj) { tore.delete(proj.whoAmI); }
}
