// Hollowmere model catalog: every model a map can place, with its normal size and path rules.
// Shared by the map editor and the game. All models are CC0 (Quaternius, KayKit); see assets/CREDITS.txt.
//
// block:      'box' (tiles under the footprint), 'tile' (tile under its centre), 'none'
// walkAround: freestanding, fine in open space (you can walk all the way round it)
// onWater:    sits on the water surface;  surface: walkable top (docks, bridges)
// skill:      default skill spot data;    vary: editor adds a random turn and size when placing
const K = (n) => './assets/kit/' + n + '.gltf';
const H = (n) => './assets/hex/' + n + '.gltf';
const F = (n) => './assets/furn/' + n + '.gltf';
const V = (n) => './assets/village/' + n + '.glb';
const N = (n) => './assets/nature/' + n + '.glb';

const OAK = { type: 'woodcutting', resource: 'oak', level: 1, xp: 25, respawnTicks: 40 };
export const CATEGORIES = ['Trees & plants', 'Rocks', 'Town props', 'Market & camp', 'Furniture', 'Building parts', 'Water & docks', 'Lights', 'Skill spots'];

export const MODELS = [
  // Trees & plants
  { model: 'CommonTree_1', label: 'Oak tree', cat: 'Trees & plants', file: N('CommonTree_1'), scale: 1.7, block: 'tile', walkAround: true, vary: true, skill: OAK },
  { model: 'CommonTree_2', label: 'Oak tree (round)', cat: 'Trees & plants', file: N('CommonTree_2'), scale: 1.7, block: 'tile', walkAround: true, vary: true, skill: OAK },
  { model: 'CommonTree_4', label: 'Oak tree (tall)', cat: 'Trees & plants', file: N('CommonTree_4'), scale: 1.7, block: 'tile', walkAround: true, vary: true, skill: OAK },
  { model: 'CommonTree_5', label: 'Oak tree (wide)', cat: 'Trees & plants', file: N('CommonTree_5'), scale: 1.7, block: 'tile', walkAround: true, vary: true, skill: OAK },
  { model: 'PineTree_2', label: 'Pine tree', cat: 'Trees & plants', file: N('PineTree_2'), scale: 1.8, block: 'tile', walkAround: true, vary: true },
  { model: 'PineTree_3', label: 'Pine tree (tall)', cat: 'Trees & plants', file: N('PineTree_3'), scale: 1.8, block: 'tile', walkAround: true, vary: true },
  { model: 'Willow_1', label: 'Willow tree', cat: 'Trees & plants', file: N('Willow_1'), scale: 1.8, block: 'tile', walkAround: true, vary: true },
  { model: 'TreeStump', label: 'Tree stump', cat: 'Trees & plants', file: N('TreeStump'), scale: 0.8, block: 'tile', walkAround: true, vary: true },
  { model: 'Bush_1', label: 'Bush', cat: 'Trees & plants', file: N('Bush_1'), scale: 1.1, block: 'tile', walkAround: true, vary: true },
  { model: 'Bush_2', label: 'Bush (low)', cat: 'Trees & plants', file: N('Bush_2'), scale: 1.1, block: 'tile', walkAround: true, vary: true },
  { model: 'BushBerries_1', label: 'Berry bush', cat: 'Trees & plants', file: N('BushBerries_1'), scale: 1.1, block: 'tile', walkAround: true, vary: true },
  { model: 'Flowers', label: 'Flowers', cat: 'Trees & plants', file: N('Flowers'), scale: 1, block: 'none', vary: true },
  { model: 'Grass', label: 'Grass tuft', cat: 'Trees & plants', file: N('Grass'), scale: 1, block: 'none', vary: true },
  { model: 'Grass_Short', label: 'Short grass', cat: 'Trees & plants', file: N('Grass_Short'), scale: 1, block: 'none', vary: true },
  { model: 'Plant_1', label: 'Fern', cat: 'Trees & plants', file: N('Plant_1'), scale: 1, block: 'none', vary: true },
  { model: 'PropVine1', label: 'Wall vine', cat: 'Trees & plants', file: K('PropVine1'), scale: 1, block: 'none' },
  { model: 'PropVine5', label: 'Wall vine (big)', cat: 'Trees & plants', file: K('PropVine5'), scale: 1, block: 'none' },
  // Rocks
  { model: 'Rock_Moss_1', label: 'Mossy boulder', cat: 'Rocks', file: N('Rock_Moss_1'), scale: 2, block: 'box', walkAround: true, vary: true },
  { model: 'Rock_Moss_3', label: 'Mossy rocks', cat: 'Rocks', file: N('Rock_Moss_3'), scale: 2.1, block: 'box', walkAround: true, vary: true },
  { model: 'Rock_1', label: 'Boulder', cat: 'Rocks', file: N('Rock_1'), scale: 2, block: 'box', walkAround: true, vary: true },
  { model: 'rock_single_C', label: 'Stone', cat: 'Rocks', file: H('rock_single_C'), scale: 3.2, block: 'box', walkAround: true, vary: true },
  { model: 'rock_single_D', label: 'Flat stone', cat: 'Rocks', file: H('rock_single_D'), scale: 3.2, block: 'box', walkAround: true, vary: true },
  { model: 'rock_single_E', label: 'Rock pile', cat: 'Rocks', file: H('rock_single_E'), scale: 3.2, block: 'box', walkAround: true, vary: true },
  { model: 'WoodLog', label: 'Fallen log', cat: 'Rocks', file: N('WoodLog'), scale: 1.3, block: 'box', walkAround: true },
  // Town props
  { model: 'Well', label: 'Well', cat: 'Town props', file: V('Well'), scale: 2.2, block: 'box', walkAround: true },
  { model: 'Bench_1', label: 'Bench', cat: 'Town props', file: V('Bench_1'), scale: 3, block: 'box' },
  { model: 'Barrel', label: 'Barrel', cat: 'Town props', file: V('Barrel'), scale: 5, block: 'box', vary: true },
  { model: 'Crate', label: 'Crate', cat: 'Town props', file: V('Crate'), scale: 5, block: 'box', vary: true },
  { model: 'PropCrate', label: 'Big crate', cat: 'Town props', file: K('PropCrate'), scale: 0.9, block: 'box', vary: true },
  { model: 'crate_long_A', label: 'Long crate', cat: 'Town props', file: H('crate_long_A'), scale: 3.2, block: 'box' },
  { model: 'Cart', label: 'Hand cart', cat: 'Town props', file: V('Cart'), scale: 2.4, block: 'box' },
  { model: 'PropWagon', label: 'Wagon', cat: 'Town props', file: K('PropWagon'), scale: 1, block: 'box' },
  { model: 'wheelbarrow', label: 'Wheelbarrow', cat: 'Town props', file: H('wheelbarrow'), scale: 3.4, block: 'box' },
  { model: 'Hay', label: 'Hay bale', cat: 'Town props', file: V('Hay'), scale: 4, block: 'box' },
  { model: 'Bags', label: 'Sacks', cat: 'Town props', file: V('Bags'), scale: 3.2, block: 'box' },
  { model: 'sack', label: 'Sack', cat: 'Town props', file: H('sack'), scale: 4.5, block: 'box' },
  { model: 'bucket_water', label: 'Bucket', cat: 'Town props', file: H('bucket_water'), scale: 3, block: 'none' },
  { model: 'Cauldron', label: 'Cauldron', cat: 'Town props', file: V('Cauldron'), scale: 3, block: 'box' },
  { model: 'flag_red', label: 'Red banner', cat: 'Town props', file: H('flag_red'), scale: 5, block: 'tile', walkAround: true },
  { model: 'flag_blue', label: 'Blue banner', cat: 'Town props', file: H('flag_blue'), scale: 5, block: 'tile', walkAround: true },
  { model: 'PropWoodenFenceSingle', label: 'Garden fence', cat: 'Town props', file: K('PropWoodenFenceSingle'), scale: 1, block: 'box' },
  { model: 'Fence', label: 'Fence', cat: 'Town props', file: V('Fence'), scale: 2.5, block: 'box' },
  { model: 'fence_wood_straight', label: 'Rail fence', cat: 'Town props', file: H('fence_wood_straight'), scale: 2, block: 'box' },
  { model: 'pallet', label: 'Pallet', cat: 'Town props', file: H('pallet'), scale: 3.2, block: 'none' },
  { model: 'resource_lumber', label: 'Lumber pile', cat: 'Town props', file: H('resource_lumber'), scale: 3, block: 'box' },
  // Market & camp
  { model: 'MarketStand_1', label: 'Market stall', cat: 'Market & camp', file: V('MarketStand_1'), scale: 2.6, block: 'box' },
  { model: 'MarketStand_2', label: 'Market stall (awning)', cat: 'Market & camp', file: V('MarketStand_2'), scale: 2.6, block: 'box' },
  { model: 'tent', label: 'Tent', cat: 'Market & camp', file: H('tent'), scale: 4.5, block: 'box' },
  { model: 'Bonfire_Lit', label: 'Campfire', cat: 'Market & camp', file: V('Bonfire_Lit'), scale: 3, block: 'box', walkAround: true, glow: [0, 0.6, 0, 2.2, 0.9] },
  { model: 'weaponrack', label: 'Weapon rack', cat: 'Market & camp', file: H('weaponrack'), scale: 3.2, block: 'box' },
  { model: 'target', label: 'Archery target', cat: 'Market & camp', file: H('target'), scale: 3.2, block: 'box' },
  // Furniture (KayKit, placed inside buildings)
  { model: 'table_medium', label: 'Table', cat: 'Furniture', file: F('table_medium'), scale: 0.62, block: 'box' },
  { model: 'table_small', label: 'Small table', cat: 'Furniture', file: F('table_small'), scale: 0.7, block: 'box' },
  { model: 'chair_A_wood', label: 'Chair', cat: 'Furniture', file: F('chair_A_wood'), scale: 0.75, block: 'none' },
  { model: 'chair_stool_wood', label: 'Stool', cat: 'Furniture', file: F('chair_stool_wood'), scale: 0.7, block: 'none' },
  { model: 'chair_stool', label: 'Bar stool', cat: 'Furniture', file: F('chair_stool'), scale: 0.7, block: 'none' },
  { model: 'bed_single_A', label: 'Bed', cat: 'Furniture', file: F('bed_single_A'), scale: 0.62, block: 'box' },
  { model: 'bed_double_A', label: 'Double bed', cat: 'Furniture', file: F('bed_double_A'), scale: 0.7, block: 'box' },
  { model: 'shelf_B_large_decorated', label: 'Shelves', cat: 'Furniture', file: F('shelf_B_large_decorated'), scale: 0.8, block: 'none' },
  { model: 'cabinet_medium_decorated', label: 'Cabinet', cat: 'Furniture', file: F('cabinet_medium_decorated'), scale: 0.75, block: 'box' },
  { model: 'kitchencounter_straight_A', label: 'Counter (1 m)', cat: 'Furniture', file: F('kitchencounter_straight_A'), scale: [0.5, 0.95, 0.42], block: 'tile' },
  { model: 'rug_rectangle_A', label: 'Rug', cat: 'Furniture', file: F('rug_rectangle_A'), scale: 0.8, block: 'none' },
  { model: 'rug_oval_A', label: 'Round rug', cat: 'Furniture', file: F('rug_oval_A'), scale: 0.8, block: 'none' },
  { model: 'book_set', label: 'Books', cat: 'Furniture', file: F('book_set'), scale: 0.75, block: 'none' },
  { model: 'lamp_table', label: 'Table lamp', cat: 'Furniture', file: F('lamp_table'), scale: 0.75, block: 'none' },
  { model: 'crate_carrots', label: 'Crate of carrots', cat: 'Furniture', file: F('crate_carrots'), scale: 0.42, block: 'box' },
  { model: 'crate_potatoes', label: 'Crate of potatoes', cat: 'Furniture', file: F('crate_potatoes'), scale: 0.42, block: 'box' },
  { model: 'jar_A_large', label: 'Big jar', cat: 'Furniture', file: F('jar_A_large'), scale: 0.6, block: 'none' },
  { model: 'jar_B_medium', label: 'Jar', cat: 'Furniture', file: F('jar_B_medium'), scale: 0.6, block: 'none' },
  { model: 'pot_A_stew', label: 'Stew pot', cat: 'Furniture', file: F('pot_A_stew'), scale: 0.45, block: 'none' },
  // Building parts (Quaternius modular kit, 2 m wide pieces, for walls and ruins outside the building tool)
  { model: 'WallUnevenBrickStraight', label: 'Stone wall', cat: 'Building parts', file: K('WallUnevenBrickStraight'), scale: 1, block: 'box', snap: 1 },
  { model: 'WallUnevenBrickDoorRound', label: 'Stone wall with door', cat: 'Building parts', file: K('WallUnevenBrickDoorRound'), scale: 1, block: 'none', snap: 1 },
  { model: 'WallUnevenBrickWindowWideRound', label: 'Stone wall with window', cat: 'Building parts', file: K('WallUnevenBrickWindowWideRound'), scale: 1, block: 'box', snap: 1 },
  { model: 'WallPlasterStraightBase', label: 'Plaster wall', cat: 'Building parts', file: K('WallPlasterStraightBase'), scale: 1, block: 'box', snap: 1 },
  { model: 'WallPlasterWoodGrid', label: 'Timber wall', cat: 'Building parts', file: K('WallPlasterWoodGrid'), scale: 1, block: 'box', snap: 1 },
  { model: 'WallPlasterDoorFlat', label: 'Plaster wall with door', cat: 'Building parts', file: K('WallPlasterDoorFlat'), scale: 1, block: 'none', snap: 1 },
  { model: 'WallPlasterWindowWideFlat', label: 'Plaster wall with window', cat: 'Building parts', file: K('WallPlasterWindowWideFlat'), scale: 1, block: 'box', snap: 1 },
  { model: 'CornerExteriorBrick', label: 'Stone corner', cat: 'Building parts', file: K('CornerExteriorBrick'), scale: 1, block: 'tile', snap: 1 },
  { model: 'CornerExteriorWideWood', label: 'Wood corner post', cat: 'Building parts', file: K('CornerExteriorWideWood'), scale: 1, block: 'tile', snap: 1 },
  { model: 'FloorBrick', label: 'Brick floor (2 m)', cat: 'Building parts', file: K('FloorBrick'), scale: 1, block: 'none', snap: 1 },
  { model: 'FloorWoodDark', label: 'Wood floor (2 m)', cat: 'Building parts', file: K('FloorWoodDark'), scale: 1, block: 'none', snap: 1 },
  { model: 'StairsExteriorStraight', label: 'Outside stairs', cat: 'Building parts', file: K('StairsExteriorStraight'), scale: 1, block: 'box', snap: 1 },
  { model: 'PropChimney', label: 'Chimney', cat: 'Building parts', file: K('PropChimney'), scale: 1, block: 'box' },
  { model: 'PropSupport', label: 'Wooden brace', cat: 'Building parts', file: K('PropSupport'), scale: 1, block: 'none' },
  // Water & docks
  { model: 'dock', label: 'Dock planks (2 x 2 m)', cat: 'Water & docks', builtin: 'dock', scale: 1, block: 'none', surface: true, onWater: true, snap: 1, yOffset: 0.44 },
  { model: 'Lilypad', label: 'Lily pad', cat: 'Water & docks', file: N('Lilypad'), scale: 1.4, block: 'none', onWater: true, vary: true },
  { model: 'waterlily_A', label: 'Water lily', cat: 'Water & docks', file: H('waterlily_A'), scale: 3, block: 'none', onWater: true, vary: true },
  { model: 'waterplant_A', label: 'Reeds', cat: 'Water & docks', file: H('waterplant_A'), scale: 3, block: 'none', onWater: true, vary: true },
  // Lights
  { model: 'lamp_post', label: 'Lamp post', cat: 'Lights', builtin: 'lamp_post', scale: 1, block: 'tile', walkAround: true },
  { model: 'lantern', label: 'Wall lantern', cat: 'Lights', builtin: 'lantern', scale: 1, block: 'none', yOffset: 2.35 },
  // Skill spots
  { model: 'fishing_spot', label: 'Fishing spot', cat: 'Skill spots', builtin: 'fishing_spot', scale: 1, block: 'none', onWater: true, skill: { type: 'fishing', resource: 'shrimp', level: 1, xp: 10, respawnTicks: 0 } },
  { model: 'mining_rock', label: 'Mining rock (copper)', cat: 'Skill spots', file: H('rock_single_E'), scale: 2.6, block: 'tile', walkAround: true, vary: true, skill: { type: 'mining', resource: 'copper', level: 1, xp: 17, respawnTicks: 8 } },
  { model: 'oak_spot', label: 'Oak tree (woodcutting)', cat: 'Skill spots', file: N('CommonTree_1'), scale: 1.7, block: 'tile', walkAround: true, vary: true, skill: OAK }
];

