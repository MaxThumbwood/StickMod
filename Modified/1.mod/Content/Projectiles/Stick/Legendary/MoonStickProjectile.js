import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickState } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, sound, dust, light, buff, strikeLine } from './../../../Sticks/StickKit.js';
import { drawFX, fxTexture, glow, drawGlow, drawFlare, sparkle } from './../../../Sticks/StickFX.js';
import { keys, seg, smooth, easeOut, easeIn, lerp, off } from './../../../Sticks/StickMoves.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const PINK = [255, 140, 200], GOLD = [255, 215, 90], WHITE = [255, 245, 250];
const RAISE = 0.42, POINT = 0.52;
const pinkC = (a = 0) => Color.new(255, 150, 210, a);

// Moon Stick: a magic casting wand, not a contact-damage melee weapon.
// Tap for a small crescent; hold and release for a larger crescent;
// hold longer and release for Moon Healing Escalation.
export class MoonStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 30;
    SwingSoundPitch = 0.35; SwingSoundVolume = 0.8;
    WideDPSMult = 1.3;
    HeavyDPSMult = 1.8;
    BaseKnockback = 3.5;
    SizeScale = 1.0;
    Bend = 0.15;
    StabTime = 13; SwingTime = 16; WideTime = 24; HeavyTime = 70;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 12;
    SmearK = 0.5;
    Colors = [PINK, GOLD, WHITE];
    CutsTiles = false;
    LungeSpeed = 0;

    SetDefaults() {
        super.SetDefaults();
        this.Projectile.melee = false;
        this.Projectile.magic = true;
    }
    // Buffering would cast another spell without a new item use/mana payment.
    attackSound(proj, player, state) { } // OnMoveStart supplies the magic sounds
    canBufferTap(player) { return false; }
    canTwirl(player) { return false; }
    CanDamage(proj) { return false; }
    AI(proj) { super.AI(proj); proj.friendly = false; }
    chargePose(proj, player, aim, pull) { this.place(proj, player, aim - player.direction * 0.18 * pull, -4, 1); }

    crystal(proj) { return this.tipPos(proj, 0.42); }

    attackPose(proj, player, state, t, aim, dir) {
        if (state !== StickState.HeavySwing) {
            const cast = Math.sin(Math.PI * Math.min(1, t));
            return { a: aim - dir * 0.12 * (1 - cast), d: -3 + cast * 5, s: 1 };
        }
        if (t < RAISE) {
            // raised high over the head, a little wobble as the crescent charges
            const u = smooth(seg(t, 0, 0.25));
            const up = -Math.PI / 2 + Math.sin(t * 40) * 0.04 * u;
            return { a: lerp(off(aim, dir, 0.6), up, u), d: lerp(-4, 4, u), s: 1.05 };
        }
        const u = easeOut(seg(t, RAISE, POINT), 2.5);
        return { a: lerp(-Math.PI / 2, aim, u), d: lerp(4, 0, u), s: 1.05 };
    }
    armPose(proj, player) {
        const st = this.stateOf(proj), t = this.progress(proj), d = player.direction;
        if (st === StickState.HeavySwing && t > 0.12 && t < RAISE) return { front: -d * Math.PI * 0.95, back: d * Math.PI * 0.8 };
        return null;
    }
    staffHits(proj, state) { return false; }
    ghostTrail(proj, state) { return state === StickState.WideSwing; }

    OnMoveStart(proj, player, state, v) {
        const c = player.Center;
        if (state === StickState.Stab || state === StickState.Swing) sound(SoundID.Item9, c.X, c.Y, 0.35, 0.5, 0.1);
        if (state === StickState.WideSwing) sound(SoundID.Item8, c.X, c.Y, 0.8, 0.3, 0);
        if (state === StickState.HeavySwing) sound(SoundID.Item29, c.X, c.Y, 0.7, 0.4, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const p = this.crystal(proj);
        light(p.X, p.Y, 0.6, 0.35, 0.5);
        if (state !== StickState.HeavySwing && Rand.Next(0, 3) === 0) sparkle(p.X, p.Y, pinkC(), 0.7, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 24);
        if (state === StickState.HeavySwing && t < RAISE) {
            // moonlight gathers on the crescent
            if (Rand.Next(0, 2) === 0) {
                const a = Rand.NextFloat(0, Math.PI * 2), r = Rand.NextFloat(30, 60);
                dust(p.X + Math.cos(a) * r, p.Y + Math.sin(a) * r, 204, -Math.cos(a) * 3, -Math.sin(a) * 3, 1.1);
            }
            light(p.X, p.Y, 1.0, 0.8, 0.9);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, RAISE - 0.04)) {
            sound(SoundID.Item4, p.X, p.Y, 0.8, 0.4, 0);
            for (let i = 0; i < 6; i++) sparkle(p.X, p.Y, Color.new(255, 230, 120, 0), 1.3, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 30);
        }
    }

    Signature(proj, player, state, t, prevT) {
        const p = this.crystal(proj), aim = this.aimOf(proj);
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prevT, t, 0.35) && this.once(proj, 'tapMoon')) {
            this.shoot(proj, 'MoonCrescent', p.X, p.Y, Math.cos(aim) * 11, Math.sin(aim) * 11, this.shareDamage(proj, state, 1.0), 2, 1, 0, 0);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.45) && this.once(proj, 'moon')) {
            this.shoot(proj, 'MoonCrescent', p.X, p.Y, Math.cos(aim) * 12, Math.sin(aim) * 12, this.shareDamage(proj, state, 0.8), 3, 0, 0, 0);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, POINT) && this.once(proj, 'beam')) {
            this.shoot(proj, 'MoonHealingBeam', p.X, p.Y, 0, 0, this.shareDamage(proj, state, 0.32), 1, aim, proj.whoAmI, 0);
            sound(SoundID.Item72, p.X, p.Y, 1, 0.2, 0);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const p = this.crystal(proj);
        light(p.X, p.Y, 0.7, 0.45, 0.6);
        if (ticks % 3 === 0) sparkle(p.X, p.Y, ticks % 6 === 0 ? pinkC() : Color.new(255, 225, 120, 0), 0.9, 0, -0.5, 30);
    }
    SignatureHit(proj, player, state, npc, point) {
        for (let i = 0; i < 3; i++) sparkle(point.X, point.Y, pinkC(), 1, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 26);
    }
    drawFront(proj, player, state, lightColor) {
        // the crystal glows; brightest while charging the Escalation
        const p = this.crystal(proj), t = this.progress(proj);
        const charge = state === StickState.HeavySwing && t < POINT ? smooth(seg(t, 0, RAISE)) : 0;
        drawGlow(p.X, p.Y, 8 + 26 * charge, glow(255, 150, 200, 0.35 + 0.4 * charge));
        if (charge > 0.2) drawFlare(p.X, p.Y, 0.6 + charge, glow(255, 240, 200, charge), Number(Main.GameUpdateCount) * 0.05);
    }
}

