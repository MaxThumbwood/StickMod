// Player eye offset follows facing, gravity and whole-body rotation.
export function explosionEyePosition(x, y, width, height, facing, gravity, rotation) {
    const dir = facing < 0 ? -1 : 1;
    const grav = gravity < 0 ? -1 : 1;
    const cx = x + width * 0.5;
    const cy = y + height * 0.5;
    const dx = dir * 5;
    const dy = (12 - height * 0.5) * grav;
    const c = Math.cos(rotation || 0), s = Math.sin(rotation || 0);
    return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
}
