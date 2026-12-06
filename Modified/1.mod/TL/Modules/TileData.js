const Main = new NativeClass('Terraria', 'Main');
const TileDataNC = new NativeClass('Terraria', 'TileData');
const WorldGen = new NativeClass('Terraria', 'WorldGen');

export class TileData {
    x = 0;
    y = 0;
    offset = 0;

    constructor(x, y) {
        this.Initialize(x, y);
    }

    Initialize(x, y) {
        this.x = x;
        this.y = y;
        this.offset = y * Main.maxTilesX + x;
    }

    get tile() { return Main.tile.get_Item(this.x, this.y); }

    get type() { return TileDataNC['ushort GetType(int tileIndex)'](this.offset); }
    set type(value) { TileDataNC['void SetType(int tileIndex, ushort newType)'](this.offset, value); }

    get wall() { return TileDataNC['ushort GetWall(int tileIndex)'](this.offset); }
    set wall(value) { TileDataNC['void SetWall(int tileIndex, ushort wall)'](this.offset, value); }

    get sHeader() { return TileDataNC['short GetSHeader(int tileIndex)'](this.offset); }
    set sHeader(value) { TileDataNC['void SetSHeader(int tileIndex, short sHeader)'](this.offset, value); }

    get frameX() { return TileDataNC['short GetFrameX(int tileIndex)'](this.offset); }
    set frameX(value) { TileDataNC['void SetFrameX(int tileIndex, short frameX)'](this.offset, value); }

    get frameY() { return TileDataNC['short GetFrameY(int tileIndex)'](this.offset); }
    set frameY(value) { TileDataNC['void SetFrameY(int tileIndex, short frameY)'](this.offset, value); }

    get bHeader() { return TileDataNC['byte GetBHeader(int tileIndex)'](this.offset); }
    set bHeader(value) { TileDataNC['void SetBHeader(int tileIndex, byte bHeader)'](this.offset, value); }

    get bHeader2() { return TileDataNC['byte GetBHeader2(int tileIndex)'](this.offset); }
    set bHeader2(value) { TileDataNC['void SetBHeader2(int tileIndex, byte bHeader2)'](this.offset, value); }

    get bHeader3() { return TileDataNC['byte GetBHeader3(int tileIndex)'](this.offset); }
    set bHeader3(value) { TileDataNC['void SetBHeader3(int tileIndex, byte bHeader3)'](this.offset, value); }

    get liquid() { return TileDataNC['byte GetLiquid(int tileIndex)'](this.offset); }
    set liquid(value) { TileDataNC['void SetLiquid(int tileIndex, byte liquid)'](this.offset, value); }

    ClearEverything() { TileDataNC['void ClearEverything(int tileIndex)'](this.offset); }
    SetEverything(tileType, tileSHeader, frameX, frameY, tileBHeader, tileBHeader2, tileBHeader3, wall, liquid) {
        TileDataNC['void SetEverything(int tileIndex, ushort tileType, short tileSHeader, short frameX, short frameY, byte tileBHeader, byte tileBHeader2, byte tileBHeader3, byte wall, byte liquid)'
        ](this.offset, tileType, tileSHeader, frameX, frameY, tileBHeader, tileBHeader2, tileBHeader3, wall, liquid);
    }

    get isSolid() { return WorldGen['bool SolidTile(short tileSHeader, ushort tileType)'](this.sHeader, this.type); }
    get isSolidOrSloped() { return WorldGen['bool SolidOrSlopedTile(int x, int y)'](this.x, this.y); }
}