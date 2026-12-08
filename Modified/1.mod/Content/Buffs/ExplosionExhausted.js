import { Terraria } from './../../TL/ModImports.js';
import { ModBuff } from './../../TL/ModBuff.js';

// 1-minute cooldown & initial collapse exhaustion after casting EXPLOSION.
export class ExplosionExhausted extends ModBuff {
    constructor() {
        super();
        this.Texture = 'Buffs/' + this.constructor.name;
    }

    SetStaticDefaults() {
        Terraria.Main.debuff[this.Type] = true;
        Terraria.Main.buffNoSave[this.Type] = true;
        try {
            Terraria.ID.BuffID.Sets.NurseCannotRemoveDebuff[this.Type] = true;
        } catch (_) { }
    }
}