// Golden crescent: ai0=1 is a smaller tap spell; ai0=0 is the charged spell.
export class MoonCrescent extends KitProj {
    Size = 26; Pierce = 3; Life = 50; Cooldown = -1; Tiles = true;
    SetDefaults() { super.SetDefaults(); this.Projectile.melee = false; this.Projectile.magic = true; }
    Init(proj) {
        if (proj.ai.get_Item(0) === 1) { this.resize(proj, 16); proj.penetrate = 1; }
    }
    Tick(proj, age) {
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        light(proj.Center.X, proj.Center.Y, 0.8, 0.65, 0.3);
        if (age % 2 === 0) sparkle(proj.Center.X - proj.velocity.X, proj.Center.Y - proj.velocity.Y, age % 4 ? pinkC() : Color.new(255, 225, 120, 0), 0.7, 0, 0, 20);
        if (age > 40) proj.alpha = Math.min(255, proj.alpha + 25);
    }
    OnHitNPC(proj, npc) { for (let i = 0; i < 4; i++) dust(npc.Center.X, npc.Center.Y, 204, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1); }
    OnKill(proj) { for (let i = 0; i < 6; i++) sparkle(proj.Center.X, proj.Center.Y, pinkC(), 1, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 24); }
    PreDraw(proj, lightColor) {
        try {
            const t = fxTexture('Crescent'); if (!t) return true;
            const x = proj.Center.X, y = proj.Center.Y, f = this.fade(proj), pulse = (proj.ai.get_Item(0) === 1 ? 0.62 : 1) * (1 + Math.sin(this.age(proj) * 0.5) * 0.08);
            // the crescent faces forward (horns trailing), with a pink halo and an afterimage
            for (let i = 3; i >= 1; i--) drawFX(t, x - proj.velocity.X * i * 0.7, y - proj.velocity.Y * i * 0.7, glow(255, 140, 200, 0.18 * f * (4 - i)), proj.rotation, t.Width / 2, t.Height / 2, 0.75 * pulse, 0.75 * pulse);
            drawGlow(x, y, proj.ai.get_Item(0) === 1 ? 16 : 26, glow(255, 140, 200, 0.4 * f));
            drawFX(t, x, y, glow(255, 220, 110, f), proj.rotation, t.Width / 2, t.Height / 2, 0.7 * pulse, 0.7 * pulse);
            drawFX(t, x, y, glow(255, 250, 230, 0.6 * f), proj.rotation, t.Width / 2, t.Height / 2, 0.5 * pulse, 0.5 * pulse);
        } catch (e) { return true; }
        return false;
    }
}

