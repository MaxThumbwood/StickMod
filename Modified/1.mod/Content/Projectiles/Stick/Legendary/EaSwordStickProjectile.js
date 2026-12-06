import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { StickState, NewProjectileRaw } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, sound, dust, light, buff, strikeLine, strikeCircle, cursorOf } from './../../../Sticks/StickKit.js';
import { drawFX, fxTexture, drawGlow, drawStickSmear, glow, sparkle, shake } from './../../../Sticks/StickFX.js';
import { nearestTo } from './../../../Sticks/StickTarget.js';
import {
    GOB_WEAPONS, rgba, addGlow, drawEaAnimWorld, drawVortex, drawSpikeCrown, drawStarFlare, drawInGameLightningArc
} from './../../../Gilgamesh/GilgameshEngine.js';

const { Main } = Terraria;
const { Vector2, Color, Rectangle, Effects } = Modules;
const { SoundID } = Terraria.ID;
const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';

function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}

function shootRaw(proj, name, x, y, vx, vy, dmg, kb, a0 = 0, a1 = 0, a2 = 0) {
    if (proj.owner !== Main.myPlayer) return -1;
    try {
        const type = ModProjectile.getTypeByName(name);
        if (!type) return -1;
        return NewProjectileRaw(
            proj.GetProjectileSource_FromThis(),
            Vector2.new(x, y),
            Vector2.new(vx, vy),
            type,
            Math.max(1, Math.round(dmg)),
            kb,
            proj.owner,
            a0, a1, a2, null
        );
    } catch (e) {
        tl.log('[EaSword] spawn ' + name + ' failed: ' + e);
        return -1;
    }
}

const eaSpinState = new Map(); // proj.whoAmI -> { frame, rpm, arcTarget, arcTicks, aim }

export class EaSwordStickProjectile extends KitStick {
    constructor() { super(); this.Texture = 'Projectiles/Stick/EaSwordStickProjectile'; }
    TapDPS = 310; BaseKnockback = 7; SizeScale = 1.22; Bend = 0;
    StabTime = 13; SwingTime = 16; WideTime = 26; HeavyTime = 56;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 10; HeavyRecovery = 14;
    WideDPSMult = 1.4; HeavyDPSMult = 2.0; SpinDPSMult = 1.1;
    HeavyHitFrom = 0.24;
    Colors = [[196, 16, 46], [255, 52, 82], [255, 224, 112]];

    cleanup(proj) { eaSpinState.delete(proj.whoAmI); }

    _st(proj) {
        let s = eaSpinState.get(proj.whoAmI);
        if (!s) {
            s = { frame: 0, rpm: 4, arcTarget: null, arcTicks: 0, aim: this.aimOf(proj) };
            eaSpinState.set(proj.whoAmI, s);
        }
        return s;
    }

    // Sovereign Stance during Heavy: hold Ea forward and actively sweep with the cursor while World Sunder fires!
    attackPose(proj, player, state, t, aim, dir) {
        if (state !== StickState.HeavySwing) return null;
        const st = this._st(proj);
        const cur = cursorOf(proj, player, 720);
        const c = player.MountedCenter;
        const targetAim = Math.atan2(cur.Y - c.Y, cur.X - c.X);
        if (t < 0.24) {
            // Pull back slightly while spinning drums up to max RPM
            st.aim = aim;
            const charge = t / 0.24;
            const recoil = -dir * 0.28 * (1 - charge);
            return { a: aim + recoil, d: -6 + charge * 14, s: 1.06 + charge * 0.14 };
        }
        // Smooth live sweep tracking cursor while firing the beam
        const delta = wrapAngle(targetAim - st.aim);
        st.aim = wrapAngle(st.aim + Math.max(-0.085, Math.min(0.085, delta * 0.22)));
        const face = Math.cos(st.aim) >= 0 ? 1 : -1;
        player.ChangeDir(face);
        const vib = t < 0.90 ? Math.sin(t * 95) * 0.025 : 0;
        const kick = t < 0.34 ? -6 * (1 - (t - 0.24) / 0.10) : 0;
        return { a: st.aim + vib, d: 10 + kick, s: 1.2 };
    }

