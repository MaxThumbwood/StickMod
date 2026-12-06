import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickState, NewProjectileRaw } from './../../Sticks/StickProjectile.js';
import { KitStick, sound, buff, strikeCircle, strikeLine, now, cursorOf } from './../../Sticks/StickKit.js';
import { drawGlow, drawFX, fxTexture, glow, sparkle, shake } from './../../Sticks/StickFX.js';
import { nearestTo, hostileProjectiles } from './../../Sticks/StickTarget.js';
import { ZENITH_PARTS, partTexture, hsv, tintDust } from './MoonLordSides.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const V = { CrossCut: 0, PrismSweep: 1, TriImpale: 2 };
const pick = (n, f) => { try { return SoundID[n] || f; } catch (_) { return f; } };
const ZSOUND = pick('Item169', SoundID.Item1), FLARE_SOUND = pick('Item122', SoundID.Item14);
const cycle = new Map();

function spawnRelic(proj, x, y, dmg, partIdx, mode, ang) {
    if (proj.owner !== Main.myPlayer) return -1;
    try {
        const type = ModProjectile.getTypeByName('ZenithPhantom');
        if (!type) return -1;
        return NewProjectileRaw(proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
            type, Math.max(1, Math.round(dmg)), 5, proj.owner, partIdx, mode, ang, null);
    } catch (_) { return -1; }
}

