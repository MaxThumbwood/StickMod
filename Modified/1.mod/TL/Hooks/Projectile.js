import { Terraria } from './../ModImports.js';
import { ProjectileLoader } from './../Loaders/ProjectileLoader.js';
import { NPCLoader } from './../Loaders/NPCLoader.js';

export class ProjectileHooks {
    static initialized = false;
    static tempProj = new Set();

    static HookList = {
        All: (info) => info.hasProjectiles || info.hasGlobalProjectiles || info.hasGlobalNPCs,
        SetDefaults: (info) => info.hasProjectiles,
        StatusNPC: (info) => info.hasProjectiles || info.hasGlobalProjectiles || info.hasGlobalNPCs,
        StatusPlayer: (info) => info.hasProjectiles || info.hasGlobalProjectiles,
        Colliding: (info) => info.hasProjectiles,
        AI: (info) => info.hasProjectiles,
        Kill: (info) => info.hasProjectiles || info.hasGlobalProjectiles,
        Damage: (info) => info.hasProjectiles
    };

    static Initialize(info) {
        if (!this.HookList.All(info) || this.initialized) return;

        if (this.HookList.SetDefaults(info)) {
            Terraria.Projectile['void SetDefaults(int Type)'
            ].hook((original, self, type) => {
                original(self, type);
                if (!ProjectileLoader.isModType(type)) return;
                self.active = true;
                const proj = ProjectileLoader.getModProjectile(type);
                if (proj) {
                    proj.SetDefaults(self);
                    try {
                        Object.assign(self, proj.Projectile);
                    } catch (error) {
                        throw new Error(`SetDefaults failed for projectile <${proj.constructor.name}>, error: ${error}`);
                    }
                }
                self.width = self.width * self.scale;
                self.height = self.height * self.scale;
                self.maxPenetrate = self.penetrate;
            });
        }

        if (this.HookList.StatusNPC(info)) {
            Terraria.Projectile['void StatusNPC(int i)'
            ].hook((original, self, npcIndex) => {
                original(self, npcIndex);
                const npc = Terraria.Main.npc[npcIndex];
                if (ProjectileLoader.isModType(self.type)) {
                    ProjectileLoader.OnHitNPC(self, npc);
                }
                NPCLoader.OnHitByProjectile(npc, self);
            });
        }

        if (this.HookList.StatusPlayer(info)) {
            Terraria.Projectile['void StatusPlayer(Player player)'
            ].hook((original, self, player) => {
                original(self, player);
                if (ProjectileLoader.isModType(self.type)) {
                    ProjectileLoader.OnHitPlayer(self, player);
                }
            });
        }

        if (this.HookList.Colliding(info)) {
            Terraria.Projectile['bool Colliding(Rectangle myRect, Rectangle targetRect)'
            ].hook((original, self, rect1, rect2) => {
                if (!ProjectileLoader.HasColliding.has(self.type)) {
                    return original(self, rect1, rect2);
                }
                return ProjectileLoader.Colliding(self, rect1, rect2) ?? original(self, rect1, rect2);
            });
        }

        if (this.HookList.AI(info)) {
            Terraria.Projectile['void AI()'
            ].hook((original, self) => {
                const type = self.type;
                if (!ProjectileLoader.isModType(type)) {
                    original(self);
                    return;
                }
                if (!this.tempProj.has(self.whoAmI)) {
                    if (ProjectileLoader.HasOnSpawn.has(type)) {
                        ProjectileLoader.OnSpawn(self);
                    }
                    this.tempProj.add(self.whoAmI);
                }
                original(self);
                if (ProjectileLoader.HasAI.has(type)) {
                    ProjectileLoader.AI(self);
                }
            });
        }

        if (this.HookList.Kill(info)) {
            Terraria.Projectile['void Kill()'
            ].hook((original, self) => {
                const type = self.type;
                if (!ProjectileLoader.isModType(type)) {
                    original(self);
                    return;
                }
                this.tempProj.delete(self.whoAmI);
                const timeLeft = self.timeLeft;
                original(self);
                ProjectileLoader.OnKill(self, timeLeft);
            });
        }

        if (this.HookList.Damage(info)) {
            Terraria.Projectile['void Damage()'
            ].hook((original, self) => {
                if (ProjectileLoader.HasCanDamage.has(self.type) && !ProjectileLoader.CanDamage(self)) {
                    return;
                }
                original(self);
            });
        }

        this.initialized = true;
    }

    static OnWorldUnload() {
        this.tempProj.clear();
    }
}