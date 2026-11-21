import { Terraria } from './../../TL/ModImports.js';
import { ModBuff } from './../../TL/ModBuff.js';

// Display-only buff (the Starweaver Stick tracks the real dragon timer itself).
export class StarDragonRest extends ModBuff {
    constructor() {
        super();
        this.Texture = 'Buffs/' + this.constructor.name;
    }

    SetStaticDefaults() {
        Terraria.Main.debuff[this.Type] = true;
        Terraria.Main.buffNoSave[this.Type] = true;
    }
}