// Moon Healing Escalation: a beam of moonlight from the pointed wand (ai0 = angle).
// Hits every 10 ticks, confuses, heals the owner 2 HP per hit (max 14 per beam).
const BEAM_LEN = 560, BEAM_LIFE = 54;
const beamHits = new Map(), healed = new Map();
export class MoonHealingBeam extends KitProj {
    Size = 10; Life = BEAM_LIFE; Friendly = false;
    SetDefaults() { super.SetDefaults(); this.Projectile.melee = false; this.Projectile.magic = true; }
    origin(proj) {
        // follows the owner: the beam pours from where the pointed wand's crystal is
        const c = this.owner(proj).MountedCenter, a = proj.ai.get_Item(0);
        return { X: c.X + Math.cos(a) * 52, Y: c.Y + Math.sin(a) * 52 };
    }
    len(proj) { return BEAM_LEN * easeOut(Math.min(1, this.age(proj) / 8), 2); }
    Init(proj) { beamHits.set(proj.whoAmI, new Map()); healed.set(proj.whoAmI, 0); }
    Tick(proj, age) {
        const o = this.origin(proj), a = proj.ai.get_Item(0), L = this.len(proj);
        this.moveTo(proj, o.X, o.Y);
        proj.velocity = Vector2.new(0, 0);
        const ex = o.X + Math.cos(a) * L, ey = o.Y + Math.sin(a) * L;
        for (let i = 0; i < 5; i++) { const f = i / 4; light(o.X + (ex - o.X) * f, o.Y + (ey - o.Y) * f, 0.9, 0.7, 0.85); }
        if (Main.netMode !== 2 && age % 2 === 0) {
            const f = Rand.NextFloat(0, 1), w = Rand.NextFloat(-16, 16);
            sparkle(o.X + (ex - o.X) * f - Math.sin(a) * w, o.Y + (ey - o.Y) * f + Math.cos(a) * w, Rand.Next(0, 2) ? pinkC() : Color.new(255, 230, 140, 0), 1, Math.cos(a) * 3, Math.sin(a) * 3, 26);
        }
        if (age > BEAM_LIFE - 10) proj.alpha = Math.min(255, proj.alpha + 26);
        if (proj.owner !== Main.myPlayer || age < 4) return;
        const player = this.owner(proj);
        strikeLine(proj, [{ X: o.X, Y: o.Y }, { X: ex, Y: ey }], 22, proj.damage, 1.5, beamHits.get(proj.whoAmI), (npc) => {
            buff(npc, BuffID.Confused, 90);
            const h = healed.get(proj.whoAmI) ?? 0;
            if (h < 14) {
                const n = Math.min(2, 14 - h);
                healed.set(proj.whoAmI, h + n);
                player.statLife = Math.min(player.statLifeMax2, player.statLife + n);
                try { player.HealEffect(n, true); } catch (e) { }
            }
            for (let i = 0; i < 3; i++) sparkle(npc.Center.X, npc.Center.Y, pinkC(), 1.2, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 30);
        }, 10);
    }
    OnKill(proj) { beamHits.delete(proj.whoAmI); healed.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const body = fxTexture('BeamBody'), ring = fxTexture('Ring'), cres = fxTexture('Crescent');
            if (!body) return false;
            const o = this.origin(proj), a = proj.ai.get_Item(0), L = this.len(proj), f = this.fade(proj), age = this.age(proj);
            const breathe = 1 + Math.sin(age * 0.6) * 0.1;
            // soft pink outer beam, lighter middle, white core
            drawFX(body, o.X, o.Y, glow(255, 120, 190, 0.55 * f), a, 0, body.Height / 2, L / body.Width, 1.9 * breathe);
            drawFX(body, o.X, o.Y, glow(255, 200, 230, 0.6 * f), a, 0, body.Height / 2, L / body.Width, 1.0 * breathe);
            drawFX(body, o.X, o.Y, glow(255, 255, 255, 0.8 * f), a, 0, body.Height / 2, L / body.Width, 0.35);
            const ux = Math.cos(a), uy = Math.sin(a);
            // rings of light rushing outward along the beam (seen side-on)
            if (ring) for (let i = 0; i < 6; i++) {
                const d = ((age * 9 + i * L / 6) % L);
                const s = 0.18 + 0.25 * (d / L);
                drawFX(ring, o.X + ux * d, o.Y + uy * d, glow(255, 170, 215, 0.55 * f * (1 - d / L * 0.5)), a, ring.Width / 2, ring.Height / 2, s * 0.25, s * breathe);
            }
            // golden crescents spiralling out with the light
            if (cres) for (let i = 0; i < 4; i++) {
                const d = ((age * 6 + i * L / 4) % L), sw = Math.sin(age * 0.25 + i * 1.6) * 18;
                drawFX(cres, o.X + ux * d - uy * sw, o.Y + uy * d + ux * sw, glow(255, 220, 110, 0.75 * f), a + age * 0.1 + i, cres.Width / 2, cres.Height / 2, 0.35, 0.35);
            }
            drawGlow(o.X, o.Y, 34 * breathe, glow(255, 200, 230, 0.7 * f));
            drawFlare(o.X, o.Y, 1.4, glow(255, 255, 255, 0.8 * f), age * 0.08);
        } catch (e) { }
        return false;
    }
}
