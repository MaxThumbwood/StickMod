// Archimatic uses the mobile WorldCameraSettings.ZoomScale, not GameZoomTarget.
// The pure controller is separate from the native camera adapter for testing.
function smooth(t) {
    const x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
}
export function explosionZoomOffset(seconds) {
    const t = Math.max(0, Number(seconds) || 0);
    return 0.22 * smooth(t / 3.0) * (1 - smooth((t - 38) / 6));
}
export function createExplosionCamera(read, write) {
    let session = null;
    function matches(a, b) { return Number.isFinite(a) && Math.abs(a - b) <= Math.max(0.0001, Math.abs(b) * 0.005); }
    function check() {
        if (!session) return false;
        const current = Number(read());
        // Respect player changes and other camera mods rather than clobbering them.
        if (!matches(current, session.last)) { session = null; return false; }
        return true;
    }
    return {
        start(id) {
            this.stop();
            try {
                const base = Number(read());
                if (Number.isFinite(base) && base > 0) session = { id, base, last: base };
            } catch (_) { session = null; }
        },
        update(id, seconds) {
            if (!session || session.id !== id) return;
            try {
                if (!check()) return;
                // Smaller mobile ZoomScale magnifies the world; return to baseline for the blast.
                const target = session.base / (1 + explosionZoomOffset(seconds));
                if (write(target) === false) { session = null; return; }
                const actual = Number(read());
                if (!matches(actual, target)) { session = null; return; }
                session.last = actual;
            } catch (_) { session = null; }
        },
        enforce() {
            if (!session) return;
            try { if (check()) write(session.last); } catch (_) { session = null; }
        },
        stop(id) {
            if (!session || (id !== undefined && id !== session.id)) return;
            try { if (check()) write(session.base); } catch (_) { }
            session = null;
        },
    };
}
