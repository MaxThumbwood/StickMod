import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickState, strikeNPC } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, sound, dust, light, buff, alive, strikeCircle } from './../../../Sticks/StickKit.js';
import { drawFX, fxTexture, glow, drawGlow, drawFlare, sparkle } from './../../../Sticks/StickFX.js';
import { keys, seg, smooth, easeOut, lerp, off, drawLine, drawBolt } from './../../../Sticks/StickMoves.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const V = { Stupefy: 0, Expelliarmus: 1 };
const Spell = { Stupefy: 0, Expelliarmus: 1, AvadaKedavra: 2 };
const SPELL_COL = [[255, 50, 40], [255, 110, 40], [60, 255, 90]];
const SPELL_DUST = [60, 6, 61];
const CAST = 0.55;   // heavy: the flick that releases the curse

// Elder Wand (Harry Potter). A knobbly grey elder-wood wand - short reach, but every move casts a spell.
//  Tap combo: "Stupefy!" (red stunning jet, Confused) - "Expelliarmus!" (scarlet disarming jet: huge
//        knockback and it destroys enemy projectiles it touches) - "Stupefy!".
//  Wide swing "Protego!": a shimmering shield charm in front of you that blocks enemy projectiles and
//        shoves enemies away.
//  During a long hold, Lumos lights the wand tip before release.
//  Heavy "Avada Kedavra!": the sign of the Deathly Hallows flashes behind you and a rush of green light
//        bursts from the wand - massive damage, and it instantly kills non-boss enemies under 25% life.
export class ElderWandStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 42;
    SwingSoundPitch = 0.55; SwingSoundVolume = 0.6;   // a light wand swish
    WideDPSMult = 1.0;       // Protego is mostly defence
    HeavyDPSMult = 2.2;
    BaseKnockback = 2;
    SizeScale = 0.72;        // a wand, not a staff
    Bend = 0;
    WideScale = 1; HeavyScale = 1;
    StabTime = 14; SwingTime = 16; WideTime = 24; HeavyTime = 48;
    StabRecovery = 7; SwingRecovery = 8; WideRecovery = 14; HeavyRecovery = 14;
    SmearK = 0.25;
    CutsTiles = false; LungeSpeed = 0;

    SetDefaults() {
        super.SetDefaults();
        this.Projectile.melee = false;
        this.Projectile.magic = true;
    }
    // Each cast must begin with a new item use and mana payment.
    canBufferTap(player) { return false; }
    canTwirl(player) { return false; }
    CanDamage(proj) { return false; }
    AI(proj) { super.AI(proj); proj.friendly = false; }
    chargePose(proj, player, aim, pull) {
        super.chargePose(proj, player, aim, pull);
        if (pull > 0.45) {
            const p = this.wandTip(proj);
            light(p.X, p.Y, pull, pull, 0.85 * pull);
        }
    }
    Colors = [[200, 190, 170], [240, 235, 220], [255, 255, 255]];
    Moves = [{ s: StickState.Stab, v: V.Stupefy }, { s: StickState.Swing, v: V.Expelliarmus }, { s: StickState.Stab, v: V.Stupefy }];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;

    wandTip(proj) { return this.tipPos(proj, 0.5); }

    attackPose(proj, player, state, t, aim, dir) {
        if (state === StickState.Stab) {
            // a sharp wand jab toward the target
            const d = keys(t, [[0, -8], [0.35, 10], [0.6, 9], [1, 0]], (x) => easeOut(x, 2));
            return { a: aim + dir * keys(t, [[0, -0.3], [0.35, 0], [1, 0]]), d, s: 1 };
        }
        if (state === StickState.Swing) {
            // Expelliarmus: a quick slash-and-point
            const k = keys(t, [[0, -1.5], [0.4, 0.15], [0.7, 0], [1, 0]], (x) => easeOut(x, 2.5));
            return { a: off(aim, dir, k), d: lerp(-2, 6, seg(t, 0, 0.4)), s: 1 };
        }
        if (state === StickState.WideSwing) {
            // Protego: wand swept up in front of you and held
            const k = keys(t, [[0, 0.9], [0.35, -0.5], [1, -0.45]]);
            return { a: off(aim, dir, k), d: 4, s: 1 };
        }
        if (state === StickState.HeavySwing) {
            // wand drawn far back over the shoulder... then flicked at the target
            if (t < CAST - 0.08) { const u = smooth(seg(t, 0, 0.3)); return { a: lerp(off(aim, dir, 0), off(-Math.PI / 2, -dir, 0.9), u), d: -2, s: 1 }; }
            const u = easeOut(seg(t, CAST - 0.08, CAST), 3);
            return { a: lerp(off(-Math.PI / 2, -dir, 0.9), aim, u), d: lerp(-2, 10, u), s: 1 };
        }
        return null;
    }
    ghostTrail(proj, state) { return false; }
    staffHits(proj, state) { return false; }

    OnMoveStart(proj, player, state, v) {
        const c = player.Center;
        if (state === StickState.HeavySwing) sound(SoundID.Item103, c.X, c.Y, 0.6, -0.4, 0);
    }

    Signature(proj, player, state, t, prevT) {
        const p = this.wandTip(proj), aim = this.aimOf(proj), v = this.variant();
        const cast = (mode, speed, k, kb) => this.shoot(proj, 'WandSpell', p.X, p.Y, Math.cos(aim) * speed, Math.sin(aim) * speed, this.shareDamage(proj, state, k), kb, 0, mode, 0);
        if (state === StickState.Stab && this.crossed(prevT, t, 0.35) && this.once(proj, 'cast')) {
            cast(Spell.Stupefy, 9, 0.7, 3); sound(SoundID.Item8, p.X, p.Y, 0.8, 0.3, 0);
        }
        if (state === StickState.Swing && v === V.Expelliarmus && this.crossed(prevT, t, 0.4) && this.once(proj, 'cast')) {
            cast(Spell.Expelliarmus, 11, 0.7, 13); sound(SoundID.Item8, p.X, p.Y, 1, -0.1, 0);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.3) && this.once(proj, 'protego')) {
            this.shoot(proj, 'ProtegoShield', player.Center.X, player.Center.Y, 0, 0, this.shareDamage(proj, state, 0.45), 9, aim, 0, 0);
            sound(SoundID.Item29, p.X, p.Y, 0.7, -0.2, 0);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, CAST) && this.once(proj, 'avada')) {
            cast(Spell.AvadaKedavra, 13, 1.0, 6);
            sound(SoundID.Item117, p.X, p.Y, 1, -0.4, 0);
            sound(SoundID.Item125, p.X, p.Y, 0.6, -0.3, 0);
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const p = this.wandTip(proj);
        if (state === StickState.HeavySwing && t < CAST) {
            // green light gathering at the tip
            light(p.X, p.Y, 0.15, 0.8 * t / CAST, 0.25);
            if (Rand.Next(0, 2) === 0) { const a = Rand.NextFloat(0, 6.283), r = Rand.NextFloat(12, 30); dust(p.X + Math.cos(a) * r, p.Y + Math.sin(a) * r, 61, -Math.cos(a) * 2, -Math.sin(a) * 2, 1); }
        }
    }

    // Lumos
    OnSpinTick(proj, player, ticks) {
        const p = this.wandTip(proj);
        light(p.X, p.Y, 1.3, 1.3, 1.2);
        if (ticks === 1) sound(SoundID.Item4, p.X, p.Y, 0.4, 0.6, 0);
    }
    spinSound(player) { }

    drawBehind(proj, player, state, lightColor) {
        if (state !== StickState.HeavySwing) return;
        const t = this.progress(proj);
        const k = Math.min(smooth(seg(t, 0.05, 0.3)), 1 - smooth(seg(t, CAST, CAST + 0.25)));
        if (k <= 0.01) return;
        // the sign of the Deathly Hallows: the cloak (triangle), the stone (circle), the wand (line)
        const c = player.MountedCenter, cx = c.X, cy = c.Y - 6, R = 46;
        const top = { X: cx, Y: cy - R }, l = { X: cx - R * 0.87, Y: cy + R * 0.5 }, r = { X: cx + R * 0.87, Y: cy + R * 0.5 };
        const col = glow(235, 230, 200, 0.55 * k), w = 0.22;
        drawLine(top.X, top.Y, l.X, l.Y, col, w); drawLine(l.X, l.Y, r.X, r.Y, col, w); drawLine(r.X, r.Y, top.X, top.Y, col, w);
        drawLine(top.X, top.Y, cx, cy + R * 0.5, col, w);
        const ring = fxTexture('Ring');
        if (ring) { const s = (R * 0.5 * 2 + 6) / ring.Width; drawFX(ring, cx, cy + R * 0.5 - R * 0.5 + R * 0.0, col, 0, ring.Width / 2, ring.Height / 2, s, s); }
        drawGlow(cx, cy, R * 1.3, glow(80, 255, 120, 0.12 * k));
    }
    drawFront(proj, player, state, lightColor) {
        const p = this.wandTip(proj);
        if (state === StickState.Spin) {
            const f = 1 + Math.sin(Number(Main.GameUpdateCount) * 0.3) * 0.1;
            drawGlow(p.X, p.Y, 26 * f, glow(255, 255, 240, 0.6));
            drawFlare(p.X, p.Y, 0.8 * f, glow(255, 255, 255, 0.8), 0);
        } else if (state === StickState.HeavySwing && this.progress(proj) < CAST + 0.05) {
            const k = smooth(seg(this.progress(proj), 0.1, CAST));
            drawGlow(p.X, p.Y, 6 + 18 * k, glow(60, 255, 90, 0.7 * k));
        }
    }
}

