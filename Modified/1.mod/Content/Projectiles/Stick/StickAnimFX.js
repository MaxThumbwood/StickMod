import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { KitProj, buff, strikeLine } from './../../Sticks/StickKit.js';
import { polylineHitsRect } from './../../Sticks/StickProjectile.js';
const fxHits = new Map(); // proj -> Map(npc -> tick) for the manual hits

const { Color, Effects, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

/**
 * Frame-by-frame stick effects (vertical sprite sheets in Textures/Projectiles/Stick/<Name>.png).
 * Spawn with KitStick.fx(proj, 'Name', x, y, rot, scale, dmg, mirror, followNpc).
 *   ai0 = scale, ai1 = 1 mirrored, ai2 = npc index + 1 to stick to (0 = stays put).
 *   The spawn velocity only gives the rotation (unless Move = true).
 * Each effect deals its damage once per enemy while its hit frames play (0 damage = only a visual).
 */
export class AnimFX extends KitProj {
    Frames = 6; FrameTime = 3;
    Blend = 'add';          // 'add' (glowing light) or 'solid' (opaque pixel art)
    Anchor = 'center';      // 'center' | 'bottom' (grows up from the point) | 'left' (shoots out along the rotation)
    Radius = 24;            // hit radius at scale 1 (center), or the hit-line thickness (bottom / left)
    Reach = 0;              // hit-line length at scale 1 for bottom / left anchors (0 = the frame size)
    HitFrom = 0; HitTo = 99; // frames that can hit
    Move = false; Drag = 1;
    Light = [0.5, 0.5, 0.5];
    Inflict = null;          // [BuffID, ticks]
    Double = false;          // draw a second additive pass for extra glow
    Size = 8; Cooldown = 999; Pierce = -1;

    SetDefaults() {
        this.Life = this.Frames * this.FrameTime + 1;
        super.SetDefaults();
    }
    scaleOf(proj) { return proj.ai.get_Item(0) || 1; }
    frameOf(proj) { return Math.min(this.Frames - 1, Math.floor((this.age(proj) - 1) / this.FrameTime)); }

    Init(proj) {
        const v = proj.velocity;
        proj.rotation = v.X === 0 && v.Y === 0 ? 0 : Math.atan2(v.Y, v.X);
        if (!this.Move) proj.velocity = Vector2.new(0, 0);
        proj.friendly = false;   // hits are done manually in Tick (always lands, no immunity frames in the way)
        fxHits.set(proj.whoAmI, new Map());
        proj.timeLeft = this.Frames * this.FrameTime + 1;
        this.Start(proj);
    }
    Start(proj) { }
    Tick(proj, age) {
        const f = Math.round(proj.ai.get_Item(2));
        if (f > 0) {
            const n = Main.npc[f - 1];
            if (n && n.active) this.moveTo(proj, n.Center.X, n.Center.Y);
        }
        if (this.Move && this.Drag !== 1) this.setVel(proj, proj.velocity.X * this.Drag, proj.velocity.Y * this.Drag);
        const k = 1 - age / (this.Frames * this.FrameTime + 1), s = this.scaleOf(proj);
        AddLight(proj.Center, this.Light[0] * k * s, this.Light[1] * k * s, this.Light[2] * k * s);
        this.Update(proj, age);
        this.manualHits(proj);
    }
    manualHits(proj) {
        if (proj.damage <= 0 || proj.owner !== Main.myPlayer) return;
        const fr = this.frameOf(proj);
        if (fr < this.HitFrom || fr > this.HitTo) return;
        const set = fxHits.get(proj.whoAmI) ?? new Map(), every = this.Cooldown < 999 && this.Cooldown > 0 ? this.Cooldown : 100000;
        fxHits.set(proj.whoAmI, set);
        const s = this.scaleOf(proj), onHit = (npc) => this.OnHitNPC(proj, npc);
        const pts = this.hitPoints(proj);
        if (!pts) return;
        strikeLine(proj, pts, this.Radius * s, proj.damage, proj.knockBack, set, onHit, every);
    }
    // hit shape as a polyline (a centre "circle" is a 0-length line)
    hitPoints(proj) {
        if (this.Radius <= 0) return null;
        if (this.Anchor === 'center') { const c = proj.Center; return [{ X: c.X, Y: c.Y }, { X: c.X + 0.01, Y: c.Y }]; }
        return this.hitLine(proj);
    }
    OnKill(proj, timeLeft) { fxHits.delete(proj.whoAmI); }
    Update(proj, age) { }

    hitLine(proj) {
        const s = this.scaleOf(proj), c = proj.Center, t = this.tex();
        const L = (this.Reach || (this.Anchor === 'bottom' ? (t ? t.Height / this.Frames : 64) : (t ? t.Width : 64))) * s;
        const r = proj.rotation;   // bottom: spawned pointing up (-PI/2), the sprite grows along it
        return [{ X: c.X, Y: c.Y }, { X: c.X + Math.cos(r) * L, Y: c.Y + Math.sin(r) * L }];
    }
    Colliding(proj, myRect, target) {
        const fr = this.frameOf(proj);
        if (fr < this.HitFrom || fr > this.HitTo) return false;
        const s = this.scaleOf(proj);
        if (this.Anchor === 'center') {
            const c = proj.Center, r = this.Radius * s;
            const dx = Math.max(target.X - c.X, 0, c.X - target.X - target.Width), dy = Math.max(target.Y - c.Y, 0, c.Y - target.Y - target.Height);
            return dx * dx + dy * dy <= r * r;
        }
        return polylineHitsRect(this.hitLine(proj), this.Radius * s, target.X, target.Y, target.Width, target.Height) !== null;
    }
    OnHitNPC(proj, npc) {
        if (this.Inflict) buff(npc, this.Inflict[0], this.Inflict[1]);
        this.Hit(proj, npc);
    }
    Hit(proj, npc) { }

    PreDraw(proj, lightColor) {
        try {
            const t = this.tex();
            if (!t) return false;
            const fh = t.Height / this.Frames, fr = this.frameOf(proj), s = this.scaleOf(proj);
            const src = Rectangle.new(0, fr * fh, t.Width, fh);
            const ox = this.Anchor === 'left' ? 0 : t.Width / 2, oy = this.Anchor === 'bottom' ? fh : fh / 2;
            const rot = this.Anchor === 'bottom' ? proj.rotation + Math.PI / 2 : proj.rotation;
            const fx = Math.round(proj.ai.get_Item(1)) & 1 ? Effects.SpriteEffects.FlipVertically : Effects.SpriteEffects.None;
            const col = this.Blend === 'add' ? Color.new(255, 255, 255, 0) : Color.new(255, 255, 255, 255);
            EntitySpriteDraw(t, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y), src, col, rot,
                Vector2.new(ox, oy), s, fx, 0);
            if (this.Blend === 'add' && this.Double) EntitySpriteDraw(t, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y), src, Color.new(140, 140, 140, 0), rot, Vector2.new(ox, oy), s, fx, 0);
        } catch (e) { }
        return false;
    }
}

