import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { heartTick, beatCount, heal } from './Heartbeat.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const BEATS = 3;

const frozenAt = new Map(); // proj -> { X, Y } where the enemy was stopped
const squeeze = new Map();  // proj -> tick of the last beat
const lastBeats = new Map(); // proj -> owner's beat count last seen

// Heartstring "Cardiac Arrest": the enemy's heart is stopped. NPC ai0 is held in place (bosses are only
// slowed) for 3 of the owner's heartbeats; every beat its heart is squeezed (proj.damage); on the third
// it is shocked back (double damage) and the owner heals 2 + the tempo spent (ai2).
export class Heartstop extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 4;
        this.Projectile.friendly = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 400;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const player = Main.player[proj.owner];
        const npc = Main.npc[Math.round(ai[0])];
        const done = lai[2] >= BEATS;
        if (!npc || !npc.active || npc.life <= 0) { if (!done) lai[2] = BEATS; }
        if (done) { if (lai[0] - lai[1] > 24 || !npc || !npc.active) proj.Kill(); return; }
        proj.Center = npc.Center;
        proj.velocity = Vector2.new(0, 0);
        let at = frozenAt.get(proj.whoAmI);
        if (!at) { at = { X: npc.position.X, Y: npc.position.Y }; frozenAt.set(proj.whoAmI, at); }
        if (movable(npc)) { npc.position = Vector2.new(at.X, at.Y); npc.velocity = Vector2.new(0, 0); }
        else npc.velocity = Vector2.new(npc.velocity.X * 0.85, npc.velocity.Y * 0.85);
        heartTick(player);
        const b = beatCount(player);
        if (!lastBeats.has(proj.whoAmI)) lastBeats.set(proj.whoAmI, b);
        if (b !== lastBeats.get(proj.whoAmI)) {
            lastBeats.set(proj.whoAmI, b);
            lai[2] = lai[2] + 1;
            squeeze.set(proj.whoAmI, Number(Main.GameUpdateCount));
            const last = lai[2] >= BEATS;
            if (proj.owner === Main.myPlayer) {
                try { strikeNPC(player, npc, proj.damage * (last ? 2 : 1), last ? 6 : 0, npc.Center.X >= player.Center.X ? 1 : -1); } catch (e) { }
                if (last) heal(player, Math.min(8, 2 + Math.round(ai[2])));
            }
            Effects.PlaySound(last ? SoundID.Item122 : SoundID.NPCHit13, npc.Center.X, npc.Center.Y, 1, last ? 0.4 : -0.4, last ? 0.7 : 0.5);
            for (let i = 0; i < (last ? 16 : 6); i++) {
                const d = Terraria.Dust.NewDustPerfect(npc.Center, 5, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1)), 0, Color.White, 1.2);
            }
            if (last) { lai[1] = lai[0]; if (movable(npc)) npc.velocity = Vector2.new(0, -3); }
        }
    }

    OnKill(proj) { frozenAt.delete(proj.whoAmI); squeeze.delete(proj.whoAmI); lastBeats.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
            const npc = Main.npc[Math.round(ai[0])];
            const heartTex = fxTexture('Heart'), ray = fxTexture('Ray'), pulse = fxTexture('Pulse');
            if (!npc) return false;
            const now = Number(Main.GameUpdateCount);
            const x = npc.Center.X, y = npc.Center.Y, size = Math.max(npc.width, npc.height);
            const sq = squeeze.get(proj.whoAmI), since = sq !== undefined ? now - sq : 99;
            const done = lai[2] >= BEATS, endK = done ? Math.max(0, 1 - (lai[0] - lai[1]) / 24) : 1;
            // veins clamp around the enemy
            if (ray) for (let i = 0; i < 6; i++) {
                const a = i / 6 * Math.PI * 2 + 0.3, r = size * 0.5 + 10;
                drawFX(ray, x, y, Color.new(Math.round(110 * endK), Math.round(10 * endK), Math.round(20 * endK), Math.round(200 * endK)), a + Math.sin(now * 0.1 + i) * 0.1, 0, ray.Height / 2, r / ray.Width, 0.12);
            }
            if (heartTex) {
                const s = (0.8 + 0.5 * Math.max(0, 1 - since / 8) * (since < 4 ? -0.5 : 1)) * Math.min(1.6, 0.5 + size / 60) * (done ? 1 + (1 - endK) : 1);
                const c = done ? glow(255, 120, 130, endK) : Color.new(150, 20, 35, 230);
                drawFX(heartTex, x, y - size * 0.6 - 14, c, 0, heartTex.Width / 2, heartTex.Height / 2, s, s);
            }
            if (pulse) {
                // the monitor: flat until the third beat restarts it
                const k = done ? endK : 0.6;
                const sx = 0.9, sy = done ? 1 : 0.06 + 0.5 * Math.max(0, 1 - since / 10);
                drawFX(pulse, x, y - size * 0.6 - 34, glow(255, 60, 70, k), 0, pulse.Width / 2, pulse.Height / 2, sx, sy);
            }
            if (done) drawGlow(x, y, size * endK, glow(255, 60, 80, 0.5 * endK));
        } catch (e) { }
        return false;
    }
}
