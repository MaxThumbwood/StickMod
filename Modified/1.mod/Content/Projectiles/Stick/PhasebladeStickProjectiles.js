import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { NewProjectileRaw } from './../../Sticks/StickProjectile.js';
import { LightsaberStickProjectile } from './LightsaberStickProjectile.js';
import { Gem } from './PhasebladeThrown.js';

const { Main } = Terraria;
const { Vector2 } = Modules;

// Phaseblade Sticks (turn 29) - they replace the old gem sticks. Same taps and lightning wide swing as the
// (blue / Sapphire) Lightsaber Stick; only the thrown heavy changes (see PhasebladeThrown.js).
export class AmethystStickProjectile extends LightsaberStickProjectile {
    Glow = [0.7, 0.3, 1.1]; BladeDust = 62;
    LightningColor = Gem.Amethyst;
    heavyKind(player) { return Gem.Amethyst; }
}
export class TopazStickProjectile extends LightsaberStickProjectile {
    Glow = [1.1, 0.85, 0.2]; BladeDust = 64;
    LightningColor = Gem.Topaz;
    heavyKind(player) { return Gem.Topaz; }
}
export class EmeraldStickProjectile extends LightsaberStickProjectile {
    Glow = [0.3, 1.1, 0.4]; BladeDust = 61;
    LightningColor = Gem.Emerald;
    heavyKind(player) { return Gem.Emerald; }
}
export class RubyStickProjectile extends LightsaberStickProjectile {
    Glow = [1.2, 0.25, 0.25]; BladeDust = 60;
    LightningColor = Gem.Ruby;
    heavyKind(player) { return Gem.Ruby; }
}
export class AmberStickProjectile extends LightsaberStickProjectile {
    Glow = [1.1, 0.55, 0.15]; BladeDust = 158;
    LightningColor = Gem.Amber;
    heavyKind(player) { return Gem.Amber; }
}
export class DiamondStickProjectile extends LightsaberStickProjectile {
    Glow = [1.0, 1.0, 1.1]; BladeDust = 63;
    LightningColor = Gem.Diamond;
    heavyKind(player) { return Gem.Diamond; }
}

// Prismatic Phaseblade Stick - all seven in one: stronger, rainbow triple-lightning fan, and every throw uses the next gem's trick.
const prismNext = new Map();   // player -> next gem
const ORDER = [Gem.Amethyst, Gem.Topaz, Gem.Sapphire, Gem.Emerald, Gem.Ruby, Gem.Amber, Gem.Diamond];
const PRISM_DUST = [62, 64, 59, 61, 60, 158, 63];
const PRISM_GLOW = [[0.7, 0.3, 1.1], [1.1, 0.85, 0.2], [0.25, 0.55, 1.2], [0.3, 1.1, 0.4], [1.2, 0.25, 0.25], [1.1, 0.55, 0.15], [1.0, 1.0, 1.1]];
export class PrismaticStickProjectile extends LightsaberStickProjectile {
    TapDPS = 84;
    SizeScale = 1.2;
    Glow = [0.9, 0.9, 1.0];
    LightningColor = 7;   // rainbow
    hue() { return Math.floor(Number(Main.GameUpdateCount) / 6) % PRISM_GLOW.length; }
    bladeDust() { return PRISM_DUST[this.hue()]; }
    glowColor() { return PRISM_GLOW[this.hue()]; }
    shootLightning(proj, player) {
        const aim = proj.ai.get_Item(2);
        const c = player.MountedCenter;
        const dmg = Math.max(1, Math.round(proj.damage * 0.62));
        const type = ModProjectile.getTypeByName('SaberLightning');
        for (const offA of [-0.22, 0, 0.22]) {
            const a = aim + offA;
            NewProjectileRaw(
                proj.GetProjectileSource_FromThis(),
                Vector2.new(c.X + Math.cos(a) * 20, c.Y + Math.sin(a) * 20),
                Vector2.new(Math.cos(a) * 10, Math.sin(a) * 10),
                type, dmg, 2.5, proj.owner, a, 1 + this.LightningColor, 0, null
            );
        }
    }
    heavyKind(player) {
        const i = prismNext.get(player.whoAmI) ?? 0;
        prismNext.set(player.whoAmI, (i + 1) % ORDER.length);
        return ORDER[i];
    }
}

export const PHASEBLADE_STICK_PROJECTILES = [
    AmethystStickProjectile, TopazStickProjectile, EmeraldStickProjectile, RubyStickProjectile,
    AmberStickProjectile, DiamondStickProjectile, PrismaticStickProjectile,
];
