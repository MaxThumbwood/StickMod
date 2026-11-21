import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, glow, sparkle } from './../../Sticks/StickFX.js';
const { Color } = Modules;
// Hostile counterparts of the Moon Stick's small and charged MoonCrescent.
export class MoonBossStar extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 26; p.friendly = false; p.hostile = true;
        p.penetrate = 3; p.timeLeft = 50; p.aiStyle = 0; p.tileCollide = true; p.ignoreWater = true;
    }
    AI(p) {
        const small = p.ai.get_Item(0) === 1, size = small ? 16 : 26;
        if (p.width !== size || p.height !== size) { const c = p.Center; p.width = p.height = size; p.Center = c; }
        if (small) p.penetrate = 1;
        p.rotation = Math.atan2(p.velocity.Y, p.velocity.X);
        if (p.timeLeft % 2 === 0) sparkle(p.Center.X-p.velocity.X,p.Center.Y-p.velocity.Y,Color.new(255,150,210,0),0.7,0,0,20);
    }
    PreDraw(p) {
        try {
            const t=fxTexture('Crescent'); if (!t) return true;
            const x=p.Center.X,y=p.Center.Y,small=p.ai.get_Item(0)===1, f=Math.min(1,p.timeLeft/10),pulse=(small?.62:1)*(1+Math.sin((50-p.timeLeft)*.5)*.08);
            for(let i=3;i>=1;i--)drawFX(t,x-p.velocity.X*i*.7,y-p.velocity.Y*i*.7,glow(255,140,200,.18*f*(4-i)),p.rotation,t.Width/2,t.Height/2,.75*pulse,.75*pulse);
            drawGlow(x,y,small?16:26,glow(255,140,200,.4*f));
            drawFX(t,x,y,glow(255,220,110,f),p.rotation,t.Width/2,t.Height/2,.7*pulse,.7*pulse);
            drawFX(t,x,y,glow(255,250,230,.6*f),p.rotation,t.Width/2,t.Height/2,.5*pulse,.5*pulse);
            return false;
        } catch(e) { return true; }
    }
}
