import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const open = html.lastIndexOf('<script>');
assert.ok(open >= 0, 'inline game script should exist');
const startScript = open + '<script>'.length;
const endScript = html.indexOf('</script>', startScript);
assert.ok(endScript > startScript, 'inline game script should close');
const source = html.slice(startScript, endScript);

test('game JavaScript parses', () => {
  assert.doesNotThrow(() => new vm.Script(source));
});

function normalize(input) {
  const start = source.indexOf('function normalizeState(){');
  const end = source.indexOf('\nnormalizeState();', start);
  assert.ok(start >= 0 && end > start, 'normalizer should exist');
  const fn = source.slice(start, end);
  const state = {
    cash:500,bank:0,joint:0,safe:0,hp:100,hap:70,age:18,day:1,dayT:360,
    wanted:0,ownCar:0,edu:0,hlvl:0,house:0,gun:0,jobLvl:1,preg:0,stay:0,
    wifeShopping:0,fridge:{},inv:{},hold:{},px:{},fam:{},cost:{},
    groceryList:[],kids:[],biz:[],homes:[],spouse:null,job:'Unemployed',
    ...input
  };
  return new Function('S', fn + '; normalizeState(); return S;')(state);
}

test('invalid numeric save values are clamped to safe ranges', () => {
  const s = normalize({cash:'NaN',hp:999,hap:-50,wanted:99,ownCar:88,edu:-3,dayT:9000});
  assert.equal(s.cash,500);
  assert.equal(s.hp,100);
  assert.equal(s.hap,0);
  assert.equal(s.wanted,5);
  assert.equal(s.ownCar,2);
  assert.equal(s.edu,0);
  assert.equal(s.dayT,1439.999);
});

test('prototype-pollution keys are discarded from save maps', () => {
  const s = normalize({
    inv: JSON.parse('{"__proto__":{"polluted":true},"constructor":9,"Phone":2}'),
    hold: JSON.parse('{"__proto__":{"polluted":true},"ACME":3}')
  });
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(s.inv.Phone, 2);
  assert.equal(s.inv.__proto__, undefined);
  assert.equal(s.hold.ACME, 3);
  assert.equal(s.hold.__proto__, undefined);
});

test('malformed collections are normalized and bounded', () => {
  const s = normalize({kids:{},biz:'bad',homes:[null,{x:10,z:20,c:0xffffff}],groceryList:['milk','unknown']});
  assert.deepEqual(s.kids, []);
  assert.deepEqual(s.biz, []);
  assert.equal(s.homes.length, 1);
  assert.deepEqual(s.groceryList, ['milk']);
});

test('save loading only copies known state keys', () => {
  assert.ok(source.includes('for(const k of Object.keys(S)){if(Object.prototype.hasOwnProperty.call(p,k))S[k]=p[k]}'));
  assert.ok(!source.includes('S=Object.assign(S,p)'));
});

test('menu actions re-evaluate current conditions before execution', () => {
  assert.ok(source.includes('items=cur?cur.m():[]'));
  assert.ok(source.includes("if(!item||item[2]||typeof item[1]!=='function'"));
  assert.ok(source.includes('label.innerHTML=safeHTML(String(item[0]))'));
  assert.ok(source.includes('b.textContent.trim()!==label.content.textContent.trim()'));
});

test('safe inline styles reject CSS URL and script-like payloads', () => {
  const start = source.indexOf('function safeStyle(value){');
  const end = source.indexOf('function safeHTML(', start);
  assert.ok(start >= 0 && end > start, 'style sanitizer should exist');
  const safeStyle = new Function(source.slice(start, end) + '; return safeStyle;')();
  assert.equal(safeStyle('font-size:12px;color:#fff;background:url(https://evil.test/x)'), 'font-size:12px;color:#fff');
  assert.equal(safeStyle('position:fixed;z-index:9999;behavior:expression(alert(1))'), 'position:fixed;z-index:9999');
});

