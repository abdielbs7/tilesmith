export namespace mapio {
	
	export class AddTilesetParams {
	    mapData: mapjson.Map;
	    nextFirstGid: number;
	    tilesetImagePath: string;
	    tilesetImagePaths: string[];
	    tileWidth: number;
	    tileHeight: number;
	
	    static createFrom(source: any = {}) {
	        return new AddTilesetParams(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mapData = this.convertValues(source["mapData"], mapjson.Map);
	        this.nextFirstGid = source["nextFirstGid"];
	        this.tilesetImagePath = source["tilesetImagePath"];
	        this.tilesetImagePaths = source["tilesetImagePaths"];
	        this.tileWidth = source["tileWidth"];
	        this.tileHeight = source["tileHeight"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Bundle {
	    tileset: mapjson.Tileset;
	    tilesetImageDataUrl?: string;
	    tileImageUrls?: Record<string, string>;
	    imageSubdir?: string;
	
	    static createFrom(source: any = {}) {
	        return new Bundle(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tileset = this.convertValues(source["tileset"], mapjson.Tileset);
	        this.tilesetImageDataUrl = source["tilesetImageDataUrl"];
	        this.tileImageUrls = source["tileImageUrls"];
	        this.imageSubdir = source["imageSubdir"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AddTilesetResult {
	    mapData: mapjson.Map;
	    addedTileset: Bundle;
	
	    static createFrom(source: any = {}) {
	        return new AddTilesetResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mapData = this.convertValues(source["mapData"], mapjson.Map);
	        this.addedTileset = this.convertValues(source["addedTileset"], Bundle);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ApplyAutoMapParams {
	    mapData: mapjson.Map;
	    tilesets: mapjson.Tileset[];
	    ruleMapPath: string;
	
	    static createFrom(source: any = {}) {
	        return new ApplyAutoMapParams(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mapData = this.convertValues(source["mapData"], mapjson.Map);
	        this.tilesets = this.convertValues(source["tilesets"], mapjson.Tileset);
	        this.ruleMapPath = source["ruleMapPath"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AutoMapResult {
	    mapData: mapjson.Map;
	    rulesApplied: number;
	
	    static createFrom(source: any = {}) {
	        return new AutoMapResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mapData = this.convertValues(source["mapData"], mapjson.Map);
	        this.rulesApplied = source["rulesApplied"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class DeleteTilesetFilesParams {
	    mapPath: string;
	    source: string;
	    tileset: mapjson.Tileset;
	
	    static createFrom(source: any = {}) {
	        return new DeleteTilesetFilesParams(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mapPath = source["mapPath"];
	        this.source = source["source"];
	        this.tileset = this.convertValues(source["tileset"], mapjson.Tileset);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class EditorState {
	    mapData: mapjson.Map;
	    tilesets: Bundle[];
	
	    static createFrom(source: any = {}) {
	        return new EditorState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mapData = this.convertValues(source["mapData"], mapjson.Map);
	        this.tilesets = this.convertValues(source["tilesets"], Bundle);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Layout {
	    projectRoot: string;
	    tilesetsDir: string;
	    imagesDir: string;
	
	    static createFrom(source: any = {}) {
	        return new Layout(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.projectRoot = source["projectRoot"];
	        this.tilesetsDir = source["tilesetsDir"];
	        this.imagesDir = source["imagesDir"];
	    }
	}
	export class NewMapParams {
	    tilesetImagePath: string;
	    tilesetImagePaths: string[];
	    tileWidth: number;
	    tileHeight: number;
	    mapWidth: number;
	    mapHeight: number;
	
	    static createFrom(source: any = {}) {
	        return new NewMapParams(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tilesetImagePath = source["tilesetImagePath"];
	        this.tilesetImagePaths = source["tilesetImagePaths"];
	        this.tileWidth = source["tileWidth"];
	        this.tileHeight = source["tileHeight"];
	        this.mapWidth = source["mapWidth"];
	        this.mapHeight = source["mapHeight"];
	    }
	}
	export class RenameTilesetParams {
	    mapPath: string;
	    oldSource: string;
	    tileset: mapjson.Tileset;
	    newName: string;
	    newImageSubdir: string;
	    layout: Layout;
	
	    static createFrom(source: any = {}) {
	        return new RenameTilesetParams(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mapPath = source["mapPath"];
	        this.oldSource = source["oldSource"];
	        this.tileset = this.convertValues(source["tileset"], mapjson.Tileset);
	        this.newName = source["newName"];
	        this.newImageSubdir = source["newImageSubdir"];
	        this.layout = this.convertValues(source["layout"], Layout);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class RenameTilesetResult {
	    newSource: string;
	    newImage: string;
	
	    static createFrom(source: any = {}) {
	        return new RenameTilesetResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.newSource = source["newSource"];
	        this.newImage = source["newImage"];
	    }
	}

}

export namespace mapjson {
	
	export class Frame {
	    tileid: number;
	    duration: number;
	
	    static createFrom(source: any = {}) {
	        return new Frame(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tileid = source["tileid"];
	        this.duration = source["duration"];
	    }
	}
	export class Grid {
	    height: number;
	    orientation: string;
	    width: number;
	
	    static createFrom(source: any = {}) {
	        return new Grid(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.height = source["height"];
	        this.orientation = source["orientation"];
	        this.width = source["width"];
	    }
	}
	export class Property {
	    name: string;
	    type: string;
	    value: any;
	
	    static createFrom(source: any = {}) {
	        return new Property(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.type = source["type"];
	        this.value = source["value"];
	    }
	}
	export class ObjectText {
	    text: string;
	    color?: string;
	    pixelsize?: number;
	
	    static createFrom(source: any = {}) {
	        return new ObjectText(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.text = source["text"];
	        this.color = source["color"];
	        this.pixelsize = source["pixelsize"];
	    }
	}
	export class Object {
	    id: number;
	    name: string;
	    type: string;
	    x: number;
	    y: number;
	    width?: number;
	    height?: number;
	    rotation: number;
	    visible: boolean;
	    point?: boolean;
	    ellipse?: boolean;
	    gid?: number;
	    text?: ObjectText;
	    sourceLayerId?: number;
	    tileGroupId?: number;
	    tilesetSource?: string;
	    properties?: Property[];
	
	    static createFrom(source: any = {}) {
	        return new Object(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.type = source["type"];
	        this.x = source["x"];
	        this.y = source["y"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.rotation = source["rotation"];
	        this.visible = source["visible"];
	        this.point = source["point"];
	        this.ellipse = source["ellipse"];
	        this.gid = source["gid"];
	        this.text = this.convertValues(source["text"], ObjectText);
	        this.sourceLayerId = source["sourceLayerId"];
	        this.tileGroupId = source["tileGroupId"];
	        this.tilesetSource = source["tilesetSource"];
	        this.properties = this.convertValues(source["properties"], Property);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Layer {
	    data?: number[];
	    width: number;
	    height: number;
	    id: number;
	    opacity: number;
	    x: number;
	    y: number;
	    name: string;
	    type: string;
	    visible: boolean;
	    locked?: boolean;
	    objects?: Object[];
	    properties?: Property[];
	
	    static createFrom(source: any = {}) {
	        return new Layer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.data = source["data"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.id = source["id"];
	        this.opacity = source["opacity"];
	        this.x = source["x"];
	        this.y = source["y"];
	        this.name = source["name"];
	        this.type = source["type"];
	        this.visible = source["visible"];
	        this.locked = source["locked"];
	        this.objects = this.convertValues(source["objects"], Object);
	        this.properties = this.convertValues(source["properties"], Property);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TilesetRef {
	    firstgid: number;
	    source: string;
	
	    static createFrom(source: any = {}) {
	        return new TilesetRef(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.firstgid = source["firstgid"];
	        this.source = source["source"];
	    }
	}
	export class Map {
	    compressionlevel: number;
	    height: number;
	    width: number;
	    tilewidth: number;
	    nextlayerid: number;
	    nextobjectid: number;
	    tileheight: number;
	    infinite: boolean;
	    orientation: string;
	    renderorder: string;
	    tiledversion: string;
	    type: string;
	    version: string;
	    backgroundcolor?: string;
	    layers: Layer[];
	    tilesets: TilesetRef[];
	    properties?: Property[];
	
	    static createFrom(source: any = {}) {
	        return new Map(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.compressionlevel = source["compressionlevel"];
	        this.height = source["height"];
	        this.width = source["width"];
	        this.tilewidth = source["tilewidth"];
	        this.nextlayerid = source["nextlayerid"];
	        this.nextobjectid = source["nextobjectid"];
	        this.tileheight = source["tileheight"];
	        this.infinite = source["infinite"];
	        this.orientation = source["orientation"];
	        this.renderorder = source["renderorder"];
	        this.tiledversion = source["tiledversion"];
	        this.type = source["type"];
	        this.version = source["version"];
	        this.backgroundcolor = source["backgroundcolor"];
	        this.layers = this.convertValues(source["layers"], Layer);
	        this.tilesets = this.convertValues(source["tilesets"], TilesetRef);
	        this.properties = this.convertValues(source["properties"], Property);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class Shape {
	    x: number;
	    y: number;
	    width: number;
	    height: number;
	    ellipse?: boolean;
	    point?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Shape(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.ellipse = source["ellipse"];
	        this.point = source["point"];
	    }
	}
	export class TileObjectGroup {
	    type: string;
	    draworder: string;
	    objects?: Object[];
	
	    static createFrom(source: any = {}) {
	        return new TileObjectGroup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.draworder = source["draworder"];
	        this.objects = this.convertValues(source["objects"], Object);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Tile {
	    id: number;
	    image?: string;
	    imageheight?: number;
	    imagewidth?: number;
	    animation?: Frame[];
	    objectgroup?: TileObjectGroup;
	    properties?: Property[];
	
	    static createFrom(source: any = {}) {
	        return new Tile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.image = source["image"];
	        this.imageheight = source["imageheight"];
	        this.imagewidth = source["imagewidth"];
	        this.animation = this.convertValues(source["animation"], Frame);
	        this.objectgroup = this.convertValues(source["objectgroup"], TileObjectGroup);
	        this.properties = this.convertValues(source["properties"], Property);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TileGroup {
	    id?: number;
	    name: string;
	    tile: number;
	    width: number;
	    height: number;
	    collision?: Shape[];
	
	    static createFrom(source: any = {}) {
	        return new TileGroup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.tile = source["tile"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.collision = this.convertValues(source["collision"], Shape);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class WangTile {
	    tileid: number;
	    wangid: number[];
	
	    static createFrom(source: any = {}) {
	        return new WangTile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tileid = source["tileid"];
	        this.wangid = source["wangid"];
	    }
	}
	export class WangColor {
	    name: string;
	    color: string;
	    tile: number;
	    probability: number;
	
	    static createFrom(source: any = {}) {
	        return new WangColor(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.color = source["color"];
	        this.tile = source["tile"];
	        this.probability = source["probability"];
	    }
	}
	export class WangSet {
	    name: string;
	    type: string;
	    tile: number;
	    colors: WangColor[];
	    wangtiles: WangTile[];
	
	    static createFrom(source: any = {}) {
	        return new WangSet(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.type = source["type"];
	        this.tile = source["tile"];
	        this.colors = this.convertValues(source["colors"], WangColor);
	        this.wangtiles = this.convertValues(source["wangtiles"], WangTile);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Tileset {
	    columns: number;
	    grid?: Grid;
	    margin: number;
	    name: string;
	    spacing: number;
	    tilecount: number;
	    tiledversion: string;
	    tileheight: number;
	    tiles?: Tile[];
	    tilewidth: number;
	    type: string;
	    version: string;
	    image?: string;
	    imagewidth?: number;
	    imageheight?: number;
	    wangsets?: WangSet[];
	    tilegroups?: TileGroup[];
	    nextTileGroupId?: number;
	
	    static createFrom(source: any = {}) {
	        return new Tileset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.columns = source["columns"];
	        this.grid = this.convertValues(source["grid"], Grid);
	        this.margin = source["margin"];
	        this.name = source["name"];
	        this.spacing = source["spacing"];
	        this.tilecount = source["tilecount"];
	        this.tiledversion = source["tiledversion"];
	        this.tileheight = source["tileheight"];
	        this.tiles = this.convertValues(source["tiles"], Tile);
	        this.tilewidth = source["tilewidth"];
	        this.type = source["type"];
	        this.version = source["version"];
	        this.image = source["image"];
	        this.imagewidth = source["imagewidth"];
	        this.imageheight = source["imageheight"];
	        this.wangsets = this.convertValues(source["wangsets"], WangSet);
	        this.tilegroups = this.convertValues(source["tilegroups"], TileGroup);
	        this.nextTileGroupId = source["nextTileGroupId"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	

}

export namespace project {
	
	export class Project {
	    name: string;
	    tilesetsDir: string;
	    imagesDir: string;
	    mapPath?: string;
	
	    static createFrom(source: any = {}) {
	        return new Project(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.tilesetsDir = source["tilesetsDir"];
	        this.imagesDir = source["imagesDir"];
	        this.mapPath = source["mapPath"];
	    }
	}
	export class State {
	    project: Project;
	    path: string;
	    rootDir: string;
	
	    static createFrom(source: any = {}) {
	        return new State(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.project = this.convertValues(source["project"], Project);
	        this.path = source["path"];
	        this.rootDir = source["rootDir"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace settings {
	
	export class Settings {
	    language: string;
	    dark: boolean;
	    accent: string;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.language = source["language"];
	        this.dark = source["dark"];
	        this.accent = source["accent"];
	    }
	}

}

