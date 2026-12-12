// Return short-lived world-space visual cues. Coordinates are supplied by the
// projectile's locked target, so panning/zooming never anchors these to the player.
export function explosionFlashesAt(sec, heavy, t) {
    if (!Number.isFinite(sec) || !t) return [];
    const result = [];
    const pulse = (start, duration, radius, size, green, blue, strength) => {
        const age = sec - start;
        if (age < 0 || age >= duration) return;
        const alpha = strength * (1 - age / duration);
        result.push({ radius, size, green, blue, alpha, laser: false });
    };
    pulse(t.shout, 0.45, 180, 1.5, 118, 48, 0.55);
    pulse(t.pulse1, 0.42, 220, 1.8, 145, 48, 0.70);
    pulse(t.pulse2, 0.55, 260, 2.2, 205, 88, 0.82);
    if (heavy && sec >= t.silence && sec < t.detonate) {
        const stage = Math.min(2, Math.floor((sec - t.silence) / ((t.detonate - t.silence) / 3)));
        result.push({ radius: [100, 190, 300][stage], size: [0.8, 1.5, 2.5][stage],
            green: 225, blue: 150, alpha: 0.95, laser: true });
    }
    pulse(t.detonate, 0.80, 360, 3.0, 248, 210, 1.0);
    pulse(t.surge1, 0.55, 270, 2.1, 130, 42, 0.80);
    pulse(t.surge2, 0.48, 240, 1.8, 96, 36, 0.70);
    return result;
}