// ---- Terra ----
export class TerraSlashFX extends AnimFX { Frames = 7; FrameTime = 2; Radius = 40; HitFrom = 1; HitTo = 4; Light = [0.3, 0.9, 0.45]; Double = true; }
export class TerraShatterFX extends AnimFX { Frames = 6; FrameTime = 3; Radius = 30; HitTo = 2; Light = [0.3, 0.9, 0.45]; }
// ---- Solar ----
export class SolarFlareFX extends AnimFX { Frames = 8; FrameTime = 3; Radius = 34; HitFrom = 1; HitTo = 4; Light = [1, 0.6, 0.15]; Inflict = [BuffID.Daybreak, 180]; Double = true; }
// ---- Vortex ----
export class VortexRiftFX extends AnimFX { Frames = 8; FrameTime = 3; Blend = 'solid'; Radius = 30; HitFrom = 1; HitTo = 5; Light = [0.15, 0.7, 0.6]; }
export class VortexArcFX extends AnimFX { Frames = 6; FrameTime = 2; Radius = 26; HitTo = 3; Light = [0.2, 0.8, 0.7]; }
// ---- Nebula ----
export class NebulaMindFX extends AnimFX { Frames = 8; FrameTime = 3; Radius = 34; HitFrom = 1; HitTo = 4; Light = [0.8, 0.3, 0.8]; Inflict = [BuffID.Confused, 120]; }
export class NebulaFlameFX extends AnimFX { Frames = 6; FrameTime = 3; Radius = 16; HitTo = 3; Light = [0.7, 0.25, 0.8]; Move = true; Drag = 0.9; }
// ---- Stardust ----
export class StarweaveFX extends AnimFX { Frames = 7; FrameTime = 3; Radius = 26; HitFrom = 1; HitTo = 3; Light = [0.3, 0.6, 1]; Double = true; }
// ---- Everscream ----
export class OrnamentBurstFX extends AnimFX { Frames = 7; FrameTime = 3; Blend = 'solid'; Radius = 30; HitFrom = 1; HitTo = 3; Light = [0.8, 0.5, 0.3]; Inflict = [BuffID.Frostburn, 180]; }
// ---- Betsy ----
export class BetsyBreathFX extends AnimFX { Frames = 8; FrameTime = 3; Anchor = 'left'; Radius = 16; Reach = 90; HitFrom = 1; HitTo = 6; Cooldown = 10; Light = [1, 0.5, 0.1]; Inflict = [BuffID.BetsysCurse, 240]; }
export class BetsyClawFX extends AnimFX { Frames = 6; FrameTime = 2; Radius = 28; HitFrom = 1; HitTo = 3; Light = [1, 0.45, 0.1]; Inflict = [BuffID.OnFire3, 240]; Double = true; }
// ---- Tiki ----
export class TikiSpiritFX extends AnimFX { Frames = 8; FrameTime = 4; Radius = 20; HitFrom = 1; HitTo = 5; Light = [0.35, 0.8, 0.25]; Inflict = [BuffID.Venom, 240]; Move = true; Drag = 0.94; }
export class TikiVenomFX extends AnimFX { Frames = 6; FrameTime = 3; Blend = 'solid'; Radius = 22; HitTo = 2; Light = [0.3, 0.6, 0.15]; Inflict = [BuffID.Venom, 300]; }
// ---- Lunar Rite ----
export class RiteCircleFX extends AnimFX { Frames = 10; FrameTime = 3; Radius = 46; HitFrom = 4; HitTo = 7; Light = [0.4, 0.5, 1]; }
export class AncientFlameFX extends AnimFX { Frames = 7; FrameTime = 3; Radius = 26; HitTo = 3; Light = [0.4, 0.55, 1]; Inflict = [BuffID.Frostburn2, 180]; Double = true; }
// ---- Beetle ----
export class BeetleCrackFX extends AnimFX { Frames = 6; FrameTime = 3; Blend = 'solid'; Radius = 30; HitTo = 2; Light = [0.5, 0.3, 0.8]; Inflict = [BuffID.BrokenArmor, 300]; }
// ---- Trapwarden ----
export class LihzahrdSpearFX extends AnimFX { Frames = 7; FrameTime = 3; Blend = 'solid'; Anchor = 'bottom'; Radius = 8; Reach = 84; HitFrom = 1; HitTo = 4; Light = [0.5, 0.35, 0.1]; }
export class TrapFlameFX extends AnimFX { Frames = 8; FrameTime = 3; Anchor = 'left'; Radius = 12; Reach = 90; HitFrom = 1; HitTo = 6; Cooldown = 10; Light = [1, 0.5, 0.1]; Inflict = [BuffID.OnFire3, 300]; }
// ---- Gravecaller ----
export class SoulFlameFX extends AnimFX { Frames = 8; FrameTime = 3; Radius = 22; HitFrom = 1; HitTo = 5; Light = [0.25, 0.5, 1]; Inflict = [BuffID.ShadowFlame, 240]; Move = true; Drag = 0.92; }
export class BoneShardFX extends AnimFX { Frames = 6; FrameTime = 3; Blend = 'solid'; Radius = 28; HitTo = 2; Light = [0.3, 0.4, 0.6]; }
// ---- Tempest ----
export class LightningStrikeFX extends AnimFX { Frames = 6; FrameTime = 3; Anchor = 'bottom'; Radius = 14; Reach = 190; HitFrom = 0; HitTo = 2; Light = [0.6, 0.7, 1]; Inflict = [BuffID.Electrified, 180]; Double = true; }
export class GustRingFX extends AnimFX { Frames = 8; FrameTime = 3; Radius = 44; HitTo = 4; Light = [0.4, 0.45, 0.55]; }
// ---- Rocket ----
export class RocketBlastFX extends AnimFX { Frames = 9; FrameTime = 3; Blend = 'solid'; Radius = 38; HitTo = 3; Light = [1, 0.55, 0.15]; Inflict = [BuffID.OnFire3, 180]; }
export class ThrusterFX extends AnimFX { Frames = 6; FrameTime = 2; Anchor = 'left'; Radius = 10; Reach = 56; HitTo = 5; Cooldown = 12; Light = [1, 0.55, 0.2]; Inflict = [BuffID.OnFire3, 120]; }

