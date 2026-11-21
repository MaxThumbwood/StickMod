import { Terraria } from './../../TL/ModImports.js';
import { StickProjectile, StickState } from './StickProjectile.js';

const { Main } = Terraria;

/**
 * Stick class - a StickProjectile whose tap combo is a list of named moves.
 * Each move is { s: StickState.Stab | StickState.Swing, v: variant id }, so one stick can have
 * several different-looking stabs / swings (Night's Edge-style move sets) without copying the
 * combo bookkeeping into every stick.
 *
 * Subclasses set:   Moves = [{ s, v }, ...];  Combo = this.Moves.map(m => m.s);
 * and read          this.variant()  inside swingEase / stabMotion / OnAttackTick (-1 = not a combo move).
 * OnMoveStart(proj, player, state, v) replaces OnAttackStart.
 */
const comboMem = new Map(); // 'player:stick' -> { step, tick }
const pending = new Map();  // player -> combo step chosen for the next attack
const variants = new Map(); // proj -> variant of the running attack

export class ComboStickProjectile extends StickProjectile {
    Moves = [{ s: StickState.Stab, v: 0 }, { s: StickState.Swing, v: 1 }, { s: StickState.Stab, v: 0 }];

    comboKey(player) { return player.whoAmI + ':' + this.constructor.name + ':' + this.comboTag(player); }
    // Optional: which Moves (indices) the tap combo cycles through right now (e.g. per stance).
    comboList(player) { return null; }
    comboTag(player) { return ''; }

    nextComboState(player) {
        const now = Number(Main.GameUpdateCount);
        const key = this.comboKey(player);
        const list = this.comboList(player) ?? this.Moves.map((m, i) => i);
        let mem = comboMem.get(key);
        if (!mem || now - mem.tick > this.ComboResetTicks || now < mem.tick) mem = { step: 0, tick: now };
        const step = mem.step % list.length;
        mem.step = (step + 1) % list.length;
        mem.tick = now;
        comboMem.set(key, mem);
        pending.set(player.whoAmI, list[step]);
        return this.Moves[list[step]].s;
    }

    markComboTime(player) {
        const mem = comboMem.get(this.comboKey(player));
        if (mem) mem.tick = Number(Main.GameUpdateCount);
    }

    // Combo step (0-based) of the running attack, or -1.
    comboStep(proj = this._proj) { return proj ? (variants.get(proj.whoAmI)?.step ?? -1) : -1; }
    variant(proj = this._proj) { return proj ? (variants.get(proj.whoAmI)?.v ?? -1) : -1; }

    OnAttackStart(proj, player, state) {
        let entry = { step: -1, v: -1 };
        if (state === StickState.Stab || state === StickState.Swing) {
            const step = pending.get(player.whoAmI);
            if (step !== undefined && this.Moves[step] && this.Moves[step].s === state) entry = { step, v: this.Moves[step].v };
            else {
                const i = this.Moves.findIndex(m => m.s === state);
                if (i >= 0) entry = { step: i, v: this.Moves[i].v };
            }
        }
        pending.delete(player.whoAmI);
        variants.set(proj.whoAmI, entry);
        this.OnMoveStart(proj, player, state, entry.v);
    }

    OnMoveStart(proj, player, state, v) { }

    AI(proj) {
        this._proj = proj;
        super.AI(proj);
    }

    PreDraw(proj, lightColor) {
        this._proj = proj;
        return super.PreDraw(proj, lightColor);
    }

    OnSpawn(proj) { variants.delete(proj.whoAmI); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { variants.delete(proj.whoAmI); super.OnKill(proj, timeLeft); }

    // Heavy swing: the staff can't hit before this point (0..1), so a wind-up / guard / sheath
    // touching an enemy never spends the real heavy hit.
    HeavyHitFrom = 0;
    doHits(proj, player, state) {
        if (state === StickState.HeavySwing && this.HeavyHitFrom > 0 && this.progress(proj) < this.HeavyHitFrom) return;
        return super.doHits(proj, player, state);
    }

    // ---- small shared helpers for the newer sticks ----
    crossed(prevT, t, x) { return prevT < x && t >= x; }
    aimOf(proj) { return proj.ai.get_Item(2); }
    stateOf(proj) { return proj.ai.get_Item(0); }
    // ticks into the current timed attack, as 0..1
    progress(proj) {
        const state = this.stateOf(proj);
        const dur = Math.max(1, Math.round(this.durationFor(state) * this.effTimeMult(proj)));
        return Math.min(1, proj.ai.get_Item(1) / dur);
    }
}
