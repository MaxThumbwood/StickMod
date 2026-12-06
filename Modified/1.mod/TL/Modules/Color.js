const XColor = new NativeClass('Microsoft.Xna.Framework.Graphics', 'Color');
const CTOR = 'void .ctor(int r, int g, int b, int a)';
const OP_MUL = 'Color op_Multiply(Color a, float amount)';
const MUL = 'Color Multiply(Color a, float amount)';
const LERP = 'Color Lerp(Color value1, Color value2, float amount)';

export class Color {
    static get Type() { return XColor; }

    static new(R = 255, G = 255, B = 255, A = 255) {
        const c = XColor.new();
        c[CTOR](R, G, B, A);
        return c;
    }

    static getByName(name) {
        return XColor[name] ?? Color.new(0, 0, 0, 0);
    }

    constructor(R = 255, G = 255, B = 255, A = 255) {
        this._r = R;
        this._g = G;
        this._b = B;
        this._a = A;
        this._value = Color.new(R, G, B, A);
    }

    get R() { return this._r; }
    set R(value) { this._r = value; this._value.R = value; }

    get G() { return this._g; }
    set G(value) { this._g = value; this._value.G = value; }

    get B() { return this._b; }
    set B(value) { this._b = value; this._value.B = value; }

    get A() { return this._a; }
    set A(value) { this._a = value; this._value.A = value; }

    get Value() { return this._value; }
    set Value(value) {
        this._value = value;
        this._r = value.R;
        this._g = value.G;
        this._b = value.B;
        this._a = value.A;
    }

    op_Multiply(amount) { this.Value = XColor[OP_MUL](this.Value, amount); }
    Multiply(amount) { this.Value = XColor[MUL](this.Value, amount); }
    Lerp(color, amount) { this.Value = XColor[LERP](this.Value, color, amount); }

    static op_Multiply(color, amount) { return XColor[OP_MUL](color, amount); }
    static Multiply(color, amount) { return XColor[MUL](color, amount); }
    static Lerp(color1, color2, amount) { return XColor[LERP](color1, color2, amount); }

