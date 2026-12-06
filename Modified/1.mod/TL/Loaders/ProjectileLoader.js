import { Terraria } from './../ModImports.js';
import { ModLoader } from './../Core/ModLoader.js';
import { ModTexture } from './../ModTexture.js';
import { ModLocalization } from './../ModLocalization.js';
import { GlobalProjectile } from './../GlobalProjectile.js';

function ensureArraySize(holder, prop, size) {
    const arr = holder[prop];
    if (arr.length < size) {
        const resized = arr.cloneResized(size);
        holder[prop] = resized;
        return resized;
    }
    return arr;
}

export class ProjectileLoader {
    static Projectiles = [];
    static MAX_VANILLA_ID = Terraria.ID.ProjectileID.Count;
    static Count = 0;
    static TypeOffset = 0;
    static ModTypes = new Set();
    static IndexByName = {};
    static TypeToIndex = {};
    static ProjectileCount = this.MAX_VANILLA_ID + this.Count;

    // Precomputed override capability sets & filtered global lists
    static BaseProto = null;
    static HasPreDraw = new Set();
    static HasAI = new Set();
    static HasOnSpawn = new Set();
    static HasColliding = new Set();
    static HasCanDamage = new Set();
    static HasOnHitNPC = new Set();
    static HasOnHitPlayer = new Set();
    static HasOnKill = new Set();

    static _gOnHitNPC = [];
    static _gOnHitPlayer = [];
    static _gOnKill = [];

    static isModProjectile(proj) { return this.isModType(proj.type); }
    static isModType(type) { return this.ModTypes.has(type); }
    static getByName(name) { return this.Projectiles[this.IndexByName[name]]; }
    static getTypeByName(name) { return this.getByName(name)?.Type; }
    static getModProjectile(type) {
        if (this.ModTypes.has(type)) {
            return this.Projectiles[this.TypeToIndex[type]];
        }
        return undefined;
    }
    static register(proj) {
        const next = ProjectileLoader.Projectiles.length;
        ProjectileLoader.Projectiles.push(proj);
        this.IndexByName[proj.constructor.name] = next;
    }

    static _initGlobalDispatch() {
        const gp = GlobalProjectile.RegisteredProjectiles;
        const proto = GlobalProjectile.prototype;
        this._gOnHitNPC = [];
        this._gOnHitPlayer = [];
        this._gOnKill = [];
        for (let i = 0; i < gp.length; i++) {
            const g = gp[i];
            if (!g) continue;
            if (g.OnHitNPC !== proto.OnHitNPC) this._gOnHitNPC.push(g);
            if (g.OnHitPlayer !== proto.OnHitPlayer) this._gOnHitPlayer.push(g);
            if (g.OnKill !== proto.OnKill) this._gOnKill.push(g);
        }
    }

    static LoadProjectiles() {
        const projs = this.Projectiles;
        const len = projs.length;
        if (len === 0) return;

        this.TypeOffset = ModLoader.ModData.ProjectileCount ?? 0;

        // Pass 1: register all projectile IDs and find final size
        let maxType = this.MAX_VANILLA_ID;
        for (let i = 0; i < len; i++) {
            const proj = projs[i];
            this.Count++;
            proj.Projectile = {};
            proj.Type = proj.Projectile.type = tl.projectile.registerNew(proj.constructor.name);
            this.ModTypes.add(proj.Type);
            this.TypeToIndex[proj.Type] = i;
            if (proj.Type > maxType) maxType = proj.Type;
        }

        const finalSize = maxType + 1;

        // Pass 2: resize all native C# arrays ONCE instead of 246 times
        const projHostile = ensureArraySize(Terraria.Main, 'projHostile', finalSize);
        const projHook = ensureArraySize(Terraria.Main, 'projHook', finalSize);
        ensureArraySize(Terraria.Main, 'projPet', finalSize);
        ensureArraySize(Terraria.Main, 'projFrames', finalSize);
        const nameCache = ensureArraySize(Terraria.Lang, '_projectileNameCache', finalSize);

        const base = this.BaseProto;

        // Pass 3: initialize textures, defaults, localization, and capability sets
        for (let i = 0; i < len; i++) {
            const proj = projs[i];
            const type = proj.Type;

            this.SetupTextures(proj);
            proj.SetDefaults();
            proj.SetStaticDefaults();

            if (proj.Projectile.hostile) projHostile[type] = true;
            if (proj.Projectile.aiStyle === 7) projHook[type] = true;
            nameCache[type] = ModLocalization.getTranslationProjectileName(type);

            if (proj.Projectile.width === undefined || proj.Projectile.height === undefined) {
                const projTexture = Terraria.GameContent.TextureAssets.Projectile[type].Value;
                if (proj.Projectile.width === undefined) proj.Projectile.width = projTexture.Width;
                if (proj.Projectile.height === undefined) proj.Projectile.height = projTexture.Height;
            }

            if (!base || proj.PreDraw !== base.PreDraw) this.HasPreDraw.add(type);
            if (!base || proj.AI !== base.AI) this.HasAI.add(type);
            if (!base || proj.OnSpawn !== base.OnSpawn) this.HasOnSpawn.add(type);
            if (!base || proj.Colliding !== base.Colliding) this.HasColliding.add(type);
            if (!base || proj.CanDamage !== base.CanDamage) this.HasCanDamage.add(type);
            if (!base || proj.OnHitNPC !== base.OnHitNPC) this.HasOnHitNPC.add(type);
            if (!base || proj.OnHitPlayer !== base.OnHitPlayer) this.HasOnHitPlayer.add(type);
            if (!base || proj.OnKill !== base.OnKill) this.HasOnKill.add(type);
        }
    }

