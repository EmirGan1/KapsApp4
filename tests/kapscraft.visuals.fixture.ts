import { KapsCraftEngine } from '../src/games/kapscraft/engine';
import { ALL_ITEMS, BLOCK, ITEM } from '../src/games/kapscraft/blocks';
import { buildNewSavedWorld } from '../src/games/kapscraft/storage';
import { DEFAULT_SETTINGS } from '../src/games/kapscraft/types';
import { createProceduralAtlas, getItemIconDataUrl, getItemSpriteCanvas } from '../src/games/kapscraft/textures';

const w = window as any;
w.visuals = { ALL_ITEMS, getItemIconDataUrl, getItemSpriteCanvas, createProceduralAtlas };
if (location.search.includes('gallery')) {
  const atlas = createProceduralAtlas();
  document.body.style.cssText = 'background:#212936;color:white;font:12px system-ui;margin:16px;display:grid;grid-template-columns:repeat(12,1fr);gap:10px';
  for (const item of ALL_ITEMS) {
    const cell = document.createElement('div'); cell.style.cssText='text-align:center;background:#394354;padding:8px;min-height:84px;border-radius:8px';
    const img = new Image(); img.src=getItemIconDataUrl(item.id,atlas.atlasCanvas); img.width=56;img.height=56;img.style.imageRendering='pixelated';
    cell.append(img,document.createElement('br'),document.createTextNode(item.name));document.body.append(cell);
  }
} else {
  document.body.style.cssText='margin:0';
  const host=document.createElement('div');host.style.cssText='width:100vw;height:100vh';document.body.append(host);
  const engine = new KapsCraftEngine(host,{...DEFAULT_SETTINGS,renderDistance:2,musicEnabled:false,masterVolume:0,shadows:false},{onHudUpdate(){},onOpenBlockUi(){},onChatMessage(){},onPlayerDeath(){},onPointerLockChange(){}});
  engine.loadWorld(buildNewSavedWorld({name:'Visual test',seed:'kapscraft2026',worldType:'default',gameMode:'creative',difficulty:'peaceful',structures:true,bonusChest:false,allowCheats:true}));
  engine.setMode('playing');
  w.engine=engine;
  w.select=(id:number)=>{engine.inventory[0]={id,count:1};engine.selectHotbarSlot(0);engine.syncInventoryChanged();};
  w.select(BLOCK.GRASS);
  w.examples=[BLOCK.GRASS,BLOCK.OAK_LOG,BLOCK.GLASS,BLOCK.POPPY,ITEM.DIAMOND_SWORD,ITEM.IRON_PICKAXE,ITEM.WATER_BUCKET,ITEM.BREAD];
}
