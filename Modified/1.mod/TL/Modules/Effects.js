import { Color } from './Color.js';
import { Vector2 } from './Vector2.js';

const SpriteEffectsNC = new NativeClass('Microsoft.Xna.Framework.Graphics', 'SpriteEffects');
const Dust = new NativeClass('Terraria', 'Dust');
const Gore = new NativeClass('Terraria', 'Gore');
const Lighting = new NativeClass('Terraria', 'Lighting');
const SoundEngine = new NativeClass('Terraria.Audio', 'SoundEngine');
const ParticleOrchestraType = new NativeClass('Terraria.GameContent.Drawing', 'ParticleOrchestraType');
const ParticleOrchestraSettings = new NativeClass('Terraria.GameContent.Drawing', 'ParticleOrchestraSettings');
const ParticleOrchestrator = new NativeClass('Terraria.GameContent.Drawing', 'ParticleOrchestrator');

const NEW_DUST = 'int NewDust(Vector2 Position, int Width, int Height, int Type, float SpeedX, float SpeedY, int Alpha, Color newColor, float Scale)';
const NEW_GORE = 'int NewGore(Vector2 Position, Vector2 Velocity, int Type, float Scale)';
const ADD_LIGHT = 'void AddLight(Vector2 position, float r, float g, float b)';
const PLAY_INT = 'SoundEffectInstance PlaySound(int type, int x, int y, int Style, float volumeScale, float pitchOffset)';
const PLAY_STYLE = 'SoundEffectInstance PlaySound(LegacySoundStyle type, int x, int y, float pitchOffset, float volumeScale)';

export class Effects {
    static get SpriteEffects() { return SpriteEffectsNC; }

    static NewDust(position, width, height, dustType, speedX = 0, speedY = 0, alpha = 0, color = Color.White, scale = 1.0) {
        return Dust[NEW_DUST](position, width, height, dustType, speedX, speedY, alpha, color, scale);
    }

    static QuickDust(x, y, dustType) {
        return this.NewDust(Vector2.new(x, y), 1, 1, dustType);
    }

    static NewDustFromTile(i, j, dustType) {
        return Dust[NEW_DUST](Vector2.new(i * 16, j * 16), 16, 16, dustType, 0, 0, 0, Color.White, 1.0);
    }

    static NewDustFromNPC(npc, dustType) {
        return Dust[NEW_DUST](npc.Center, npc.width, npc.height, dustType, 0, 0, npc.alpha, npc.color, 1.0);
    }

    static NewGoreFromNPC(npc, goreId, scattered = false) {
        let x = npc.Center.X;
        let y = npc.Center.Y;
        if (scattered) {
            x += Math.random() * npc.width * 2 - npc.width / 2;
            y += Math.random() * npc.height * 2 - npc.height / 2;
        }
        return Gore[NEW_GORE](Vector2.new(x, y), npc.velocity, goreId, npc.scale);
    }

    static GetParticleByName(name) {
        return ParticleOrchestraType[name] ?? ParticleOrchestraType.new();
    }

    static NewParticle(type, position, movementVector) {
        const settings = ParticleOrchestraSettings.new();
        settings.PositionInWorld = position;
        settings.MovementVector = movementVector ?? Vector2.Zero;
        ParticleOrchestrator.RequestParticleSpawn(false, type, settings, null);
    }

    static AddLight(position, r, g, b) {
        Lighting[ADD_LIGHT](position, r, g, b);
    }

    static PlaySound(typeOrStyle, x = -1, y = -1, style = 1, pitch = 0, volume = 1.0) {
        if (typeof typeOrStyle === 'number') {
            SoundEngine[PLAY_INT](typeOrStyle, x, y, style, volume, pitch);
        } else {
            SoundEngine[PLAY_STYLE](typeOrStyle, x, y, pitch, volume);
        }
    }
}