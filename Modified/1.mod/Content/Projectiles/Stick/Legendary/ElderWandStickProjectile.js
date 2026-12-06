import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { StickState, strikeNPC, NewProjectileRaw } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, sound, dust, light, buff, alive, strikeCircle, cursorOf, now } from './../../../Sticks/StickKit.js';
import { drawFX, fxTexture, glow, drawGlow, drawFlare, sparkle, shake } from './../../../Sticks/StickFX.js';
import { nearestTo, hostileProjectiles } from './../../../Sticks/StickTarget.js';
import { keys, seg, smooth, easeOut, lerp, off, drawLine, drawBolt } from './../../../Sticks/StickMoves.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const V = { HexBolt: 0, DisarmWave: 1, ChainArc: 2 };
const Spell = { HexBolt: 0, DisarmWave: 1, SovereignCurse: 2, ChainArc: 3 };
const SPELL_COL = [[255, 56, 56], [255, 138, 48], [60, 255, 102], [176, 118, 255]];
const SPELL_DUST = [60, 6, 61, 242];
const CAST = 0.50;

const hexMarks = new Map(); // npc.whoAmI -> { type, until }

function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}
function lerpAngle(a, b, t) {
    return wrapAngle(a + wrapAngle(b - a) * t);
}
function isHexed(npc) {
    if (!alive(npc)) return false;
    const h = hexMarks.get(npc.whoAmI);
    return !!h && h.type === npc.type && h.until > now();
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
    } catch (_) { return -1; }
}

