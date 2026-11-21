import { StickProjectile, StickState } from './../../Sticks/StickProjectile.js';

// Wooden Stick: the basic, flexible starter staff.
export class WoodenStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 16;
    SwingSoundPitch = 0.1;
    BaseKnockback = 4;
    Bend = 1.0;          // wood flexes a lot
    WideScale = 1.15;
    HeavyScale = 1.25;

    // Wide / heavy swings kick up dirt and wood chips where they hit the ground
    OnGroundHit(proj, player, state, point) {
        if (state !== StickState.WideSwing && state !== StickState.HeavySwing) return;
        const n = state === StickState.HeavySwing ? 14 : 7;
        for (let i = 0; i < n; i++) this.dustAt(point.X, point.Y, i % 3 === 0 ? 7 : 0, Math.random() * 6 - 3, -Math.random() * 4 - 1, 1.1, false);
    }
}