    KitAI(proj, player, state) {
        const st = this._st(proj);
        const t = this.progress(proj);
        let rpm = 3.5;
        if (state === StickState.WideSwing) rpm = 8.5;
        else if (state === StickState.Spin) rpm = 14;
        else if (state === StickState.HeavySwing) rpm = t < 0.24 ? (6 + t * 48) : (t < 0.90 ? 18 : 6);
        st.rpm = rpm;
        st.frame = (st.frame + rpm * 0.06) % 4;
        if (st.arcTicks > 0) st.arcTicks--;
        if (state === StickState.HeavySwing && t < 0.24) {
            const tip = this.tipPos(proj, 0.45);
            const a = Math.random() * Math.PI * 2;
            const dist = 36 + Math.random() * 28;
            dust(tip.X + Math.cos(a) * dist, tip.Y + Math.sin(a) * dist, Math.random() < 0.65 ? 60 : 228,
                -Math.cos(a) * 4.5, -Math.sin(a) * 4.5, 1.15, true);
        }
    }

    Signature(proj, player, state, t, prev) {
        const tip = this.tipPos(proj, 0.5);
        const aim = this.aimOf(proj);
        const c = player.Center;

        // Tap combo -> Stationary golden Vault Portals behind player launching 4 distinct relic archetypes!
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prev, t, 0.32) && this.once(proj, 'gob')) {
            const backDir = Math.cos(aim) >= 0 ? -1 : 1;
            const count = state === StickState.Swing ? 3 : 2;
            const baseArch = state === StickState.Swing ? 1 : 0;
            for (let i = 0; i < count; i++) {
                const offY = (i - (count - 1) * 0.5) * 46;
                const px = c.X + backDir * (44 + i * 14);
                const py = c.Y - 14 + offY;
                const target = nearestTo(tip.X, tip.Y, 680);
                const dir = target ? Math.atan2(target.Center.Y - py, target.Center.X - px) : aim;
                const wIdx = (Math.floor(Math.random() * 2) * 4 + ((baseArch + i) % 4)) % GOB_WEAPONS.length;
                const spd = GOB_WEAPONS[wIdx].speed * 1.32;
                shootRaw(proj, 'GobWeaponProj', px, py, Math.cos(dir) * spd, Math.sin(dir) * spd,
                    this.shareDamage(proj, state, 0.34), 3.5, wIdx, dir, 0);
            }
            sound(SoundID.Item29, c.X, c.Y, 0.52, 0.35, 0.1);
        }

        // Wide Swing -> 3 piercing Crimson Spatial Rupture Crescents (properly rotated!) that detonate on hit!
        if (state === StickState.WideSwing && this.crossed(prev, t, 0.38) && this.once(proj, 'ea-slash')) {
            for (let j = -1; j <= 1; j++) {
                const a = aim + j * 0.21;
                shootRaw(proj, 'EaPlayerSlash', tip.X, tip.Y, Math.cos(a) * 14.5, Math.sin(a) * 14.5,
                    this.shareDamage(proj, state, 0.42), 5, a, 0, 0);
            }
            shake(proj, 5.5, 12, aim);
            sound(SoundID.Item71, tip.X, tip.Y, 0.88, -0.2, 0.06);
        }

        // Heavy Swing -> Fully Animated, Cursor-Sweeping WORLD SUNDER Beam!
        if (state === StickState.HeavySwing && this.crossed(prev, t, 0.24) && this.once(proj, 'enuma-beam')) {
            const st = this._st(proj);
            shootRaw(proj, 'EaPlayerBeam', tip.X, tip.Y, Math.cos(st.aim), Math.sin(st.aim),
                this.shareDamage(proj, state, 0.36), 7, st.aim, proj.whoAmI, 0);
            shake(proj, 9.5, 22, st.aim);
            sound(SoundID.Item122, tip.X, tip.Y, 0.95, -0.25, 0);
        }
    }

    SignatureSpin(proj, player, ticks) {
        const c = player.Center;
        const st = this._st(proj);
        if (ticks % 5 === 0) {
            const a = Math.random() * Math.PI * 2;
            dust(c.X + Math.cos(a) * 48, c.Y + Math.sin(a) * 48, ticks % 10 === 0 ? 228 : 60,
                -Math.sin(a) * 3.0, Math.cos(a) * 3.0, 1.2, true);
        }
        // Every 14 spin ticks, chain visible crimson rupture lightning to nearby foes!
        if (ticks % 14 === 0 && proj.owner === Main.myPlayer) {
            const near = nearestTo(c.X, c.Y, 280);
            if (near) {
                const dmg = this.shareDamage(proj, StickState.Spin, 0.44);
                strikeCircle(proj, near.Center.X, near.Center.Y, 72, dmg, 4, null, (n) => buff(n, 203, 180), 0, true);
                st.arcTarget = { x: near.Center.X, y: near.Center.Y };
                st.arcTicks = 10;
                sound(SoundID.Item125, near.Center.X, near.Center.Y, 0.5, 0.15, 0.12);
                sparkle(near.Center.X, near.Center.Y, Color.new(255, 42, 76, 0), 1.25, 0, 0, 16);
            }
        }
        // Every 22 spin ticks, open a vault portal firing a homing relic!
        if (ticks > 0 && ticks % 22 === 0 && proj.owner === Main.myPlayer) {
            const target = nearestTo(c.X, c.Y, 560);
            if (target) {
                const pa = Math.random() * Math.PI * 2;
                const px = c.X + Math.cos(pa) * 56, py = c.Y + Math.sin(pa) * 56;
                const dir = Math.atan2(target.Center.Y - py, target.Center.X - px);
                const wIdx = (ticks % 44 === 0) ? 1 : 4; // Homing crimson lance / Vajra
                const spd = GOB_WEAPONS[wIdx].speed * 1.28;
                shootRaw(proj, 'GobWeaponProj', px, py, Math.cos(dir) * spd, Math.sin(dir) * spd,
                    this.shareDamage(proj, StickState.Spin, 0.36), 3, wIdx, dir, 0);
            }
        }
    }

    // Override PreDraw to animate the 4-frame counter-rotating EaSwordAnim obsidian drums!
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        const sb = Main.spriteBatch;
        try { drawStickSmear(proj, player, state, this.smearColors(proj), this.smearK(proj, player, state), this.SmearWidth); } catch (_) { }
        try { this.drawBehind(proj, player, state, lightColor); } catch (_) { }

        let drewAnim = false;
        try {
            const st = this._st(proj);
            const pts = this.shapePoints(proj);
            const grip = this.tipPos(proj, -0.34);
            const rot = Math.atan2(pts[pts.length - 1].Y - pts[0].Y, pts[pts.length - 1].X - pts[0].X);
            const sc = 0.86 * proj.scale;
            if (sb) {
                drawEaAnimWorld(sb, grip.X, grip.Y, rot, 1.0, st.frame, st.rpm, sc, false);
                drewAnim = true;
            }
            // Heavy wind-up gathering vortex on Ea's tip
            const t = this.progress(proj);
            if (state === StickState.HeavySwing && t < 0.26 && sb) {
                const tip = this.tipPos(proj, 0.5);
                const k = t / 0.26;
                drawVortex(sb, tip.X, tip.Y, 16 + 30 * k, [10, 1, 9], t * 18, 0.85 * k, false);
                drawVortex(sb, tip.X, tip.Y, 12 + 26 * k, [255, 28, 70], -t * 28, 0.92 * k, true);
                drawStarFlare(sb, tip.X, tip.Y, 20 + 28 * k, [255, 248, 250], t * 12, 0.95 * k);
            }
            // Visible Spin Rupture Lightning arc!
            if (st.arcTicks > 0 && st.arcTarget && sb) {
                const tip = this.tipPos(proj, 0.45);
                const k = st.arcTicks / 10;
                drawInGameLightningArc(sb, tip.X, tip.Y, st.arcTarget.x, st.arcTarget.y,
                    [255, 28, 68], [255, 240, 244], 0.88, 0.92 * k, proj.whoAmI + st.arcTicks);
            }
        } catch (_) { drewAnim = false; }

        if (!drewAnim) {
            return super.PreDraw(proj, lightColor);
        }
        try { this.drawFront(proj, player, state, lightColor); } catch (_) { }
        return false;
    }
}