// Archmage's Sovereign Wand — Grand Arcanist Spellbook Duelist!
//  Tap 3-hit Spell Weave:
//    1. Hex Bolt (applies Hexed mark + Confused)
//    2. Disarm Wave (reflects hostile projectiles back as friendly arcane bolts!)
//    3. Chain Arc (detonates Hexed marks into bouncing violet chain lightning across up to 3 foes!)
//  Wide: Mirror Aegis Ward — cursor-tracking directional ward that reflects enemy shots back at foes!
//  Twirl: Radiant Beacon — illuminates the arena, shoves nearby foes back, and rapidly regenerates mana!
//  Heavy: Sovereign Curse — piercing emerald fissure executing non-bosses <30% HP & dealing +65% Shatter dmg to Hexed bosses!
export class ElderWandStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 64;
    SwingSoundPitch = 0.55; SwingSoundVolume = 0.6;
    WideDPSMult = 1.25;
    HeavyDPSMult = 2.3;
    SpinDPSMult = 1.1;
    BaseKnockback = 2.5;
    SizeScale = 0.76;
    Bend = 0;
    WideScale = 1; HeavyScale = 1;
    StabTime = 13; SwingTime = 15; WideTime = 22; HeavyTime = 44;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 12; HeavyRecovery = 12;
    SmearK = 0.3;
    CutsTiles = false; LungeSpeed = 0;

    SetDefaults() {
        super.SetDefaults();
        this.Projectile.melee = false;
        this.Projectile.magic = true;
    }
    canBufferTap() { return false; }
    canTwirl() { return true; } // Re-enabled Radiant Beacon Spin!
    CanDamage() { return false; }
    AI(proj) { super.AI(proj); proj.friendly = false; }
    chargePose(proj, player, aim, pull) {
        super.chargePose(proj, player, aim, pull);
        if (pull > 0.4) {
            const p = this.wandTip(proj);
            light(p.X, p.Y, pull, pull, 0.85 * pull);
        }
    }
    Colors = [[205, 195, 175], [245, 238, 220], [180, 255, 200]];
    Moves = [
        { s: StickState.Stab, v: V.HexBolt },
        { s: StickState.Swing, v: V.DisarmWave },
        { s: StickState.Stab, v: V.ChainArc },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 60;

    wandTip(proj) { return this.tipPos(proj, 0.5); }

    // Fixed shortest-arc Heavy angle lerp!
    attackPose(proj, player, state, t, aim, dir) {
        if (state === StickState.Stab) {
            const d = keys(t, [[0, -8], [0.35, 10], [0.6, 9], [1, 0]], (x) => easeOut(x, 2));
            return { a: aim + dir * keys(t, [[0, -0.28], [0.35, 0], [1, 0]]), d, s: 1 };
        }
        if (state === StickState.Swing) {
            const k = keys(t, [[0, -1.4], [0.4, 0.15], [0.7, 0], [1, 0]], (x) => easeOut(x, 2.5));
            return { a: off(aim, dir, k), d: lerp(-2, 6, seg(t, 0, 0.4)), s: 1 };
        }
        if (state === StickState.WideSwing) {
            const k = keys(t, [[0, 0.85], [0.35, -0.45], [1, -0.4]]);
            return { a: off(aim, dir, k), d: 5, s: 1 };
        }
        if (state === StickState.HeavySwing) {
            const wind = off(-Math.PI / 2, -dir, 0.85);
            if (t < CAST - 0.08) {
                const u = smooth(seg(t, 0, 0.3));
                return { a: lerpAngle(aim, wind, u), d: -2, s: 1.05 };
            }
            const u = easeOut(seg(t, CAST - 0.08, CAST), 3);
            return { a: lerpAngle(wind, aim, u), d: lerp(-2, 11, u), s: 1.08 };
        }
        return null;
    }
    spinPose(proj, player, ticks) {
        // Hold wand aloft as a Radiant Beacon!
        const a = -Math.PI * 0.5 + Math.sin(ticks * 0.18) * 0.12;
        return { a, d: 8, s: 1.08 };
    }
    ghostTrail() { return false; }
    staffHits() { return false; }

    OnMoveStart(proj, player, state) {
        const c = player.Center;
        if (state === StickState.HeavySwing) sound(SoundID.Item103, c.X, c.Y, 0.65, -0.35, 0);
    }

    Signature(proj, player, state, t, prevT) {
        const p = this.wandTip(proj), aim = this.aimOf(proj), v = this.variant();
        const cast = (mode, speed, k, kb) => shootRaw(proj, 'WandSpell', p.X, p.Y, Math.cos(aim) * speed, Math.sin(aim) * speed,
            this.shareDamage(proj, state, k), kb, 0, mode, 0);

        if (state === StickState.Stab && v === V.HexBolt && this.crossed(prevT, t, 0.34) && this.once(proj, 'cast')) {
            cast(Spell.HexBolt, 11.5, 0.82, 3);
            sound(SoundID.Item8, p.X, p.Y, 0.8, 0.3, 0);
        }
        if (state === StickState.Swing && v === V.DisarmWave && this.crossed(prevT, t, 0.38) && this.once(proj, 'cast')) {
            cast(Spell.DisarmWave, 12.5, 0.88, 12);
            sound(SoundID.Item8, p.X, p.Y, 1, -0.1, 0);
        }
        if (state === StickState.Stab && v === V.ChainArc && this.crossed(prevT, t, 0.34) && this.once(proj, 'cast')) {
            cast(Spell.ChainArc, 13.5, 0.92, 4);
            sound(SoundID.Item125, p.X, p.Y, 0.72, 0.25, 0);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.28) && this.once(proj, 'protego')) {
            // 1 active cursor-tracking Mirror Aegis Ward
            const sType = ModProjectile.getTypeByName('ProtegoShield');
            for (let i = 0; i < Main.maxProjectiles; i++) {
                const q = Main.projectile[i];
                if (q && q.active && q.owner === proj.owner && q.type === sType) q.Kill();
            }
            shootRaw(proj, 'ProtegoShield', player.Center.X, player.Center.Y, 0, 0, this.shareDamage(proj, state, 0.65), 9, aim, 0, 0);
            sound(SoundID.Item29, p.X, p.Y, 0.75, -0.15, 0);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, CAST) && this.once(proj, 'curse')) {
            cast(Spell.SovereignCurse, 15, 1.25, 7);
            shake(proj, 5.5, 12, aim);
            sound(SoundID.Item117, p.X, p.Y, 1, -0.35, 0);
            sound(SoundID.Item125, p.X, p.Y, 0.65, -0.25, 0);
        }
    }

    OnAttackTick(proj, player, state, t) {
        const p = this.wandTip(proj);
        if (state === StickState.HeavySwing && t < CAST) {
            light(p.X, p.Y, 0.18, 0.85 * t / CAST, 0.28);
            if (Rand.Next(0, 2) === 0) { const a = Rand.NextFloat(0, 6.283), r = Rand.NextFloat(12, 32); dust(p.X + Math.cos(a) * r, p.Y + Math.sin(a) * r, 61, -Math.cos(a) * 2.4, -Math.sin(a) * 2.4, 1.05); }
        }
    }

    // Radiant Beacon (Spin): blinding sanctuary light + rapid mana regeneration + radiant knockback pulse!
    OnSpinTick(proj, player, ticks) {
        const p = this.wandTip(proj);
        light(p.X, p.Y, 1.5, 1.5, 1.35);
        if (ticks === 1) sound(SoundID.Item4, p.X, p.Y, 0.55, 0.55, 0);
        if (proj.owner === Main.myPlayer) {
            if (ticks % 6 === 0 && player.statMana < player.statManaMax2) {
                player.statMana = Math.min(player.statManaMax2, player.statMana + 4);
                player.manaRegenDelay = 0;
            }
            if (ticks > 0 && ticks % 18 === 0) {
                strikeCircle(proj, player.Center.X, player.Center.Y, 130, this.shareDamage(proj, StickState.Spin, 0.55), 7, null,
                    (npc) => buff(npc, BuffID.Confused, 90), 0, true);
                sparkle(p.X, p.Y, Color.new(255, 250, 210, 0), 1.35, 0, 0, 14);
            }
        }
    }
    spinSound() { }

    drawBehind(proj, player, state) {
        if (state !== StickState.HeavySwing) return;
        const t = this.progress(proj);
        const k = Math.min(smooth(seg(t, 0.05, 0.28)), 1 - smooth(seg(t, CAST, CAST + 0.25)));
        if (k <= 0.01) return;
        // Geometric Arcane Sovereign Sigil behind caster
        const c = player.MountedCenter, cx = c.X, cy = c.Y - 6, R = 48;
        const top = { X: cx, Y: cy - R }, l = { X: cx - R * 0.87, Y: cy + R * 0.5 }, r = { X: cx + R * 0.87, Y: cy + R * 0.5 };
        const col = glow(235, 232, 200, 0.6 * k), w = 0.24;
        drawLine(top.X, top.Y, l.X, l.Y, col, w); drawLine(l.X, l.Y, r.X, r.Y, col, w); drawLine(r.X, r.Y, top.X, top.Y, col, w);
        drawLine(top.X, top.Y, cx, cy + R * 0.5, col, w);
        const ring = fxTexture('Ring');
        if (ring) { const s = (R + 6) / ring.Width; drawFX(ring, cx, cy, col, 0, ring.Width / 2, ring.Height / 2, s, s); }
        drawGlow(cx, cy, R * 1.35, glow(80, 255, 120, 0.16 * k));
    }
    drawFront(proj, player, state) {
        const p = this.wandTip(proj);
        if (state === StickState.Spin) {
            const f = 1 + Math.sin(Number(Main.GameUpdateCount) * 0.3) * 0.14;
            drawGlow(p.X, p.Y, 34 * f, glow(255, 255, 235, 0.7));
            drawFlare(p.X, p.Y, 1.05 * f, glow(255, 255, 255, 0.9), Number(Main.GameUpdateCount) * 0.04);
        } else if (state === StickState.HeavySwing && this.progress(proj) < CAST + 0.05) {
            const k = smooth(seg(this.progress(proj), 0.1, CAST));
            drawGlow(p.X, p.Y, 6 + 22 * k, glow(60, 255, 95, 0.78 * k));
        }
    }
}