// Characters for spawns. height in metres.
export const CHARACTERS = [
  { model: 'skeleton', label: 'Skeleton', file: './assets/people/skeleton.glb', height: 1.75, kind: 'monster', level: 3, palette: { Skeleton: '#d9cfb3' } },
  { model: 'banker', label: 'Banker', file: './assets/people/banker.glb', height: 1.78, kind: 'npc', role: 'bank', palette: { Shirt: '#2f4266', Pants: '#2b2b35', Shoes: '#1d1814', Skin: '#c48b62', Hair: '#3c3c3c', TieTexture: '#a8342e', Details: '#d8c27a', Eyes: '#1b1b1b' } },
  { model: 'mira', label: 'Shopkeeper', file: './assets/people/mira.glb', height: 1.7, kind: 'npc', role: 'shop', palette: { Dress: '#6b3f7c', Skin: '#e0ae88', Hair: '#8c4b1d', Shoes: '#3b2617', Eyes: '#1b1b1b' } },
  { model: 'hero', label: 'Villager', file: './assets/people/hero.glb', height: 1.8, kind: 'npc', role: 'talk', palette: { Shirt: '#3f6b3a', Shirt2: '#7a5634', Pants: '#4c3d2b', Shoes: '#2d2219', Socks: '#6b5a44', Skin: '#d6a27a', Hair: '#5a3a1c', Hair2: '#4a2f17', Eyes: '#1b1b1b' } }
];