    static SetupContent() {
        this._initGlobalDispatch();
        this.LoadProjectiles();
        ModLoader.ModData.ProjectileCount += this.Count;
        const projs = this.Projectiles;
        for (let i = 0; i < projs.length; i++) {
            projs[i]?.SetupContent();
        }
    }

    static PostSetupContent() {
        this.ProjectileCount = this.MAX_VANILLA_ID + ModLoader.ModData.ProjectileCount;
        const projs = this.Projectiles;
        for (let i = 0; i < projs.length; i++) {
            projs[i]?.PostSetupContent();
        }
    }

    static SetupTextures(proj) {
        if (!proj.Texture?.startsWith('Textures/')) {
            proj.Texture = 'Textures/' + proj.Texture;
        }

        const projTexture = new ModTexture(proj.Texture, proj.horizontalFrames, proj.frameCount, proj.ticksPerFrame);
        if (projTexture?.exists) {
            Terraria.GameContent.TextureAssets.Projectile[proj.Type] = projTexture.asset.asset;
        }
    }

    static OnSpawn(proj) {
        this.Projectiles[this.TypeToIndex[proj.type]]?.OnSpawn(proj);
    }

    static AI(proj) {
        this.Projectiles[this.TypeToIndex[proj.type]]?.AI(proj);
    }

    static OnKill(proj, timeLeft) {
        const type = proj.type;
        if (this.HasOnKill.has(type)) {
            this.Projectiles[this.TypeToIndex[type]]?.OnKill(proj, timeLeft);
        }
        const gp = this._gOnKill;
        for (let i = 0; i < gp.length; i++) {
            gp[i].OnKill(proj, timeLeft);
        }
    }

    static Colliding(proj, myRect, targetRect) {
        return this.Projectiles[this.TypeToIndex[proj.type]]?.Colliding(proj, myRect, targetRect);
    }

    static OnHitNPC(proj, npc) {
        const type = proj.type;
        if (this.HasOnHitNPC.has(type)) {
            this.Projectiles[this.TypeToIndex[type]]?.OnHitNPC(proj, npc);
        }
        const gp = this._gOnHitNPC;
        for (let i = 0; i < gp.length; i++) {
            gp[i].OnHitNPC(proj, npc);
        }
    }

    static OnHitPlayer(proj, player) {
        const type = proj.type;
        if (this.HasOnHitPlayer.has(type)) {
            this.Projectiles[this.TypeToIndex[type]]?.OnHitPlayer(proj, player);
        }
        const gp = this._gOnHitPlayer;
        for (let i = 0; i < gp.length; i++) {
            gp[i].OnHitPlayer(proj, player);
        }
    }

    static PreDraw(proj, lightColor) {
        return this.Projectiles[this.TypeToIndex[proj.type]]?.PreDraw(proj, lightColor) ?? true;
    }

    static CanDamage(proj) {
        return this.Projectiles[this.TypeToIndex[proj.type]]?.CanDamage(proj) ?? true;
    }
}