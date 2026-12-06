const V2 = new NativeClass('Microsoft.Xna.Framework', 'Vector2');
const Utils = new NativeClass('Terraria', 'Utils');

const CTOR = 'void .ctor(float x, float y)';
const ADD = 'Vector2 Add(Vector2 value1, Vector2 value2)';
const SUB = 'Vector2 Subtract(Vector2 value1, Vector2 value2)';
const MUL_F = 'Vector2 Multiply(Vector2 value1, float scaleFactor)';
const MUL_V = 'Vector2 Multiply(Vector2 value1, Vector2 value2)';
const DIV_F = 'Vector2 Divide(Vector2 value1, float divider)';
const DIV_V = 'Vector2 Divide(Vector2 value1, Vector2 value2)';
const NORM = 'Vector2 Normalize(Vector2 value)';
const DIST = 'float Distance(Vector2 value1, Vector2 value2)';
const DIST_SQ = 'float DistanceSquared(Vector2 value1, Vector2 value2)';
const DOT = 'float Dot(Vector2 value1, Vector2 value2)';
const LERP = 'Vector2 Lerp(Vector2 value1, Vector2 value2, float amount)';
const SMOOTH = 'Vector2 SmoothStep(Vector2 value1, Vector2 value2, float amount)';

export class Vector2 {
    static get Type() { return V2; }

    static new(x = 0, y = 0) {
        const v = V2.new();
        v[CTOR](x, y);
        return v;
    }

    static get Zero() { return V2.Zero; }
    static get One() { return V2.One; }
    static get UnitX() { return V2.UnitX; }
    static get UnitY() { return V2.UnitY; }

    static Add(v1, v2) {
        if (typeof v2 === 'number') {
            return Vector2.new(v1.X + v2, v1.Y + v2);
        }
        return V2[ADD](v1, v2);
    }

    static Subtract(v1, v2) {
        if (typeof v2 === 'number') {
            return Vector2.new(v1.X - v2, v1.Y - v2);
        }
        return V2[SUB](v1, v2);
    }

    static Multiply(v1, v2) {
        return V2[typeof v2 === 'number' ? MUL_F : MUL_V](v1, v2);
    }

    static Divide(v1, v2) {
        return V2[typeof v2 === 'number' ? DIV_F : DIV_V](v1, v2);
    }

    static Normalize(vec) { return V2[NORM](vec); }

    static SafeNormalize(v1, v2) {
        return Utils['Vector2 SafeNormalize(Vector2 v, Vector2 defaultValue)'](v1, v2);
    }

    static Distance(v1, v2) { return V2[DIST](v1, v2); }
    static DistanceSquared(v1, v2) { return V2[DIST_SQ](v1, v2); }
    static Dot(v1, v2) { return V2[DOT](v1, v2); }
    static Lerp(v1, v2, amount) { return V2[LERP](v1, v2, amount); }

    static ToVector2(obj) {
        if (!obj || obj.X == null || obj.Y == null) return V2.Zero;
        return Vector2.new(obj.X, obj.Y);
    }

    static ToRotation(vec) { return Utils['float ToRotation(Vector2 v)'](vec); }
    static ToRotationVector2(value) { return Utils['Vector2 ToRotationVector2(float f)'](value); }
    static ToPoint(vec) { return Utils['Point ToPoint(Vector2 v)'](vec); }
    static AngleTo(v1, v2) { return Utils['float AngleTo(Vector2 Origin, Vector2 Target)'](v1, v2); }
    static AngleFrom(v1, v2) { return Utils['float AngleFrom(Vector2 Origin, Vector2 Target)'](v1, v2); }
    static ToScreenPosition(vec) { return Utils['Vector2 ToScreenPosition(Vector2 worldPosition)'](vec); }
    static ToTileCoordinates(vec) { return Utils['Point ToTileCoordinates(Vector2 vec)'](vec); }
    static SmoothStep(v1, v2, amount) { return V2[SMOOTH](v1, v2, amount); }
    static RotatedBy(v1, angle, center = V2.Zero) {
        return Utils['Vector2 RotatedBy(Vector2 spinningpoint, double radians, Vector2 center)'](v1, angle, center);
    }

    constructor(x = 0, y = 0) {
        this._x = x;
        this._y = y;
        this._value = Vector2.new(x, y);
    }

    get X() { return this._x; }
    set X(value) { this._x = value; this.Value.X = value; }

    get Y() { return this._y; }
    set Y(value) { this._y = value; this.Value.Y = value; }

    get Value() { return this._value; }
    set Value(value) {
        this._value = value;
        this._x = value.X;
        this._y = value.Y;
    }

    Add(vec) { this.X += vec.X ?? vec; this.Y += vec.Y ?? vec; return this; }
    Subtract(vec) { this.X -= vec.X ?? vec; this.Y -= vec.Y ?? vec; return this; }
    Multiply(vec) { this.X *= vec.X ?? vec; this.Y *= vec.Y ?? vec; return this; }
    Divide(vec) { this.X /= vec.X ?? vec; this.Y /= vec.Y ?? vec; return this; }
    Negate() { this.X *= -1; this.Y *= -1; return this; }
    Max(vec) { this.X = Math.max(this.X, vec.X ?? vec); this.Y = Math.max(this.Y, vec.Y ?? vec); return this; }
    Min(vec) { this.X = Math.min(this.X, vec.X ?? vec); this.Y = Math.min(this.Y, vec.Y ?? vec); return this; }

    Normalize() {
        const len = Math.sqrt(this.X * this.X + this.Y * this.Y);
        if (len === 0) {
            this.X = 0;
            this.Y = 0;
        } else {
            this.X /= len;
            this.Y /= len;
        }
        return this;
    }

    Length() { return this.Value['float Length()'](); }
    LengthSquared() { return this.Value['float LengthSquared()'](); }
}