// ---- Terra Stick (turn 12) ----
export class ShadeRendFX extends AnimFX {
    Frames = 7; FrameTime = 2; Radius = 15; HitFrom = 1; HitTo = 3; Light = [0.4, 0.3, 0.9]; Inflict = [BuffID.ShadowFlame, 240]; Double = true;
    hitPoints(proj) {
        const s = this.scaleOf(proj), c = proj.Center, a = proj.rotation, L = 72 * s;
        return [{ X: c.X - Math.cos(a) * L, Y: c.Y - Math.sin(a) * L }, { X: c.X + Math.cos(a) * L, Y: c.Y + Math.sin(a) * L }];
    }
}
export class HolyCurseBlastFX extends AnimFX { Frames = 8; FrameTime = 3; Radius = 56; HitFrom = 1; HitTo = 4; Light = [0.9, 0.7, 0.5]; Inflict = [BuffID.CursedInferno, 240]; Double = true; }
export class SunImpactFX extends AnimFX { Frames = 8; FrameTime = 3; Anchor = 'bottom'; Radius = 60; Reach = 90; HitFrom = 1; HitTo = 4; Light = [1.2, 0.8, 0.3]; Inflict = [BuffID.OnFire3, 300]; Double = true; }

// ---- Moon Lord sticks + Zenith Stick (turn 14) ----
export class RainbowBurstFX extends AnimFX { Frames = 7; FrameTime = 3; Radius = 34; HitFrom = 1; HitTo = 3; Light = [0.9, 0.6, 0.9]; Double = true; }
export class StarImpactFX extends AnimFX { Frames = 8; FrameTime = 3; Radius = 50; HitFrom = 1; HitTo = 4; Light = [1, 0.4, 0.8]; Double = true; }
export class TerraBurstFX extends AnimFX { Frames = 6; FrameTime = 3; Radius = 26; HitFrom = 1; HitTo = 3; Light = [0.2, 0.9, 0.5]; }
export class ZenithFlareFX extends AnimFX { Frames = 8; FrameTime = 3; Radius = 56; HitFrom = 1; HitTo = 4; Light = [0.5, 1, 1]; Double = true; }

export const ANIM_FX = [RainbowBurstFX, StarImpactFX, TerraBurstFX, ZenithFlareFX, ShadeRendFX, HolyCurseBlastFX, SunImpactFX, TerraSlashFX, TerraShatterFX, SolarFlareFX, VortexRiftFX, VortexArcFX, NebulaMindFX, NebulaFlameFX, StarweaveFX,
    OrnamentBurstFX, BetsyBreathFX, BetsyClawFX, TikiSpiritFX, TikiVenomFX, RiteCircleFX, AncientFlameFX, BeetleCrackFX,
    LihzahrdSpearFX, TrapFlameFX, SoulFlameFX, BoneShardFX, LightningStrikeFX, GustRingFX, RocketBlastFX, ThrusterFX];