test('fridge save data only retains known grocery keys', () => {
  const s = normalize({fridge:{milk:3,unknown:999,__proto__:{polluted:true}}});
  assert.equal(s.fridge.milk, 3);
  assert.equal(s.fridge.unknown, undefined);
  assert.equal(Object.keys(s.fridge).length, 8);
});

test('family growth is bounded at 50 children', () => {
  assert.ok(source.includes('S.kids.length>=50'));
});

test('saved maps have a bounded number of short keys', () => {
  const map = Object.fromEntries(Array.from({length:150}, (_, i) => ['item-'+i, 1]));
  const s = normalize({inv:map});
  assert.equal(Object.keys(s.inv).length, 100);
  assert.ok(Object.keys(s.inv).every(k => k.length <= 40));
});

test('pregnancy cannot exceed the family-size cap', () => {
  assert.ok(source.includes('if(S.kids.length<50)'));
  assert.ok(source.includes('Family limit reached; no baby was added.'));
});

test('dynamic UI rendering uses a restrictive element and attribute allowlist', () => {
  assert.ok(source.includes("const allowed=new Set(['DIV','BR','B','STRONG','I','EM','SPAN','H3','H4','BUTTON'])"));
  assert.ok(source.includes("k==='disabled'"));
});

test('roulette uses the correct 18 red pockets', () => {
  assert.ok(source.includes('if([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36].includes(n))'));
});

test('E interactions detect nearby buildings and NPCs, including touch controls', () => {
  assert.ok(source.includes("new KeyboardEvent('keydown',{key:k,bubbles:true})"),
    'touch E button must bubble its synthetic key event to the window handler');
  assert.ok(source.includes('let buildingDist=16;for(const p of P)'),
    'building interaction should work from the surrounding area, not one exact doorway point');
  assert.ok(source.includes('nearNpc=null;let npcDist=4.5;for(const a of npcs.concat(bots))'),
    'nearby pedestrians and named characters should be interactable');
  assert.ok(source.includes("m:()=>npcMenu(nearNpc)"),
    'E should open an NPC conversation menu');
});


test('expanded city bounds, navigation grid and buildable plots stay in sync', () => {
  assert.ok(source.includes('new THREE.PlaneGeometry(520,520)'));
  assert.ok(source.includes('const C=Array.from({length:6},(_,i)=>(i-2.5)*80)'));
  assert.ok(source.includes('Math.max(-6,Math.min(6,Math.round(x/40)))'));
  assert.ok(source.includes('Math.abs(m[0])>6||Math.abs(m[1])>6'));
  assert.ok(source.includes('me.position.x=Math.max(-236,Math.min(236,me.position.x))'));
  assert.ok(source.includes('S.homes.slice(0,24)'));
  assert.ok(source.includes('Maximum 24 houses reached.'));
  assert.ok(source.includes('Choose a clear open plot, away from roads and buildings.'));
});

test('named NPCs have distinct personalities, jobs, bonds and changing goals', () => {
  assert.ok(source.includes("personalities=['friendly','cautious','ambitious','playful','quiet','bold','kind','curious']"));
  assert.ok(source.includes("jobs=['shopkeeper','student','driver','nurse','builder','artist','security guard','musician']"));
  assert.ok(source.includes('bond:0,goal:'));
  assert.ok(source.includes('brain.bond=Math.min(100,brain.bond+dt*.12)'));
  assert.ok(source.includes("brain.goal=['work','social','rest','errand']"));
});

test('NPC relationship memory is bounded and persisted locally', () => {
  assert.ok(source.includes("localStorage.getItem('cityNpcMemory')"));
  assert.ok(source.includes("localStorage.setItem('cityNpcMemory',JSON.stringify(out))"));
  assert.ok(source.includes("visits:Math.max(0,Math.min(10000"));
  assert.ok(source.includes("npcMemory[a.name]={bond:brain.bond,visits:brain.visits,lastDay:S.day}"));
});