// Spell jets. ai1 = spell (0 Stupefy, 1 Expelliarmus, 2 Avada Kedavra). Drawn as a jet of coloured light
// with a bright head and crackling streaks, like the duels in the films.
const trails = new Map();
const shieldHits = new Map();
export class WandSpell extends KitProj {
    SetDefaults() { super.SetDefaults(); this.Projectile.melee = false; this.Projectile.magic = true; }
    Size = 12; Pierce = 1; Life = 70; Tiles = true; Cooldown = -1; Updates = 2;
    Init(proj, mode) { proj.penetrate = mode === Spell.Expelliarmus ? 3 : 1; trails.set(proj.whoAmI, []); }
    Tick(proj, age, mode) {
        const t = trails.get(proj.whoAmI) ?? []; trails.set(proj.whoAmI, t);
        t.push({ X: proj.Center.X, Y: proj.Center.Y }); if (t.length > 16) t.shift();
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        const c = SPELL_COL[mode] ?? SPELL_COL[0];
        light(proj.Center.X, proj.Center.Y, c[0] / 255, c[1] / 255, c[2] / 255);
        if (Main.netMode !== 2 && age % 3 === 0) dust(proj.Center.X, proj.Center.Y, SPELL_DUST[mode] ?? 60, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.9);
        if (mode === Spell.Expelliarmus && proj.owner === Main.myPlayer) {
            // disarm: blasts enemy projectiles out of the air
            for (let i = 0; i < Main.maxProjectiles; i++) {
                const q = Main.projectile[i];
                if (!q || !q.active || !q.hostile || q.friendly) continue;
                if (Math.abs(q.Center.X - proj.Center.X) < 24 + q.width / 2 && Math.abs(q.Center.Y - proj.Center.Y) < 24 + q.height / 2) {
                    for (let k = 0; k < 5; k++) dust(q.Center.X, q.Center.Y, 6, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1);
                    q.Kill();
                }
            }
        }
    }
    OnHitNPC(proj, npc) {
        const mode = this.mode(proj);
        if (mode === Spell.Stupefy) buff(npc, BuffID.Confused, 120);
        for (let i = 0; i < 8; i++) dust(npc.Center.X, npc.Center.Y, SPELL_DUST[mode] ?? 60, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.2);
        if (mode === Spell.AvadaKedavra && proj.owner === Main.myPlayer && alive(npc) && !npc.boss && npc.life < npc.lifeMax * 0.25) {
            // the killing curse
            try { strikeNPC(Main.player[proj.owner], npc, npc.life * 4 + npc.defense * 2 + 50, 0, npc.Center.X >= proj.Center.X ? 1 : -1, false); } catch (e) { }
            for (let i = 0; i < 20; i++) dust(npc.Center.X, npc.Center.Y, 61, Rand.NextFloat(-6, 6), Rand.NextFloat(-6, 6), 1.5);
        }
    }
    OnKill(proj) {
        const mode = this.mode(proj);
        for (let i = 0; i < 10; i++) dust(proj.Center.X, proj.Center.Y, SPELL_DUST[mode] ?? 60, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
        trails.delete(proj.whoAmI);
    }
    PreDraw(proj, lightColor) {
        try {
            const body = fxTexture('BeamBody'), t = trails.get(proj.whoAmI);
            if (!body || !t || t.length < 2) return false;
            const mode = this.mode(proj), [r, g, b] = SPELL_COL[mode] ?? SPELL_COL[0];
            const big = mode === Spell.AvadaKedavra ? 1.5 : 1;
            const n = t.length;
            for (let i = 1; i < n; i++) {
                const A = t[i - 1], B = t[i], f = i / (n - 1);
                const len = Math.hypot(B.X - A.X, B.Y - A.Y); if (len < 0.5) continue;
                const rot = Math.atan2(B.Y - A.Y, B.X - A.X);
                drawFX(body, A.X, A.Y, glow(r, g, b, 0.55 * f), rot, 0, body.Height / 2, (len + 1) / body.Width, 0.9 * big * (0.4 + 0.6 * f));
                drawFX(body, A.X, A.Y, glow(255, 255, 255, 0.5 * f), rot, 0, body.Height / 2, (len + 1) / body.Width, 0.25 * big * (0.4 + 0.6 * f));
            }
            const h = t[n - 1], tail = t[0], seed = Math.floor(Number(Main.GameUpdateCount) / 2);
            // crackling streaks around the jet
            drawBolt(tail.X, tail.Y, h.X, h.Y, glow(r, g, b, 0.7), 0.18 * big, 5, 7 * big, seed);
            if (mode === Spell.AvadaKedavra) drawBolt(tail.X, tail.Y, h.X, h.Y, glow(180, 255, 190, 0.6), 0.14, 6, 10, seed + 7);
            drawGlow(h.X, h.Y, 16 * big, glow(r, g, b, 0.8));
            drawFlare(h.X, h.Y, 0.7 * big, glow(255, 255, 255, 0.8), proj.rotation);
        } catch (e) { }
        return false;
    }
}

// Protego: a shield charm in front of the caster. ai0 = facing angle.
export class ProtegoShield extends KitProj {
    SetDefaults() { super.SetDefaults(); this.Projectile.melee = false; this.Projectile.magic = true; }
    Size = 20; Life = 70; Friendly = false;
    Init(proj) { shieldHits.set(proj.whoAmI, new Map()); }
    centre(proj) { const c = this.owner(proj).MountedCenter, a = proj.ai.get_Item(0); return { X: c.X + Math.cos(a) * 34, Y: c.Y + Math.sin(a) * 34 }; }
    Tick(proj, age) {
        const p = this.centre(proj), a = proj.ai.get_Item(0);
        this.moveTo(proj, p.X, p.Y); proj.velocity = Vector2.new(0, 0);
        light(p.X, p.Y, 0.5, 0.6, 0.9);
        if (age > 58) proj.alpha = Math.min(255, proj.alpha + 22);
        if (proj.owner !== Main.myPlayer) return;
        // blocks enemy projectiles
        for (let i = 0; i < Main.maxProjectiles; i++) {
            const q = Main.projectile[i];
            if (!q || !q.active || !q.hostile || q.friendly) continue;
            const dx = q.Center.X - p.X, dy = q.Center.Y - p.Y;
            if (dx * dx + dy * dy < 46 * 46) {
                for (let k = 0; k < 6; k++) sparkle(q.Center.X, q.Center.Y, Color.new(200, 220, 255, 0), 1, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 20);
                sound(SoundID.Item10, q.Center.X, q.Center.Y, 0.6, 0.4, 0);
                q.Kill();
            }
        }
        strikeCircle(proj, p.X, p.Y, 40, proj.damage, proj.knockBack, shieldHits.get(proj.whoAmI), null, 20);
    }
    OnKill(proj) { shieldHits.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const ring = fxTexture('Ring'); if (!ring) return false;
            const p = this.centre(proj), a = proj.ai.get_Item(0), f = this.fade(proj), age = this.age(proj);
            const grow = easeOut(Math.min(1, age / 8), 2), sh = 0.8 + 0.2 * Math.sin(age * 0.35);
            // a shimmering pane of light, seen edge-on as a tall thin oval, plus a faint full bubble
            drawGlow(p.X, p.Y, 50 * grow, glow(150, 180, 255, 0.25 * f));
            drawFX(ring, p.X, p.Y, glow(190, 215, 255, 0.85 * f * sh), a, ring.Width / 2, ring.Height / 2, 0.22 * grow, 0.8 * grow);
            drawFX(ring, p.X, p.Y, glow(255, 255, 255, 0.5 * f), a, ring.Width / 2, ring.Height / 2, 0.12 * grow, 0.72 * grow);
            drawFX(ring, p.X - Math.cos(a) * 10, p.Y - Math.sin(a) * 10, glow(160, 190, 255, 0.25 * f * sh), 0, ring.Width / 2, ring.Height / 2, 0.75 * grow, 0.75 * grow);
        } catch (e) { }
        return false;
    }
}
