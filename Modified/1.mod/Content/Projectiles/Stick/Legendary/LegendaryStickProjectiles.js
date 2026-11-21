import { MonkeyElementBolt } from './../../../MonkeyKing/MonkeyElements.js';
import { MonkeyKingStaffProjectile } from './MonkeyKingStaffProjectile.js';
import { PowerPoleStickProjectile } from './PowerPoleStickProjectile.js';
import { MoonStickProjectile, MoonCrescent, MoonHealingBeam } from './MoonStickProjectile.js';
import { ElderWandStickProjectile, WandSpell, ProtegoShield } from './ElderWandStickProjectile.js';
import { ClimaTactStickProjectile, WeatherBall, ThunderCloud } from './ClimaTactStickProjectile.js';

// Legendary (reference) sticks - turn 32. Optional side weapons based on anime / film weapons.
export const LEGENDARY_STICK_PROJECTILES = [
    PowerPoleStickProjectile,
    MonkeyKingStaffProjectile, MonkeyElementBolt,
    MoonStickProjectile, MoonCrescent, MoonHealingBeam,
    ElderWandStickProjectile, WandSpell, ProtegoShield,
    ClimaTactStickProjectile, WeatherBall, ThunderCloud,
];