// Spell jets: 0 HexBolt, 1 DisarmWave (reflects enemy shots!), 2 SovereignCurse (piercing + execute/boss shatter!), 3 ChainArc (detonates Hex!)
const trails = new Map();
const shieldHits = new Map();
export class WandSpell extends KitProj {
    SetDefaults() { super.SetDefaults(); this.Projectile.melee = false; this.Projectile.magic = true; }
    Size = 14; Pierce = 2; Life = 74; Tiles = true; Cooldown = 10; Updates = 2;
    Init(proj, mode) {
        if (mode === Spell.DisarmWave) { proj.penetrate = 4; this.resize(proj, 24); }
        else if (mode === Spell.SovereignCurse) { proj.penetrate = 4; this.resize(proj, 18); }
        else if (mode === Spell.ChainArc) { proj.penetrate = 2; }
        else { proj.penetrate = 2; }
        trails.set(proj.whoAmI, []);
    }
    Tick(proj, age, mode) {
        const t = trails.get(proj.whoAmI) ?? []; trails.set(proj.whoAmI, t);
        t.push({ X: proj.Center.X, Y: proj.Center.Y }); if (t.length > 16) t.shift();
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        const c = SPELL_COL[mode] ?? SPELL_COL[0];
        light(proj.Center.X, proj.Center.Y, c[0] / 255, c[1] / 255, c[2] / 255);
        if (Main.netMode !== 2 && age % 3 === 0) dust(proj.Center.X, proj.Center.Y, SPELL_DUST[mode] ?? 60, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.95);
        if (mode === Spell.DisarmWave && proj.owner === Main.myPlayer) {
            // Disarm Wave: reflects hostile projectiles straight back as friendly bolts!
            for (const hi of hostileProjectiles(0)) {
                const q = Main.projectile[hi];
                if (!q || !q.active || !q.hostile || q.friendly) continue;
                if (Math.hypot(q.Center.X - proj.Center.X, q.Center.Y - proj.Center.Y) < 38 + q.width * 0.5 && q.damage < 180) {
                    const target = nearestTo(q.Center.X, q.Center.Y, 560);
                    const ra = target ? Math.atan2(target.Center.Y - q.Center.Y, target.Center.X - q.Center.X) : proj.rotation;
                    shootRaw(proj, 'WandSpell', q.Center.X, q.Center.Y, Math.cos(ra) * 14, Math.sin(ra) * 14,
                        Math.round(proj.damage * 0.85), 4, 0, Spell.ChainArc, 0);
                    for (let k = 0; k < 6; k++) dust(q.Center.X, q.Center.Y, 6, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
                    sound(SoundID.Item29, q.Center.X, q.Center.Y, 0.5, 0.4);
                    q.Kill();
                }
            }
        }
    }
    OnHitNPC(proj, npc) {
        const mode = this.mode(proj);
        const c = npc.Center;
        for (let i = 0; i < 8; i++) dust(c.X, c.Y, SPELL_DUST[mode] ?? 60, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.2);
        if (mode === Spell.HexBolt) {
            buff(npc, BuffID.Confused, 140);
            hexMarks.set(npc.whoAmI, { type: npc.type, until: now() + 300 });
            sparkle(c.X, c.Y, Color.new(255, 72, 72, 0), 1.15, 0, 0, 16);
        } else if (mode === Spell.ChainArc && proj.owner === Main.myPlayer) {
            // Chain Arc: detonates Hexed mark into bouncing violet lightning across up to 3 nearby foes!
            const wasHexed = isHexed(npc);
            if (wasHexed) hexMarks.delete(npc.whoAmI);
            const hops = wasHexed ? 3 : 1;
            const visited = new Set([npc.whoAmI]);
            let curX = c.X, curY = c.Y;
            for (let h = 0; h < hops; h++) {
                const next = nearestTo(curX, curY, 260, visited);
                if (!next) break;
                visited.add(next.whoAmI);
                const dmg = Math.round(proj.damage * (wasHexed ? 0.85 : 0.55));
                try { strikeNPC(Main.player[proj.owner], next, dmg, 2.5, next.Center.X >= curX ? 1 : -1, true); } catch (_) { }
                for (let k = 0; k < 6; k++) dust(next.Center.X, next.Center.Y, 242, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.15);
                sparkle(next.Center.X, next.Center.Y, Color.new(186, 128, 255, 0), 1.25, 0, 0, 14);
                curX = next.Center.X; curY = next.Center.Y;
            }
            if (wasHexed) sound(SoundID.Item125, c.X, c.Y, 0.65, 0.35);
        } else if (mode === Spell.SovereignCurse && proj.owner === Main.myPlayer && alive(npc)) {
            if (!npc.boss && npc.life < npc.lifeMax * 0.30) {
                try { strikeNPC(Main.player[proj.owner], npc, npc.life * 4 + npc.defense * 2 + 60, 0, npc.Center.X >= proj.Center.X ? 1 : -1, false); } catch (_) { }
                for (let i = 0; i < 20; i++) dust(c.X, c.Y, 61, Rand.NextFloat(-6, 6), Rand.NextFloat(-6, 6), 1.5);
            } else if (isHexed(npc)) {
                // Hex Shatter bonus against bosses / healthy foes!
                hexMarks.delete(npc.whoAmI);
                try { strikeNPC(Main.player[proj.owner], npc, Math.round(proj.damage * 0.65), 4, npc.Center.X >= proj.Center.X ? 1 : -1, true); } catch (_) { }
                sparkle(c.X, c.Y, Color.new(70, 255, 115, 0), 1.6, 0, 0, 20);
                sound(SoundID.Item14, c.X, c.Y, 0.72, 0.2);
            }
        }
    }
    OnKill(proj) {
        const mode = this.mode(proj);
        for (let i = 0; i < 10; i++) dust(proj.Center.X, proj.Center.Y, SPELL_DUST[mode] ?? 60, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
        trails.delete(proj.whoAmI);
    }
    PreDraw(proj) {
        try {
            const body = fxTexture('BeamBody'), t = trails.get(proj.whoAmI);
            if (!body || !t || t.length < 2) return false;
            const mode = this.mode(proj), [r, g, b] = SPELL_COL[mode] ?? SPELL_COL[0];
            const big = mode === Spell.SovereignCurse ? 1.6 : (mode === Spell.DisarmWave ? 1.3 : 1.05);
            const n = t.length;
            for (let i = 1; i < n; i++) {
                const A = t[i - 1], B = t[i], f = i / (n - 1);
                const len = Math.hypot(B.X - A.X, B.Y - A.Y); if (len < 0.5) continue;
                const rot = Math.atan2(B.Y - A.Y, B.X - A.X);
                drawFX(body, A.X, A.Y, glow(r, g, b, 0.6 * f), rot, 0, body.Height / 2, (len + 1) / body.Width, 0.9 * big * (0.4 + 0.6 * f));
                drawFX(body, A.X, A.Y, glow(255, 255, 255, 0.55 * f), rot, 0, body.Height / 2, (len + 1) / body.Width, 0.26 * big * (0.4 + 0.6 * f));
            }
            const h = t[n - 1], tail = t[0], seed = Math.floor(Number(Main.GameUpdateCount) / 2);
            drawBolt(tail.X, tail.Y, h.X, h.Y, glow(r, g, b, 0.75), 0.18 * big, 5, 7 * big, seed);
            if (mode === Spell.SovereignCurse || mode === Spell.ChainArc) {
                drawBolt(tail.X, tail.Y, h.X, h.Y, glow(220, 255, 225, 0.65), 0.14, 6, 10, seed + 7);
            }
            drawGlow(h.X, h.Y, 17 * big, glow(r, g, b, 0.85));
            drawFlare(h.X, h.Y, 0.75 * big, glow(255, 255, 255, 0.85), proj.rotation);
        } catch (_) { }
        return false;
    }
}

// Mirror Aegis Ward: tracks live cursor smoothly & reflects blocked hostile projectiles back at foes!
export class ProtegoShield extends KitProj {
    SetDefaults() { super.SetDefaults(); this.Projectile.melee = false; this.Projectile.magic = true; }
    Size = 20; Life = 105; Friendly = false;
    Init(proj) { shieldHits.set(proj.whoAmI, new Map()); }
    centre(proj) { const c = this.owner(proj).MountedCenter, a = proj.ai.get_Item(0); return { X: c.X + Math.cos(a) * 38, Y: c.Y + Math.sin(a) * 38 }; }
    Tick(proj, age) {
        const owner = this.owner(proj);
        if (!owner || !owner.active || owner.dead) { proj.Kill(); return; }
        // Smooth live cursor tracking!
        if (proj.owner === Main.myPlayer) {
            const cur = cursorOf(proj, owner, 500);
            const want = Math.atan2(cur.Y - owner.MountedCenter.Y, cur.X - owner.MountedCenter.X);
            const curA = Number(proj.ai.get_Item(0)) || want;
            proj.ai.set_Item(0, wrapAngle(curA + wrapAngle(want - curA) * 0.22));
        }
        const p = this.centre(proj), a = proj.ai.get_Item(0);
        this.moveTo(proj, p.X, p.Y); proj.velocity = Vector2.new(0, 0);
        light(p.X, p.Y, 0.55, 0.68, 0.95);
        if (age > 92) proj.alpha = Math.min(255, proj.alpha + 22);
        if (proj.owner !== Main.myPlayer) return;
        for (const hi of hostileProjectiles(0)) {
            const q = Main.projectile[hi];
            if (!q || !q.active || !q.hostile || q.friendly) continue;
            const dx = q.Center.X - p.X, dy = q.Center.Y - p.Y;
            if (dx * dx + dy * dy < 54 * 54 && q.damage < 180) {
                // Reflect a counter-bolt straight back at the nearest foe!
                const target = nearestTo(p.X, p.Y, 640);
                const ra = target ? Math.atan2(target.Center.Y - p.Y, target.Center.X - p.X) : a;
                shootRaw(proj, 'WandSpell', p.X, p.Y, Math.cos(ra) * 14, Math.sin(ra) * 14,
                    Math.round(proj.damage * 1.45), 5, 0, Spell.ChainArc, 0);
                for (let k = 0; k < 6; k++) sparkle(q.Center.X, q.Center.Y, Color.new(200, 225, 255, 0), 1.1, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 18);
                sound(SoundID.Item10, q.Center.X, q.Center.Y, 0.65, 0.45, 0);
                q.Kill();
            }
        }
        strikeCircle(proj, p.X, p.Y, 44, proj.damage, proj.knockBack, shieldHits.get(proj.whoAmI), null, 18, true);
    }
    OnKill(proj) { shieldHits.delete(proj.whoAmI); }
    PreDraw(proj) {
        try {
            const ring = fxTexture('Ring'); if (!ring) return false;
            const p = this.centre(proj), a = proj.ai.get_Item(0), f = this.fade(proj), age = this.age(proj);
            const grow = easeOut(Math.min(1, age / 7), 2), sh = 0.8 + 0.2 * Math.sin(age * 0.35);
            drawGlow(p.X, p.Y, 54 * grow, glow(150, 185, 255, 0.28 * f));
            drawFX(ring, p.X, p.Y, glow(190, 220, 255, 0.88 * f * sh), a, ring.Width / 2, ring.Height / 2, 0.24 * grow, 0.86 * grow);
            drawFX(ring, p.X, p.Y, glow(255, 255, 255, 0.55 * f), a, ring.Width / 2, ring.Height / 2, 0.14 * grow, 0.76 * grow);
            drawFX(ring, p.X - Math.cos(a) * 10, p.Y - Math.sin(a) * 10, glow(160, 195, 255, 0.28 * f * sh), 0, ring.Width / 2, ring.Height / 2, 0.78 * grow, 0.78 * grow);
        } catch (_) { }
        return false;
    }
}