    static get Transparent() { return XColor.Transparent; }
    static get TransparentBlack() { return XColor.TransparentBlack; }
    static get TransparentWhite() { return XColor.TransparentWhite; }
    static get AliceBlue() { return XColor.AliceBlue; }
    static get AntiqueWhite() { return XColor.AntiqueWhite; }
    static get Aqua() { return XColor.Aqua; }
    static get Aquamarine() { return XColor.Aquamarine; }
    static get Azure() { return XColor.Azure; }
    static get Beige() { return XColor.Beige; }
    static get Bisque() { return XColor.Bisque; }
    static get Black() { return XColor.Black; }
    static get BlanchedAlmond() { return XColor.BlanchedAlmond; }
    static get Blue() { return XColor.Blue; }
    static get BlueViolet() { return XColor.BlueViolet; }
    static get Brown() { return XColor.Brown; }
    static get BurlyWood() { return XColor.BurlyWood; }
    static get CadetBlue() { return XColor.CadetBlue; }
    static get Chartreuse() { return XColor.Chartreuse; }
    static get Chocolate() { return XColor.Chocolate; }
    static get Coral() { return XColor.Coral; }
    static get CornflowerBlue() { return XColor.CornflowerBlue; }
    static get Cornsilk() { return XColor.Cornsilk; }
    static get Crimson() { return XColor.Crimson; }
    static get Cyan() { return XColor.Cyan; }
    static get DarkBlue() { return XColor.DarkBlue; }
    static get DarkCyan() { return XColor.DarkCyan; }
    static get DarkGoldenrod() { return XColor.DarkGoldenrod; }
    static get DarkGray() { return XColor.DarkGray; }
    static get DarkGreen() { return XColor.DarkGreen; }
    static get DarkKhaki() { return XColor.DarkKhaki; }
    static get DarkMagenta() { return XColor.DarkMagenta; }
    static get DarkOliveGreen() { return XColor.DarkOliveGreen; }
    static get DarkOrange() { return XColor.DarkOrange; }
    static get DarkOrchid() { return XColor.DarkOrchid; }
    static get DarkRed() { return XColor.DarkRed; }
    static get DarkSalmon() { return XColor.DarkSalmon; }
    static get DarkSeaGreen() { return XColor.DarkSeaGreen; }
    static get DarkSlateBlue() { return XColor.DarkSlateBlue; }
    static get DarkSlateGray() { return XColor.DarkSlateGray; }
    static get DarkTurquoise() { return XColor.DarkTurquoise; }
    static get DarkViolet() { return XColor.DarkViolet; }
    static get DeepPink() { return XColor.DeepPink; }
    static get DeepSkyBlue() { return XColor.DeepSkyBlue; }
    static get DimGray() { return XColor.DimGray; }
    static get DodgerBlue() { return XColor.DodgerBlue; }
    static get Firebrick() { return XColor.Firebrick; }
    static get FloralWhite() { return XColor.FloralWhite; }
    static get ForestGreen() { return XColor.ForestGreen; }
    static get Fuchsia() { return XColor.Fuchsia; }
    static get Gainsboro() { return XColor.Gainsboro; }
    static get GhostWhite() { return XColor.GhostWhite; }
    static get Gold() { return XColor.Gold; }
    static get Goldenrod() { return XColor.Goldenrod; }
    static get Gray() { return XColor.Gray; }
    static get Green() { return XColor.Green; }
    static get GreenYellow() { return XColor.GreenYellow; }
    static get Honeydew() { return XColor.Honeydew; }
    static get HotPink() { return XColor.HotPink; }
    static get IndianRed() { return XColor.IndianRed; }
    static get Indigo() { return XColor.Indigo; }
    static get Ivory() { return XColor.Ivory; }
    static get Khaki() { return XColor.Khaki; }
    static get Lavender() { return XColor.Lavender; }
    static get LavenderBlush() { return XColor.LavenderBlush; }
    static get LawnGreen() { return XColor.LawnGreen; }
    static get LemonChiffon() { return XColor.LemonChiffon; }
    static get LightBlue() { return XColor.LightBlue; }
    static get LightCoral() { return XColor.LightCoral; }
    static get LightCyan() { return XColor.LightCyan; }
    static get LightGoldenrodYellow() { return XColor.LightGoldenrodYellow; }
    static get LightGreen() { return XColor.LightGreen; }
    static get LightGray() { return XColor.LightGray; }
    static get LightPink() { return XColor.LightPink; }
    static get LightSalmon() { return XColor.LightSalmon; }
    static get LightSeaGreen() { return XColor.LightSeaGreen; }
    static get LightSkyBlue() { return XColor.LightSkyBlue; }
    static get LightSlateGray() { return XColor.LightSlateGray; }
    static get LightSteelBlue() { return XColor.LightSteelBlue; }
    static get LightYellow() { return XColor.LightYellow; }
    static get Lime() { return XColor.Lime; }
    static get LimeGreen() { return XColor.LimeGreen; }
    static get Linen() { return XColor.Linen; }
    static get Magenta() { return XColor.Magenta; }
    static get Maroon() { return XColor.Maroon; }
    static get MediumAquamarine() { return XColor.MediumAquamarine; }
    static get MediumBlue() { return XColor.MediumBlue; }
    static get MediumOrchid() { return XColor.MediumOrchid; }
    static get MediumPurple() { return XColor.MediumPurple; }
    static get MediumSeaGreen() { return XColor.MediumSeaGreen; }
    static get MediumSlateBlue() { return XColor.MediumSlateBlue; }
    static get MediumSpringGreen() { return XColor.MediumSpringGreen; }
    static get MediumTurquoise() { return XColor.MediumTurquoise; }
    static get MediumVioletRed() { return XColor.MediumVioletRed; }
    static get MidnightBlue() { return XColor.MidnightBlue; }
    static get MintCream() { return XColor.MintCream; }
    static get MistyRose() { return XColor.MistyRose; }
    static get Moccasin() { return XColor.Moccasin; }
    static get NavajoWhite() { return XColor.NavajoWhite; }
    static get Navy() { return XColor.Navy; }
    static get OldLace() { return XColor.OldLace; }
    static get Olive() { return XColor.Olive; }
    static get OliveDrab() { return XColor.OliveDrab; }
    static get Orange() { return XColor.Orange; }
    static get OrangeRed() { return XColor.OrangeRed; }
    static get Orchid() { return XColor.Orchid; }
    static get PaleGoldenrod() { return XColor.PaleGoldenrod; }
    static get PaleGreen() { return XColor.PaleGreen; }
    static get PaleTurquoise() { return XColor.PaleTurquoise; }
    static get PaleVioletRed() { return XColor.PaleVioletRed; }
    static get PapayaWhip() { return XColor.PapayaWhip; }
    static get PeachPuff() { return XColor.PeachPuff; }
    static get Peru() { return XColor.Peru; }
    static get Pink() { return XColor.Pink; }
    static get Plum() { return XColor.Plum; }
    static get PowderBlue() { return XColor.PowderBlue; }
    static get Purple() { return XColor.Purple; }
    static get Red() { return XColor.Red; }
    static get RosyBrown() { return XColor.RosyBrown; }
    static get RoyalBlue() { return XColor.RoyalBlue; }
    static get SaddleBrown() { return XColor.SaddleBrown; }
    static get Salmon() { return XColor.Salmon; }
    static get SandyBrown() { return XColor.SandyBrown; }
    static get SeaGreen() { return XColor.SeaGreen; }
    static get SeaShell() { return XColor.SeaShell; }
    static get Sienna() { return XColor.Sienna; }
    static get Silver() { return XColor.Silver; }
    static get SkyBlue() { return XColor.SkyBlue; }
    static get SlateBlue() { return XColor.SlateBlue; }
    static get SlateGray() { return XColor.SlateGray; }
    static get Snow() { return XColor.Snow; }
    static get SpringGreen() { return XColor.SpringGreen; }
    static get SteelBlue() { return XColor.SteelBlue; }
    static get Tan() { return XColor.Tan; }
    static get Teal() { return XColor.Teal; }
    static get Thistle() { return XColor.Thistle; }
    static get Tomato() { return XColor.Tomato; }
    static get Turquoise() { return XColor.Turquoise; }
    static get Violet() { return XColor.Violet; }
    static get Wheat() { return XColor.Wheat; }
    static get White() { return XColor.White; }
    static get WhiteSmoke() { return XColor.WhiteSmoke; }
    static get Yellow() { return XColor.Yellow; }
    static get YellowGreen() { return XColor.YellowGreen; }
}