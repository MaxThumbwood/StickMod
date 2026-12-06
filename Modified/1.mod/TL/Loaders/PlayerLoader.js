export class PlayerLoader {
    static RegisteredPlayers = [];
    static BaseProto = null;

    // Pre-filtered per-hook dispatch lists (zero closures / zero empty base calls)
    static _preItemCheck = [];
    static _updateEquips = [];
    static _postUpdate = [];
    static _updateDead = [];

    static register(modPlayer) {
        this.RegisteredPlayers.push(modPlayer);
        const base = this.BaseProto;
        if (!base || modPlayer.PreItemCheck !== base.PreItemCheck) this._preItemCheck.push(modPlayer);
        if (!base || modPlayer.UpdateEquips !== base.UpdateEquips) this._updateEquips.push(modPlayer);
        if (!base || modPlayer.PostUpdate !== base.PostUpdate) this._postUpdate.push(modPlayer);
        if (!base || modPlayer.UpdateDead !== base.UpdateDead) this._updateDead.push(modPlayer);
    }

    static getByName(name) {
        return this.RegisteredPlayers.find(p => p.constructor.name === name);
    }

    static PreItemCheck(player) {
        const list = this._preItemCheck;
        for (let i = 0; i < list.length; i++) {
            if (list[i].PreItemCheck(player) === false) return false;
        }
        return true;
    }

    static UpdateEquips(player) {
        const list = this._updateEquips;
        for (let i = 0; i < list.length; i++) {
            list[i].UpdateEquips(player);
        }
    }

    static PostUpdate(player, i) {
        const list = this._postUpdate;
        for (let k = 0; k < list.length; k++) {
            list[k].PostUpdate(player, i);
        }
    }

    static UpdateDead(player) {
        const list = this._updateDead;
        for (let i = 0; i < list.length; i++) {
            list[i].UpdateDead(player);
        }
    }
}