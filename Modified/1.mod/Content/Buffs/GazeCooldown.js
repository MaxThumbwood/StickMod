import { Terraria } from './../../TL/ModImports.js';
import { ModBuff } from './../../TL/ModBuff.js';

// Display-only buff (the stick tracks the real timer itself).
export class GazeCooldown extends ModBuff {
    constructor() {
        super();
        this.Texture = 'Buffs/' + this.constructor.name;
    }

    SetStaticDefaults() {
        Terraria.Main.debuff[this.Type] = true;
        Terraria.Main.buffNoSave[this.Type] = true;
    }
}