// Stationary portal anchor + 4 distinct Treasury Relic weapon archetypes!
const gobMeta = new Map(); // proj.whoAmI -> { ox, oy, arch, exploded, boomerang }
export class GobWeaponProj extends KitProj {
    Size = 22; Pierce = 3; Life = 90; Cooldown = 10;
    Init(proj) {
        const wIdx = Math.abs(Math.round(proj.ai.get_Item(0))) % GOB_WEAPONS.length;
        const initDir = Number(proj.ai.get_Item(1)) || Math.atan2(proj.velocity.Y, proj.velocity.X);
        proj.rotation = initDir;
        const arch = wIdx % 4;
        // Arch 0: Piercing Relic Sword | Arch 1: Homing Spear | Arch 2: Explosive War-Axe | Arch 3: Boomerang Sickle
        proj.penetrate = arch === 2 ? 1 : (arch === 3 ? 4 : 3);
        gobMeta.set(proj.whoAmI, { ox: proj.Center.X, oy: proj.Center.Y, arch, returning: false });
    }
    Tick(proj, age) {
        const c = proj.Center;
        const wIdx = Math.abs(Math.round(proj.ai.get_Item(0))) % GOB_WEAPONS.length;
        const wd = GOB_WEAPONS[wIdx];
        const meta = gobMeta.get(proj.whoAmI);
        const arch = meta ? meta.arch : (wIdx % 4);

        if (arch === 1 && age > 4) {
            // Homing Spear / Vajra curves cleanly into targets
            const target = nearestTo(c.X, c.Y, 540);
            if (target) this.homeOn(proj, target, wd.speed * 1.38, 0.14);
        } else if (arch === 3 && age > 22) {
            // Boomerang Sickle / Kris reverses back toward player/enemy
            const owner = this.owner(proj);
            const target = nearestTo(c.X, c.Y, 440) || owner;
            if (target) this.homeOn(proj, target, wd.speed * 1.25, 0.11);
        }

        proj.rotation = wd.spin ? (proj.rotation + wd.spin) : Math.atan2(proj.velocity.Y, proj.velocity.X);
        const [r, g, b] = wd.rgb;
        light(c.X, c.Y, r / 255 * 0.75, g / 255 * 0.75, b / 255 * 0.75);
        if (age === 1) {
            sparkle(c.X, c.Y, Color.new(255, 224, 112, 0), 1.0, 0, 0, 14);
        }
        if (age % 3 === 0) {
            dust(c.X, c.Y, age % 6 === 0 ? 228 : 60, -proj.velocity.X * 0.12, -proj.velocity.Y * 0.12, 0.9, true);
        }
    }
    OnHitNPC(proj, npc) {
        const meta = gobMeta.get(proj.whoAmI);
        if (!meta) return;
        const c = proj.Center;
        if (meta.arch === 1) {
            buff(npc, 69, 240); // Ichor on crimson lance / lightning relic!
        } else if (meta.arch === 2 && proj.owner === Main.myPlayer) {
            // Explosive Halberd / Spiral Blade burst
            strikeCircle(proj, c.X, c.Y, 84, Math.round(proj.damage * 0.85), 5, null, null, 0, true);
            sound(SoundID.Item14, c.X, c.Y, 0.65, 0.15, 0.1);
            sparkle(c.X, c.Y, Color.new(255, 210, 96, 0), 1.35, 0, 0, 18);
            for (let i = 0; i < 10; i++) {
                const a = (i / 10) * Math.PI * 2;
                dust(c.X, c.Y, i % 2 === 0 ? 228 : 60, Math.cos(a) * 5, Math.sin(a) * 5, 1.2, true);
            }
        }
    }
    OnKill(proj) { gobMeta.delete(proj.whoAmI); }
    PreDraw(proj) {
        try {
            const sb = Main.spriteBatch;
            const c = proj.Center;
            const wIdx = Math.abs(Math.round(proj.ai.get_Item(0))) % GOB_WEAPONS.length;
            const wd = GOB_WEAPONS[wIdx];
            const [r, g, b] = wd.rgb;
            const tex = fxTexture(wd.key);
            const portal = fxTexture('GobPortal');
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const age = 90 - Number(proj.timeLeft);
            const meta = gobMeta.get(proj.whoAmI);
            // Stationary Golden Vault Portal anchored at spawn origin!
            if (age < 18 && portal && meta) {
                const open = Math.min(1, age / 4) * Math.min(1, (18 - age) / 8);
                if (open > 0.02) {
                    sb[DRAW_V](portal, Vector2.new(meta.ox - sx, meta.oy - sy), null,
                        rgba(255, 255, 255, 235 * open), age * 0.14, Vector2.new(portal.Width * 0.5, portal.Height * 0.5),
                        Vector2.new(0.74 * open, 0.74 * open), Effects.SpriteEffects.None, 0);
                }
            }
            drawGlow(c.X, c.Y, 18, glow(r, g, b, 0.45));
            if (tex) {
                sb[DRAW_V](tex, Vector2.new(c.X - sx, c.Y - sy), null, Color.new(255, 255, 255, 255),
                    proj.rotation, Vector2.new(tex.Width * 0.5, tex.Height * 0.5),
                    Vector2.new(wd.scale, wd.scale), Effects.SpriteEffects.None, 0);
            }
        } catch (_) { }
        return false;
    }
}

