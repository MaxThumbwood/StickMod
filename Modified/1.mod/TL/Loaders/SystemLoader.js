export class SystemLoader {
    static RegisteredSystems = [];
    static BaseProto = null;

    // Pre-filtered hot-path dispatch lists
    static _postUpdateTime = [];
    static _sendMessage = [];

    static register(system) {
        this.RegisteredSystems.push(system);
        const base = this.BaseProto;
        if (!base || system.PostUpdateTime !== base.PostUpdateTime) this._postUpdateTime.push(system);
        if (!base || system.SendMessage !== base.SendMessage) this._sendMessage.push(system);
    }

    static getByName(name) {
        return this.RegisteredSystems.find(s => s.constructor.name === name);
    }

    static OnModLoad() {
        const arr = this.RegisteredSystems;
        for (let i = 0; i < arr.length; i++) arr[i]?.OnModLoad();
    }

    static SetupContent() {
        const arr = this.RegisteredSystems;
        for (let i = 0; i < arr.length; i++) arr[i]?.SetupContent();
    }

    static PostSetupContent() {
        const arr = this.RegisteredSystems;
        for (let i = 0; i < arr.length; i++) arr[i]?.PostSetupContent();
    }

    static OnLocalizationsLoaded() {
        const arr = this.RegisteredSystems;
        for (let i = 0; i < arr.length; i++) arr[i]?.OnLocalizationsLoaded();
    }

    static AddRecipeGroups() {
        const arr = this.RegisteredSystems;
        for (let i = 0; i < arr.length; i++) arr[i]?.AddRecipeGroups();
    }

    static AddRecipes() {
        const arr = this.RegisteredSystems;
        for (let i = 0; i < arr.length; i++) arr[i]?.AddRecipes();
    }

    static OnWorldLoad() {
        const arr = this.RegisteredSystems;
        for (let i = 0; i < arr.length; i++) arr[i]?.OnWorldLoad();
    }

    static OnWorldUnload() {
        const arr = this.RegisteredSystems;
        const len = arr.length;
        for (let i = 1; i < len; i++) arr[i]?.OnWorldUnload();
        if (len > 0) arr[0]?.OnWorldUnload();
    }

    static PreSaveAndQuit() {
        const arr = this.RegisteredSystems;
        const len = arr.length;
        for (let i = 1; i < len; i++) arr[i]?.PreSaveAndQuit();
        if (len > 0) arr[0]?.PreSaveAndQuit();
    }

    static PostUpdateTime() {
        const arr = this._postUpdateTime;
        for (let i = 0; i < arr.length; i++) arr[i].PostUpdateTime();
    }

    static SendMessage(player, message) {
        const arr = this._sendMessage;
        for (let i = 0; i < arr.length; i++) {
            if (arr[i].SendMessage(player, message) === false) return false;
        }
        return true;
    }
}