test('city overview map declutters points and reduces road dominance', () => {
  assert.ok(source.includes("const C=Array.from({length:6},(_,i)=>(i-2.5)*80)"));
  assert.ok(source.includes("mx.lineWidth=9"));
  assert.ok(source.includes("x.lineWidth=9"));
  assert.ok(source.includes("z=important?13:5"));
  assert.ok(source.includes("z=important?8:3"));
});

test('wife stays outside the complete house footprint and recovers if spawned inside', () => {
  assert.ok(source.includes("function homeSpot(){const h=S.homes[0];if(h)return{x:h.x,z:h.z+9,b:null}"));
  assert.ok(source.includes("half:11"));
  assert.ok(source.includes("function bAt(p){return IN.find(q=>Math.abs(p.x-q.x)<(q.half||q.r||10)"));
  assert.ok(source.includes("if(bAt(g.position))g.position.set(home.x,0,home.z)"));
  assert.ok(source.includes("walkTo(wife,h.x,h.z,bAt(h)||null,6,dt)"));
  assert.ok(source.includes("inside.half||inside.r||5"));
});

test('wife waiting at home settles instead of looping outside the door', () => {
  // bAt() only reports the footprint core, so standing on the doorstep used to
  // leave her oscillating; the stay-home branch must resolve the doorway.
  assert.ok(source.includes('const doorZ=inside.z+(inside.half||inside.r||5)'),
    'an inside wife walks to the doorway instead of being teleported out');
  assert.ok(source.includes('walkTo(wife,h.x,h.z,bAt(h)||null,6,dt)'),
    'the stay-home walk must know the home footprint so walkTo uses its door offset');
  assert.ok(source.includes('const hb=bAt({x:h.x,z:h.z-(h.b===null?6:0)})'),
    'the solid default Home has no doorway; its footprint must still be found');
  assert.ok(source.includes('const trySpots=[[hb.x,hb.z+hb.half+2.2]'),
    'she must settle in a spot clear of walls when there is no doorway');
  assert.ok(!source.includes('wp.x=inside.x;wp.z=inside.z+(inside.half||inside.r||5)+5;'),
    'the old teleport-out-of-the-house line must be gone');
});

test('city world and navigation maps use clean neutral urban ground and asphalt roads', () => {
  assert.ok(source.includes("ntex('#b9b7b0',9,2)"));
  assert.ok(source.includes("ntex('#34383e',12,4)"));
  assert.ok(source.includes("x.fillStyle='#b9b7b0'"));
  assert.ok(source.includes("mx.fillStyle='#b9b7b0'"));
  assert.ok(source.includes("x.strokeStyle='#454a50';x.lineWidth=16"));
  assert.ok(source.includes("mx.strokeStyle='#454a50';mx.lineWidth=16"));
});

test('replacement city uses aligned blocks, wider connected streets and one deliberate park', () => {
  assert.ok(source.includes("const C=Array.from({length:6},(_,i)=>(i-2.5)*80)"));
  assert.ok(source.includes('for(let k=-3;k<=3;k++)'));
  assert.ok(source.includes('new THREE.PlaneGeometry(520,20)'));
  assert.ok(source.includes('new THREE.PlaneGeometry(520,4)'));
  assert.ok(source.includes('function addPark(x,z)'));
  assert.ok(source.includes('if(x===40&&z===40){addPark(x,z);continue}'));
  // Road stroke colour/width moved to the neutral #454a50 16px band that the
  // newer surface tests assert; keep the road grid itself pinned here.
  assert.ok(source.includes("x.strokeStyle='#454a50';x.lineWidth=16"));
  assert.ok(source.includes("mx.strokeStyle='#454a50';mx.lineWidth=16"));
  assert.ok(source.includes("x:-200,z:-200"));
  assert.ok(source.includes("x:200,z:-200"));
});