// Value-Paired Crimson Rupture Slash Wave (Wide Swing) — VfxSlash properly rotated (+PI/2)!
export class EaPlayerSlash extends KitProj {
    constructor() { super(); this.Texture = 'Projectiles/Stick/EaRuptureWave'; }
    Size = 40; Pierce = 5; Life = 44; Cooldown = 10;
    Tick(proj, age) {
        const c = proj.Center;
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        proj.velocity = Vector2.new(proj.velocity.X * 1.018, proj.velocity.Y * 1.018);
        light(c.X, c.Y, 0.98, 0.16, 0.28);
        if (age % 2 === 0) {
            dust(c.X, c.Y, age % 4 === 0 ? 60 : 228, -proj.velocity.X * 0.15, -proj.velocity.Y * 0.15, 1.1, true);
        }
    }
    OnHitNPC(proj, npc) {
        if (proj.owner !== Main.myPlayer) return;
        const c = npc.Center;
        buff(npc, 323, 180); // Hellfire
        strikeCircle(proj, c.X, c.Y, 64, Math.round(proj.damage * 0.45), 3, new Set([npc.whoAmI]), null, 0, true);
        sparkle(c.X, c.Y, Color.new(255, 36, 72, 0), 1.15, 0, 0, 14);
    }
    PreDraw(proj) {
        try {
            const sb = Main.spriteBatch;
            const c = proj.Center;
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const fade = Math.min(1, Number(proj.timeLeft) / 14);
            const slash = fxTexture('VfxSlash');
            const wave = fxTexture('EaRuptureWave');
            // VfxSlash leading arc points UP (-PI/2), so +PI/2 aligns convex belly with velocity!
            if (slash) {
                const o = Vector2.new(slash.Width * 0.5, slash.Height * 0.5);
                const sRot = proj.rotation + Math.PI * 0.5;
                sb[DRAW_V](slash, Vector2.new(c.X - sx, c.Y - sy), null, rgba(12, 2, 10, 215 * fade), sRot, o, Vector2.new(0.66, 0.66), Effects.SpriteEffects.None, 0);
                sb[DRAW_V](slash, Vector2.new(c.X - sx, c.Y - sy), null, addGlow(255, 28, 66, 0.94 * fade), sRot, o, Vector2.new(0.58, 0.58), Effects.SpriteEffects.None, 0);
            }
            if (wave) {
                sb[DRAW_V](wave, Vector2.new(c.X - sx, c.Y - sy), null, rgba(255, 240, 244, 242 * fade), proj.rotation,
                    Vector2.new(wave.Width * 0.5, wave.Height * 0.5), Vector2.new(1.22, 1.22), Effects.SpriteEffects.None, 0);
            }
        } catch (_) { }
        return false;
    }
}

