import { initMonkeyCloneRenderer } from './Content/MonkeyKing/MonkeyClones.js';
import { InitMonkeyMode } from './Content/MonkeyKing/MonkeyMode.js';
import { InitMonkeyKingDisguise } from './Content/NPCs/Bosses/MonkeyKingDisguise.js';
import { InitFnfRhythmUI } from './Content/FNF/FnfRhythmUI.js';
import { InitReimuDanmaku } from './Content/Reimu/ReimuDanmaku.js';
import { InitReimuDanmakuUI } from './Content/Reimu/ReimuDanmakuUI.js';
import { InitGilgameshEngine } from './Content/Gilgamesh/GilgameshEngine.js';
import { InitGilgameshHUD } from './Content/Gilgamesh/GilgameshHUD.js';
import { InitExplosionHUD } from './Content/Explosion/ExplosionSystem.js';
import { initExplosionEyeOverlay } from './Content/Projectiles/Stick/Legendary/CrimsonArchmageStaffProjectile.js';
import { InitBossMusic } from './Content/Systems/BossMusic.js';
import { RegisterAll } from './Register/RegisterAll.js';
import { SystemLoader } from './TL/Loaders/SystemLoader.js';
import { InitStickCodex } from './Content/UI/StickCodex.js';
import { InitStickBagDrops } from './Content/Global/StickBagDrops.js';
import { InitRecipeOverflowFix } from './Content/Sticks/RecipeOverflowFix.js';
import { InitGokuIntro } from './Content/UI/GokuIntro.js';

RegisterAll();
SystemLoader.OnModLoad();
InitStickCodex();
InitStickBagDrops();

InitRecipeOverflowFix();
InitGokuIntro();

InitBossMusic();

initMonkeyCloneRenderer();
InitMonkeyMode();
InitMonkeyKingDisguise();
InitFnfRhythmUI();
InitReimuDanmaku();
InitReimuDanmakuUI();
InitGilgameshEngine();
InitGilgameshHUD();
InitExplosionHUD();
initExplosionEyeOverlay();
