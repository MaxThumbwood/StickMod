// Original, bounded approximation of the reference's dark-blue flowing energy.
// Pure geometry keeps the effect deterministic and independent of frame rate.
const TAU = Math.PI * 2;
const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

export function abyssPhases(t) {
    const appear = ease((t - 0.4) / 1.6);
    const release = 1 - ease((t - 42.6) / 1.45);
    return {
        fan: appear * (1 - 0.55 * ease((t - 12) / 8)) * release,
        vortex: appear * ease((t - 10) / 8) * release,
        galaxy: ease((t - 23) / 4) * (1 - ease((t - 34) / 3)) * release,
    };
}

// Long, coherent curved bands fan away from the actual ruby orb. Motion is
// continuous at both ends so the point remains attached through staff animation.
export function abyssFanPoint(i, u, t, x, y, direction) {
    const angle = 0.35 + i * 0.50;
    const reach = 590 + 50 * (i % 3);
    const wave = Math.sin(t * 1.5 - u * 5 + i * 1.7) * 22 * Math.sin(Math.PI * u);
    return {
        x: x + direction * (-Math.cos(angle) * reach * u + wave * Math.sin(angle)),
        y: y + Math.sin(angle) * reach * 0.66 * u + wave * Math.cos(angle),
        width: (5 + 45 * Math.pow(u, 0.8)) * (0.88 + 0.12 * Math.sin(t * 1.3 + i)),
    };
}

// An elliptical, slowly rotating spiral: target stays centered instead of
// each strand collapsing into a short-lived particle.
export function abyssVortexPoint(i, u, t, x, y) {
    const theta = i * TAU / 3 + u * TAU * 1.10 - t * 0.32;
    const radius = 65 + 390 * u;
    const ripple = Math.sin(t * 1.3 - u * 7 + i) * 12 * u;
    return {
        x: x + Math.cos(theta) * (radius + ripple),
        y: y + Math.sin(theta) * radius * 0.34 - 60 * (1 - u),
        width: 12 + 36 * Math.sin(Math.PI * u) + 16 * u,
    };
}

// Project points from a twisting 3D guide into Terraria's 2D world. z is kept
// separately so callers can draw the far and near particles around the spell.
// The guide is never rendered as a filled ribbon.
export function abyssParticlePoint(kind, i, u, t, v, tipX, tipY, targetX, targetY, direction) {
    let x, y, z, width, twist, rx, rz, anchorX, anchorY;
    if (kind === 'fan') {
        const a = -2.70 + i * 0.67;
        const reach = 430 + 35 * (i % 3);
        const arc = Math.sin(Math.PI * u);
        // Sideways bend and traveling wave turn the fan from straight rays
        // into fluid curved streams while keeping both ends stable.
        const wave = Math.sin(t * 1.1 - u * 5.4 + i * 1.3);
        x = Math.cos(a) * reach * u + (58 * Math.sin(i * 1.4) + 34 * wave) * arc;
        z = 20 + Math.sin(a) * reach * u + 44 * Math.sin(t * 0.8 - u * 4.5 + i) * arc;
        y = 100 * u + (80 + 15 * (i % 3)) * arc + 18 * wave * arc;
        width = 3 + 17 * Math.pow(Math.sin(Math.PI * u * 0.90), 0.8);
        twist = 7.8 * u - 1.65 * t + i * 1.17;
        rx = Math.cos(a); rz = Math.sin(a);
        anchorX = tipX; anchorY = tipY;
    } else {
        const a = i * TAU / 3 + u * TAU * 1.04 - t * 0.36;
        const radius = 65 + 310 * u;
        x = Math.cos(a) * radius; z = Math.sin(a) * radius;
        y = 86 + 80 * (1 - u) + 18 * Math.sin(a * 2 + t * 0.5);
        width = 7 + 17 * Math.sin(Math.PI * u) + 5 * u;
        twist = u * 9.2 - t * 1.55 + i * 1.4;
        rx = Math.cos(a); rz = Math.sin(a);
        anchorX = targetX; anchorY = targetY;
    }
    const side = (1 - 2 * v) * width;
    x += rx * Math.sin(twist) * side;
    z += rz * Math.sin(twist) * side;
    y += Math.cos(twist) * side;
    const scale = 1180 / (1180 + z);
    return { x: anchorX + (kind === 'fan' ? direction : 1) * x * scale,
        y: anchorY - (y + (kind === 'fan' ? Math.abs(z - 20) : z) * 0.28) * scale, z };
}
