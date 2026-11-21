import { Terraria, Modules } from './../../../TL/ModImports.js';

const { Effects } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;

// ---- Heartstring Stick rhythm (per player). Not a projectile - shared state for the staff and its effects ----
// A heart beats every I ticks (50 at tempo 0, 25 at max tempo). Hitting within WINDOW ticks of a beat is
// "on the beat". The first on-beat hit of each beat raises the tempo; missing 2 beats in a row lowers it.
export const TEMPO_MAX = 5;
export const WINDOW = 6;
const hearts = new Map();

function now() { return Number(Main.GameUpdateCount); }
function interval(tempo) { return 50 - 5 * tempo; }

export function heart(player) {
    let h = hearts.get(player.whoAmI);
    const t = now();
    if (!h || t < h.lastBeat || t - h.seen > 40) {
        // (re)start the heart when the staff is picked up
        const tempo = h ? Math.max(0, h.tempo - 1) : 0;
        h = { tempo, I: interval(tempo), lastBeat: t, next: t + interval(tempo), beats: 0, hitId: -1, missed: 0, seen: t, healId: -1 };
        hearts.set(player.whoAmI, h);
    }
    return h;
}

// Called every tick while the staff is held (and by its projectiles). Returns true on a beat tick.
export function heartTick(player) {
    const h = heart(player), t = now();
    h.seen = t;
    let beat = false;
    while (t >= h.next) {
        h.lastBeat = h.next;
        h.beats++;
        if (h.hitId < h.beats - 1) {
            h.missed++;
            if (h.missed >= 2) { h.tempo = Math.max(0, h.tempo - 1); h.missed = 0; }
        } else h.missed = 0;
        h.I = interval(h.tempo);
        h.next = h.lastBeat + h.I;
        beat = true;
    }
    if (beat && player.whoAmI === Main.myPlayer) {
        // lub-dub
        Effects.PlaySound(SoundID.NPCHit1, player.Center.X, player.Center.Y, 1, -0.9, 0.18 + h.tempo * 0.03);
    }
    return beat;
}

export function beatCount(player) { return heart(player).beats; }
export function tempoOf(player) { return heart(player).tempo; }
export function setTempo(player, v) { const h = heart(player); h.tempo = Math.max(0, Math.min(TEMPO_MAX, v)); h.I = interval(h.tempo); }
// 0 right after a beat .. 1 right before the next one
export function beatPhase(player) { const h = heart(player); return Math.max(0, Math.min(1, (now() - h.lastBeat) / h.I)); }
// ticks to the closest beat (past or next)
function nearest(h) { const t = now(); return (t - h.lastBeat) <= (h.next - t) ? { id: h.beats, d: t - h.lastBeat } : { id: h.beats + 1, d: h.next - t }; }
export function onBeat(player) { return nearest(heart(player)).d <= WINDOW; }

// Registers an on-beat hit. Returns 'first' for the first on-beat hit of this beat (tempo +1), 'again'
// for more hits on the same beat, or null if the hit was off the beat.
export function beatHit(player) {
    const h = heart(player), n = nearest(h);
    if (n.d > WINDOW) return null;
    if (h.hitId === n.id) return 'again';
    h.hitId = n.id;
    h.tempo = Math.min(TEMPO_MAX, h.tempo + 1);
    return 'first';
}
// One small heal per beat for everything the staff does (hits, lifelines).
export function takeBeatHeal(player) {
    const h = heart(player), id = nearest(h).id;
    if (h.healId === id) return false;
    h.healId = id;
    return true;
}
export function heal(player, n) {
    const room = player.statLifeMax2 - player.statLife;
    n = Math.min(n, room);
    if (n <= 0) return;
    player.statLife = player.statLife + n;
    try { player.HealEffect(n, true); } catch (e) { }
}