// Pinnacle Stick (ZenithStick) — Completely original Sovereign Continuum Staff (NOT a vanilla Zenith loop clone!)
//  Tap 3-Stage Continuum Arts:
//    1. Ascension Cross-Cut: Tears open twin Dimensional X-Slashes right on the cursor/target + calls falling Star-Meteors!
//    2. Prism Sweeper: Fires converging Emerald-Chromatic Continuum Beams (Terra/Meowmere/Enchanted lineage) piercing walls!
//    3. Tri-Echo Skewer: Summons 3 radial Sovereign Stick Spears at 120 deg around the target that impale inward simultaneously!
//  Wide "Astral Gateways": Opens 3 Hovering Dimensional Relic Gateways around the cursor/player firing piercing Continuum Rail-Beams for 2.2s!
//  Twirl "Pantheon Singularity Halo": Manifests a rotating 10-stick Radiant Halo around you, vaporizing minor shots & firing Starlight Lances!
//  Heavy "Sovereign Convergence": All 10 forged sticks materialize in a 360 deg Sovereign Ring around the cursor/target and IMPALE INWARD simultaneously,
//         detonating a colossal Supernova Prism Cataclysm (Daybreak + Betsy's Curse + Ichor + Electrified)!
export class ZenithStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 1380;
    BladeSounds = true;
    WideDPSMult = 1.5;
    HeavyDPSMult = 2.25;
    SpinDPSMult = 1.25;
    BaseKnockback = 7;
    SizeScale = 1.38;
    Bend = 0.4;
    HitThickness = 10;
    PhaseThroughWalls = true;

    Moves = [
        { s: StickState.Swing, v: V.CrossCut },
        { s: StickState.Swing, v: V.PrismSweep },
        { s: StickState.Stab, v: V.TriImpale },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 11; StabReach = 40;
    SwingTime = 14; SwingArc = 2.9;
    WideTime = 22;
    HeavyTime = 34; HeavyArc = 6;
    SpinSpeed = 0.52;
    StabRecovery = 4; SwingRecovery = 5; WideRecovery = 8; HeavyRecovery = 11;
    BodyLean = 1; LungeSpeed = 4.2;

    SmearK = 0.78;

    nextPart(player) {
        const k = cycle.get(player.whoAmI) ?? 0;
        cycle.set(player.whoAmI, (k + 1) % ZENITH_PARTS.length);
        return k;
    }

    smearColors() {
        const h = (now() * 0.015) % 1;
        return [hsv(h, 0.72, 0.75), hsv(h + 0.14, 0.5, 1), [255, 255, 255]];
    }
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.PrismSweep; }
    swingEase(state, t) { return 1 - Math.pow(1 - t, 4); }
    spinSound(player) { sound(SoundID.Item1, player.Center.X, player.Center.Y, 1, 0.45, 0.3); }

    targetPoint(proj, player) {
        const cur = cursorOf(proj, player, 880);
        const near = nearestTo(cur.X, cur.Y, 240);
        return near ? { X: near.Center.X, Y: near.Center.Y } : cur;
    }

    OnMoveStart(proj, player, state) {
        if (state === StickState.HeavySwing) sound(SoundID.Item105, player.Center.X, player.Center.Y, 0.85, 0.25, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj, 0.45), c = player.MountedCenter, aim = this.aimOf(proj);
        if (Rand.Next(0, 2) === 0) tintDust(tip.X, tip.Y, 267, 0, 0, hsv((now() * 0.02 + Rand.NextFloat(0, 0.2)) % 1, 0.55), 1.3);
        this.light(tip.X, tip.Y, 0.5, 0.95, 1.0);

        // Tap Move 1: Ascension Cross-Cut — Twin Dimensional X-Slashes at target + falling Star-Meteor!
        if (state === StickState.Swing && this.variant() === V.CrossCut && this.crossed(prevT, t, 0.28) && this.once(proj, 'xcut')) {
            const m = this.targetPoint(proj, player);
            const dmg = this.shareDamage(proj, state, 0.72);
            spawnRelic(proj, m.X, m.Y, dmg, this.nextPart(player), 0, aim + 0.68);
            spawnRelic(proj, m.X, m.Y, dmg, this.nextPart(player), 0, aim - 0.68);
            this.vanilla(proj, ProjectileID.StarWrath, m.X + Rand.NextFloat(-90, 90), m.Y - 420, Rand.NextFloat(-1.5, 1.5), 21, Math.round(dmg * 0.65), 4, 0, m.Y);
            sound(ZSOUND, m.X, m.Y, 0.72, 0.15, 0.15);
        }

        // Tap Move 2: Prism Sweeper — Converging Wall-Piercing Terra/Meowmere/Enchanted Continuum Beams!
        if (state === StickState.Swing && this.variant() === V.PrismSweep && this.crossed(prevT, t, 0.30) && this.once(proj, 'psweep')) {
            const m = this.targetPoint(proj, player);
            const a = Math.atan2(m.Y - tip.Y, m.X - tip.X);
            const dmg = this.shareDamage(proj, state, 0.62);
            const ex = tip.X + Math.cos(a) * 680, ey = tip.Y + Math.sin(a) * 680;
            strikeLine(proj, [{ X: tip.X, Y: tip.Y }, { X: ex, Y: ey }], 30, Math.round(dmg * 1.15), 5, new Set(), (npc) => {
                buff(npc, BuffID.Ichor, 180);
                buff(npc, BuffID.Electrified, 180);
            }, 0, true);
            this.vanilla(proj, ProjectileID.TerraBeam, tip.X, tip.Y, Math.cos(a) * 16, Math.sin(a) * 16, dmg, 4);
            this.vanilla(proj, ProjectileID.Meowmere, tip.X, tip.Y, Math.cos(a - 0.14) * 14, Math.sin(a - 0.14) * 14, Math.round(dmg * 0.8), 4);
            this.vanilla(proj, ProjectileID.EnchantedBeam, tip.X, tip.Y, Math.cos(a + 0.14) * 15, Math.sin(a + 0.14) * 15, Math.round(dmg * 0.8), 4);
            sparkle(m.X, m.Y, Color.new(125, 255, 220, 0), 1.4, 0, 0, 16);
            sound(SoundID.Item60, tip.X, tip.Y, 0.75, 0.2, 0.1);
        }

        // Tap Move 3: Tri-Echo Skewer — 3 radial Sovereign Spears impaling inward around target simultaneously!
        if (state === StickState.Stab && this.variant() === V.TriImpale && this.crossed(prevT, t, 0.28) && this.once(proj, 'tri')) {
            const m = this.targetPoint(proj, player);
            const dmg = this.shareDamage(proj, state, 0.64);
            const baseA = aim + Rand.NextFloat(0, 1.0);
            for (let i = 0; i < 3; i++) {
                spawnRelic(proj, m.X, m.Y, dmg, this.nextPart(player), 1, baseA + (i * Math.PI * 2) / 3);
            }
            sound(ZSOUND, m.X, m.Y, 0.78, 0.35, 0.1);
        }

        // Wide Swing: Astral Gateways — 3 hovering Dimensional Relic Gateways firing piercing Rail-Beams (cap 3 active)!
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.34) && this.once(proj, 'gateways')) {
            const m = this.targetPoint(proj, player);
            const zType = ModProjectile.getTypeByName('ZenithPhantom');
            // Replace older gateways cleanly so they never bloat projectile cap
            for (let i = 0; i < Main.maxProjectiles; i++) {
                const q = Main.projectile[i];
                if (q && q.active && q.owner === proj.owner && q.type === zType && Math.round(q.ai.get_Item(1)) === 2) q.Kill();
            }
            const dmg = this.shareDamage(proj, state, 0.62);
            for (let i = 0; i < 3; i++) {
                const a = -Math.PI * 0.5 + (i * Math.PI * 2) / 3;
                const gx = m.X + Math.cos(a) * 115, gy = m.Y + Math.sin(a) * 95;
                spawnRelic(proj, gx, gy, dmg, this.nextPart(player), 2, a);
                sparkle(gx, gy, Color.new(145, 255, 240, 0), 1.4, 0, 0, 18);
            }
            sound(FLARE_SOUND, m.X, m.Y, 0.72, 0.35, 0);
            shake(proj, 4, 10, aim);
        }

        // Heavy Swing: SOVEREIGN CONVERGENCE — All 10 forged sticks form a 360 deg Ring and IMPALE INWARD -> Supernova Cataclysm!
        if (state === StickState.HeavySwing) {
            if (this.crossed(prevT, t, 0.24) && this.once(proj, 'convRing')) {
                const m = this.targetPoint(proj, player);
                const spearDmg = this.shareDamage(proj, state, 0.42);
                for (let i = 0; i < ZENITH_PARTS.length; i++) {
                    const a = (i * Math.PI * 2) / ZENITH_PARTS.length;
                    spawnRelic(proj, m.X, m.Y, spearDmg, i, 1, a);
                }
                sound(ZSOUND, m.X, m.Y, 0.9, 0.1, 0);
                sparkle(m.X, m.Y, Color.new(255, 240, 185, 0), 2.2, 0, 0, 22);
            }
            if (this.crossed(prevT, t, 0.68) && this.once(proj, 'supernova')) {
                const m = this.targetPoint(proj, player);
                const novaDmg = this.shareDamage(proj, state, 1.35);
                this.fx(proj, 'ZenithFlareFX', m.X, m.Y, 0, 2.2, novaDmg);
                if (proj.owner === Main.myPlayer) {
                    strikeCircle(proj, m.X, m.Y, 240, novaDmg, 9, null, (npc) => {
                        buff(npc, BuffID.Daybreak, 300);
                        buff(npc, BuffID.BetsysCurse, 300);
                        buff(npc, BuffID.Ichor, 300);
                        buff(npc, BuffID.Electrified, 300);
                    }, 0, true);
                    this.vanilla(proj, ProjectileID.RainbowCrystalExplosion, m.X, m.Y, 0, 0, Math.round(novaDmg * 0.75), 6);
                }
                sound(FLARE_SOUND, m.X, m.Y, 1.0, 0.15, 0);
                shake(proj, 9, 18);
            }
        }
    }

    // Spin: Pantheon Singularity Halo — vaporizes minor hostile bullets + fires Continuum Starlight Lances!
    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5), c = player.MountedCenter;
        if (ticks % 2 === 0) { tintDust(a.X, a.Y, 267, 0, 0, hsv((ticks * 0.025) % 1), 1.2); tintDust(b.X, b.Y, 267, 0, 0, hsv((ticks * 0.025 + 0.5) % 1), 1.1); }
        this.light(c.X, c.Y, 0.45, 0.9, 0.95);
        if (proj.owner !== Main.myPlayer) return;
        // Vaporize incoming minor hostile projectiles inside the Pantheon Halo!
        if (ticks % 2 === 0) {
            for (const hi of hostileProjectiles(0)) {
                const hp = Main.projectile[hi];
                if (!hp || !hp.active || !hp.hostile || hp.friendly) continue;
                if (Math.hypot(hp.Center.X - c.X, hp.Center.Y - c.Y) <= 108 && hp.damage < 180) {
                    sparkle(hp.Center.X, hp.Center.Y, Color.new(165, 255, 245, 0), 1.0, 0, 0, 12);
                    hp.Kill();
                }
            }
        }
        // Every 10 ticks, fire a Dimensional Cross-Cut straight onto the nearest foe within 580px!
        if (ticks > 0 && ticks % 10 === 5) {
            const target = nearestTo(c.X, c.Y, 580);
            if (target) {
                spawnRelic(proj, target.Center.X, target.Center.Y, this.shareDamage(proj, StickState.Spin, 0.68),
                    this.nextPart(player), 0, Rand.NextFloat(0, Math.PI * 2));
                sound(ZSOUND, target.Center.X, target.Center.Y, 0.42, 0.3, 0.2);
            }
        }
    }

    OnStickHit(proj, npc, point) {
        buff(npc, BuffID.Daybreak, 180);
        for (let i = 0; i < 8; i++) tintDust(point.X, point.Y, 267, Rand.NextFloat(-4.5, 4.5), Rand.NextFloat(-4.5, 4.5), hsv((0.4 + i * 0.09) % 1, 0.55), 1.35);
    }

    drawFront(proj, player, state) {
        const h = this.tipPos(proj, 0.4), pulse = 0.85 + 0.15 * Math.sin(now() * 0.3);
        drawGlow(h.X, h.Y, 16 * pulse * proj.scale, glow(150, 255, 245, 0.48));
        // During Spin, render the iconic 10-Spoke Radiant Pantheon Halo of forged sticks orbiting the player!
        if (state === StickState.Spin) {
            try {
                const c = player.MountedCenter, ring = fxTexture('Ring');
                const tk = now(), sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
                if (ring) drawFX(ring, c.X, c.Y, glow(145, 255, 245, 0.45), tk * 0.05, ring.Width / 2, ring.Height / 2, 0.88, 0.88);
                for (let i = 0; i < ZENITH_PARTS.length; i++) {
                    const part = ZENITH_PARTS[i], tex = partTexture(part[0]);
                    if (!tex) continue;
                    const ang = tk * 0.075 + (i * Math.PI * 2) / ZENITH_PARTS.length;
                    const rx = c.X + Math.cos(ang) * 92, ry = c.Y + Math.sin(ang) * 92;
                    const col = part[1];
                    EntitySpriteDraw(tex, Vector2.new(rx - sx, ry - sy), Rectangle.new(0, 0, tex.Width, tex.Height),
                        glow(col[0], col[1], col[2], 0.75), ang + Math.PI / 4, Vector2.new(tex.Width / 2, tex.Height / 2), 0.78, Effects.SpriteEffects.None, 0);
                }
            } catch (_) { }
        }
    }
}
