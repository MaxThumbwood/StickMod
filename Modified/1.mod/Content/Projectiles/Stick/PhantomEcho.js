import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, polylineHitsRect, strikeNPC } from './../../Sticks/StickProjectile.js';
import { echoRecords } from './GhostStickProjectile.js';
import { drawFX, drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;

const hits = new Map(); // proj -> Set(npc)

// The Ghost Stick's phantom: replays a recorded swing around the player `delay` ticks later.
// ai0 = record id, ai1 = delay, ai2 = rotation offset around the player. Hits every enemy once, through walls.
export class PhantomEcho extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;   // hits are done manually along the replayed staff
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 150;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    frameIndex(proj) { return Math.round(new ProjAI(proj, true)[0] - new ProjAI(proj)[1]); }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        const player = Main.player[proj.owner];
        const rec = echoRecords.get(Math.round(ai[0]));
        if (!rec || !player.active || player.dead) { proj.Kill(); return; }
        lai[0] = lai[0] + 1;
        const c = player.MountedCenter;
        proj.position = Vector2.new(c.X - 4, c.Y - 4);
        proj.velocity = Vector2.new(0, 0);
        const i = this.frameIndex(proj);
        if (i >= rec.frames.length) {
            if (rec.done || lai[0] > 140) proj.Kill();
            return;
        }
        if (i < 0) return;
        const pts = this.rotated(rec.frames[i], ai[2]).map(p => ({ X: p.X + c.X, Y: p.Y + c.Y }));
        const tip = pts[pts.length - 1];
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](Vector2.new(tip.X, tip.Y), 0.15, 0.4, 0.7);
        if (Rand.Next(0, 2) === 0) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(tip.X, tip.Y), 180, Vector2.new(0, 0), 0, Color.White, 1.1);
            d.noGravity = true;
        }
        if (proj.owner !== Main.myPlayer) return;
        let mem = hits.get(proj.whoAmI);
        if (!mem) { mem = new Set(); hits.set(proj.whoAmI, mem); }
        // swept test: the replayed staff moves up to ~40px a tick on a heavy swing, so a single frame would
        // jump over enemies - also test 3 in-between shapes from the previous frame (like the real staff does)
        const prev = i > 0 ? this.rotated(rec.frames[i - 1], ai[2]).map(p => ({ X: p.X + c.X, Y: p.Y + c.Y })) : null;
        const shapes = [pts];
        if (prev && prev.length === pts.length) for (const k of [0.25, 0.5, 0.75]) shapes.push(pts.map((p, j) => ({ X: prev[j].X + (p.X - prev[j].X) * k, Y: prev[j].Y + (p.Y - prev[j].Y) * k })));
        for (const idx of hostileNPCs()) {
            if (mem.has(idx)) continue;
            const npc = Main.npc[idx];
            if (!npc || !npc.active || npc.dontTakeDamage || npc.life <= 0) continue;
            let contact = null;
            for (const sh of shapes) { contact = polylineHitsRect(sh, 11, npc.position.X, npc.position.Y, npc.width, npc.height); if (contact) break; }
            if (!contact) continue;
            mem.add(idx);
            try { strikeNPC(player, npc, proj.damage, proj.knockBack, npc.Center.X >= c.X ? 1 : -1); }
            catch (e) { tl.log('[Stick] phantom echo hit failed: ' + e); continue; }
            for (let k = 0; k < 6; k++) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(contact.X, contact.Y), 180, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1.2);
                d.noGravity = true;
            }
        }
    }

    rotated(frame, r) {
        if (!r) return frame;
        const cs = Math.cos(r), sn = Math.sin(r);
        return frame.map(p => ({ X: p.X * cs - p.Y * sn, Y: p.X * sn + p.Y * cs }));
    }

    OnSpawn(proj) { hits.delete(proj.whoAmI); }
    OnKill(proj) {
        hits.delete(proj.whoAmI);
        // the record is shared by all copies - free it when the last one is done
        const id = Math.round(new ProjAI(proj)[0]);
        const rec = echoRecords.get(id);
        if (rec && --rec.users <= 0) echoRecords.delete(id);
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj);
            const rec = echoRecords.get(Math.round(ai[0]));
            if (!rec) return false;
            const player = Main.player[proj.owner];
            const c = player.MountedCenter;
            const tex = Terraria.GameContent.TextureAssets.Projectile[ModProjectile.getTypeByName('GhostStickProjectile')].Value;
            const i = this.frameIndex(proj);
            for (let k = 3; k >= 0; k--) {
                const f0 = rec.frames[i - k];
                if (!f0) continue;
                const f = this.rotated(f0, ai[2]);
                const a = f[0], b = f[f.length - 1];
                const len = Math.hypot(b.X - a.X, b.Y - a.Y);
                const rot = Math.atan2(b.Y - a.Y, b.X - a.X) + Math.PI / 4;
                const s = len / 64;
                const fade = (k === 0 ? 0.75 : 0.3 / k) * (ai[2] ? 0.8 : 1);
                if (tex) drawFX(tex, a.X + c.X, a.Y + c.Y, glow(90, 190, 255, fade), rot, 2, 47, s, s);
                if (k === 0) drawGlow(b.X + c.X, b.Y + c.Y, 14, glow(60, 150, 255, 0.6));
            }
        } catch (e) { }
        return false;
    }
}