// Building kit pieces the building builder needs (in addition to catalog models).
export const BUILDING_KIT = ['WallUnevenBrickStraight', 'WallUnevenBrickDoorRound', 'WallUnevenBrickWindowWideRound', 'WallPlasterStraightBase', 'WallPlasterDoorFlat', 'WallPlasterWindowWideFlat',
  'WallPlasterWoodGrid', 'WallPlasterDoorRound', 'WallPlasterWindowThinRound', 'CornerExteriorWood', 'CornerExteriorWideWood', 'CornerExteriorBrick', 'WindowWideFlat1', 'WindowShuttersWideFlatOpen',
  'FloorBrick', 'FloorWoodDark', 'FloorWoodLight', 'FloorUnevenBrick', 'RoofRoundTiles4x4', 'RoofRoundTiles4x6', 'RoofRoundTiles6x6', 'RoofRoundTiles6x8', 'RoofRoundTiles8x8',
  'RoofFrontBrick4', 'RoofFrontBrick6', 'RoofFrontBrick8', 'DoorFrameRoundBrick', 'DoorFrameFlatWoodDark', 'Door1Round', 'Door1Flat', 'WindowWideRound1', 'WindowThinRound1',
  'WindowShuttersWideRoundOpen', 'WindowShuttersThinRoundOpen', 'WallBottomCover', 'PropChimney', 'PropSupport'].map((n) => ({ model: n, file: K(n) }));

export const BY_MODEL = Object.fromEntries(MODELS.map((m) => [m.model, m]));
export const CHAR_BY_MODEL = Object.fromEntries(CHARACTERS.map((c) => [c.model, c]));