// Fully Animated, Sweeping WORLD SUNDER Beam (Heavy Swing)!
const beamState = new Map(); // proj.whoAmI -> { hits, ang, age, hitDist }
export class EaPlayerBeam extends KitProj {
    constructor() { super(); this.Texture = 'Projectiles/Stick/EaSwordStickProjectile'; }
    Size = 24; Friendly = false; Life = 42;
    Init(proj) {
        beamState.set(proj.whoAmI, {
            hits: new Map(),
            ang: Number(proj.ai.get_Item(0)) || 0,
            age: 0,
            hitDist: 640
        });
    }
    Tick(proj, age) {
        const player = this.owner(proj);
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        const bs = beamState.get(proj.whoAmI);
        if (!bs) { proj.Kill(); return; }
        bs.age = age;

        // Track live sweep from the held EaSwordStickProjectile (or cursor directly)
        const hostIdx = Math.round(proj.ai.get_Item(1));
        const host = hostIdx >= 0 && hostIdx < Main.maxProjectiles ? Main.projectile[hostIdx] : null;
        if (host && host.active && host.owner === proj.owner && eaSpinState.has(host.whoAmI)) {
            bs.ang = eaSpinState.get(host.whoAmI).aim;
        } else {
            const cur = cursorOf(proj, player, 720);
            const c = player.MountedCenter;
            const targetAim = Math.atan2(cur.Y - c.Y, cur.X - c.X);
            const delta = wrapAngle(targetAim - bs.ang);
            bs.ang = wrapAngle(bs.ang + Math.max(-0.085, Math.min(0.085, delta * 0.22)));
        }

        const ang = bs.ang;
        const x0 = player.MountedCenter.X + Math.cos(ang) * 58;
        const y0 = player.MountedCenter.Y + Math.sin(ang) * 58;
        this.moveTo(proj, x0, y0);
        this.setVel(proj, 0, 0);
        proj.rotation = ang;

        const len = 660;
        const x1 = x0 + Math.cos(ang) * len;
        const y1 = y0 + Math.sin(ang) * len;
        let closestHit = len;
        if (proj.owner === Main.myPlayer && age <= 34) {
            strikeLine(proj, [{ X: x0, Y: y0 }, { X: x1, Y: y1 }], 36, proj.damage, 6.5, bs.hits, (npc) => {
                buff(npc, 203, 240); // Betsy's Curse (-40 defense)
                buff(npc, 323, 240); // Hellfire
                const d = Math.hypot(npc.Center.X - x0, npc.Center.Y - y0);
                if (d < closestHit) closestHit = d;
            }, 5, true);
        }
        bs.hitDist = closestHit < len ? closestHit : (len * 0.92);
        if (age % 2 === 0) {
            const d = 50 + Math.random() * (len - 70);
            const sx = x0 + Math.cos(ang) * d, sy = y0 + Math.sin(ang) * d;
            dust(sx, sy, Math.random() < 0.7 ? 60 : 228, Math.cos(ang) * 6, Math.sin(ang) * 6, 1.3, true);
            light(sx, sy, 1.0, 0.16, 0.28);
        }
    }
    OnKill(proj) { beamState.delete(proj.whoAmI); }
    PreDraw(proj) {
        try {
            const sb = Main.spriteBatch;
            const bs = beamState.get(proj.whoAmI);
            const ang = proj.rotation;
            const x0 = proj.Center.X, y0 = proj.Center.Y;
            const tl = Number(proj.timeLeft);
            const age = bs ? bs.age : (42 - tl);
            const k = Math.min(1, (age + 1) / 4) * Math.min(1, tl / 10);
            if (k <= 0.02) return false;

            const L = 660;
            const pulse = 1 + Math.sin(age * 0.72) * 0.10;
            const bw = 48 * k * pulse;
            const body = fxTexture('BeamBody');
            const ribbon = fxTexture('EaRibbonStrip') || fxTexture('VfxWispTrail');
            const wisp = fxTexture('VfxWispTrail');
            const ring = fxTexture('Ring');
            const expl = fxTexture('VfxExplosionSheet');
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            const bx = x0 + ca * 20, by = y0 + sa * 20;

            // PASS 1 & 2: Abyssal ink envelope + saturated crimson body
            if (body) {
                const o = Vector2.new(0, body.Height * 0.5);
                const p = Vector2.new(bx - sx, by - sy);
                sb[DRAW_V](body, p, null, rgba(10, 2, 10, 224 * k), ang, o, Vector2.new(L / body.Width, (bw * 1.92) / body.Height), Effects.SpriteEffects.None, 0);
                sb[DRAW_V](body, p, null, rgba(212, 12, 46, 232 * k), ang, o, Vector2.new(L / body.Width, (bw * 1.32) / body.Height), Effects.SpriteEffects.None, 0);
            }

            // PASS 3: Animated counter-scrolling EaRibbonStrip & golden VfxWispTrail torrent segments!
            const segLen = 220;
            const scrollA = (age * 20) % segLen;
            const scrollB = (age * 28) % segLen;
            if (ribbon) {
                const ro = Vector2.new(0, ribbon.Height * 0.5);
                for (let d = -scrollA; d < L; d += segLen) {
                    if (d + segLen < 12) continue;
                    const start = Math.max(12, d);
                    const segW = Math.min(segLen, L - start);
                    if (segW < 10) continue;
                    const px = x0 + ca * start - sx, py = y0 + sa * start - sy;
                    sb[DRAW_V](ribbon, Vector2.new(px, py), null, rgba(14, 2, 12, 160 * k), ang, ro,
                        Vector2.new(segW / ribbon.Width, (bw * 1.52) / ribbon.Height), Effects.SpriteEffects.None, 0);
                    sb[DRAW_V](ribbon, Vector2.new(px, py), null, addGlow(255, 38, 76, 0.88 * k), ang, ro,
                        Vector2.new(segW / ribbon.Width, (bw * 1.26) / ribbon.Height), Effects.SpriteEffects.None, 0);
                }
            }
            if (wisp) {
                const wo = Vector2.new(0, wisp.Height * 0.5);
                for (let d = -scrollB; d < L; d += segLen) {
                    if (d + segLen < 16) continue;
                    const start = Math.max(16, d);
                    const segW = Math.min(segLen, L - start);
                    if (segW < 10) continue;
                    const px = x0 + ca * start - sx, py = y0 + sa * start - sy;
                    sb[DRAW_V](wisp, Vector2.new(px, py), null, addGlow(255, 214, 96, 0.62 * k), ang, wo,
                        Vector2.new(segW / wisp.Width, (bw * 0.88) / wisp.Height), Effects.SpriteEffects.None, 0);
                }
            }

            // PASS 4: White-hot pulsing core + racing Ring shockwaves!
            if (body) {
                const o = Vector2.new(0, body.Height * 0.5);
                const p = Vector2.new(bx - sx, by - sy);
                sb[DRAW_V](body, p, null, addGlow(255, 28, 70, 0.72 * k), ang, o, Vector2.new(L / body.Width, (bw * 0.88) / body.Height), Effects.SpriteEffects.None, 0);
                sb[DRAW_V](body, p, null, addGlow(255, 246, 250, 0.96 * k), ang, o, Vector2.new(L / body.Width, (bw * 0.34) / body.Height), Effects.SpriteEffects.None, 0);
            }
            if (ring) {
                const rOrg = Vector2.new(ring.Width * 0.5, ring.Height * 0.5);
                for (let i = 0; i < 5; i++) {
                    const d = ((age * 24 + i * 135) % (L - 40)) + 28;
                    const fRing = Math.max(0, 1 - d / L) * k;
                    const col = i % 2 === 0 ? addGlow(255, 52, 88, 0.88 * fRing) : addGlow(255, 218, 96, 0.78 * fRing);
                    sb[DRAW_V](ring, Vector2.new(x0 + ca * d - sx, y0 + sa * d - sy), null, col, ang, rOrg,
                        Vector2.new((bw * 0.42) / ring.Width, (bw * 1.95) / ring.Height), Effects.SpriteEffects.None, 0);
                }
            }

            // PASS 5: Animated 4x4 VfxExplosionSheet churning at the beam's impact terminus!
            if (expl) {
                const frame = Math.floor(age * 0.8) % 16;
                const cw = Math.floor(expl.Width / 4), ch = Math.floor(expl.Height / 4);
                const src = Rectangle.new((frame % 4) * cw, Math.floor(frame / 4) * ch, cw, ch);
                const hitD = bs ? bs.hitDist : (L * 0.9);
                const ex = x0 + ca * hitD - sx, ey = y0 + sa * hitD - sy;
                const sc = (bw * 2.4) / Math.max(1, cw);
                sb[DRAW_V](expl, Vector2.new(ex, ey), src, addGlow(255, 34, 74, 0.92 * k), age * 0.12,
                    Vector2.new(cw * 0.5, ch * 0.5), Vector2.new(sc, sc), Effects.SpriteEffects.None, 0);
            }

            // PASS 6: Animated muzzle vortex, spike crown, flare & crackling lightning!
            drawSpikeCrown(sb, x0, y0, ang, 96 * k, bw * 2.05, [10, 1, 8], 0.90 * k, false);
            drawSpikeCrown(sb, x0, y0, ang, 84 * k, bw * 1.65, [255, 26, 66], 0.88 * k, true);
            drawVortex(sb, x0, y0, bw * 1.10, [10, 1, 9], age * 0.24, 0.92 * k, false);
            drawVortex(sb, x0, y0, bw * 0.96, [255, 28, 70], -age * 0.36, 0.95 * k, true);
            drawStarFlare(sb, x0, y0, bw * 1.42, [255, 250, 252], age * 0.16, 0.96 * k);
            drawInGameLightningArc(sb, bx, by, x0 + ca * 520, y0 + sa * 520,
                [255, 34, 72], [255, 240, 244], 0.80, 0.88 * k, proj.whoAmI + (age >> 1));
        } catch (_) { }
        return false;
    }
}
