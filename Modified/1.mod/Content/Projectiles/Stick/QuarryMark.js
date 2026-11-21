import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Vector2 } = Modules;
const { Main } = Terraria;
const QUARRY_LIFE = 480;

// ---- Quarry (The True Shade Stick): the last enemy you hit is hunted ----
const quarry = new Map(); // player -> { npc, last, mark }
export function getQuarry(player) {
    const q = quarry.get(player.whoAmI);
    if (!q) return null;
    const n = Main.npc[q.npc];
    if (!n || !n.active || n.life <= 0 || Number(Main.GameUpdateCount) - q.last > QUARRY_LIFE) return null;
    return n;
}
export function setQuarry(source, player, npc) {
    const now = Number(Main.GameUpdateCount);
    let q = quarry.get(player.whoAmI);
    const same = q && q.npc === npc.whoAmI;
    if (!q) q = { npc: npc.whoAmI, last: now, mark: -1 };
    q.npc = npc.whoAmI; q.last = now;
    quarry.set(player.whoAmI, q);
    const m = q.mark >= 0 ? Main.projectile[q.mark] : null;
    const alive = m && m.active && m.type === ModProjectile.getTypeByName('QuarryMark') && Math.round(m.ai.get_Item(0)) === npc.whoAmI;
    if ((!same || !alive) && source.owner === Main.myPlayer) {
        if (m && m.active && m.type === ModProjectile.getTypeByName('QuarryMark')) m.Kill();
        try {
            q.mark = NewProjectile(source.GetProjectileSource_FromThis(), npc.Center, Vector2.new(0, 0),
                ModProjectile.getTypeByName('QuarryMark'), 0, 0, source.owner, npc.whoAmI, 0, 0, null);
        } catch (e) { }
    }
    return !same;
}

// The hunter's mark over the Quarry: a dark crescent with a green eye. ai0 = NPC.
export class QuarryMark extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 4;
        this.Projectile.friendly = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = QUARRY_LIFE + 30;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const npc = Main.npc[Math.round(new ProjAI(proj)[0])];
        const q = getQuarry(Main.player[proj.owner]);
        if (!npc || !npc.active || !q || q.whoAmI !== npc.whoAmI) { proj.Kill(); return; }
        proj.timeLeft = 30;
        proj.Center = Vector2.new(npc.Center.X, npc.position.Y - 22);
        proj.velocity = Vector2.new(0, 0);
    }

    PreDraw(proj, lightColor) {
        try {
            const age = new ProjAI(proj, true)[0];
            const cr = fxTexture('Crescent');
            const x = proj.Center.X, y = proj.Center.Y + Math.sin(age * 0.08) * 2;
            const k = Math.min(1, age / 10), s = 0.55 + 0.4 * Math.max(0, 1 - age / 10);
            if (cr) {
                // dark crescent (alpha blended), then its glowing rim
                drawFX(cr, x, y, Color.new(Math.round(25 * k), Math.round(5 * k), Math.round(40 * k), Math.round(210 * k)), -Math.PI / 2, cr.Width / 2, cr.Height / 2, s, s);
                drawFX(cr, x, y, glow(90, 230, 120, 0.45 * k), -Math.PI / 2, cr.Width / 2, cr.Height / 2, s * 1.08, s * 1.08);
            }
            const blink = (age % 150) < 6 ? 0.2 : 1;
            drawGlow(x, y + 2, 5 * s, glow(120, 255, 150, 0.9 * k * blink));
            drawGlow(x, y + 2, 2 * s, glow(240, 255, 240, k * blink));
        } catch (e) { }
        return false;
    }
}
