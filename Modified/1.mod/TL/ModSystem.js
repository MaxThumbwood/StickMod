import { SystemLoader } from './Loaders/SystemLoader.js';

export class ModSystem {
    constructor() {}
    
    OnModLoad() {}
    
    SetupContent() {}
    
    PostSetupContent() {}
    
    OnLocalizationsLoaded() {}
    
    AddRecipeGroups() {}
    
    AddRecipes() {}
    
    OnWorldLoad() {}
    
    OnWorldUnload() {}
    
    PreSaveAndQuit() {}
    
    PreUpdateTime() {}
    
    PostUpdateTime() {}
    
    OnStartDay() {}
    
    OnStartNight() {}
    
    ModifyWorldGenTasks(tasks) {}
    
    SendMessage(player, message) {
        return true;
    }
    
    static register(system) {
        if (!SystemLoader.BaseProto) SystemLoader.BaseProto = ModSystem.prototype;
        SystemLoader.register(new system());
    }
    static getByName(name) { return SystemLoader.getByName(name); }
}