import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script\\s*>/gi)].map(m => m[1]).filter(s => s.trim());
assert.equal(scripts.length, 1, 'expected one inline game script');
const source = scripts[0];

test('game JavaScript parses', () => {
  assert.doesNotThrow(() => new vm.Script(source));
});

function normalize(input) {
  const start = source.indexOf('function normalizeState(){');
  const end = source.indexOf('\\nnormalizeState();', start);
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
  assert.match(source, /for\\(const k of Object\\.keys\\(S\\)\\)\\{if\\(Object\\.prototype\\.hasOwnProperty\\.call\\(p,k\\)\\)S\\[k\\]=p\\[k\\]\\}/);
  assert.doesNotMatch(source, /S=Object\\.assign\\(S,p\\)/);
});

test('menu actions reject disabled or missing action entries', () => {
  assert.match(source, /if\\(!item\\|\\|item\\[2\\]\\|\\|typeof item\\[1\\]!=='function'\\)return/);
});

test('dynamic UI rendering uses a restrictive element and attribute allowlist', () => {
  assert.match(source, /const allowed=new Set\\(\\['DIV','BR','B','STRONG','I','EM','SPAN','H3','H4','BUTTON'\\]\\)/);
  assert.match(source, /k==='disabled'.*child\\.tagName==='BUTTON'/);
});

test('roulette uses the correct 18 red pockets', () => {
  const m = source.match(/if\\(\\[([0-9,]+)\\]\\.includes\\(n\\)\\)/);
  assert.ok(m, 'roulette red-number check should exist');
  const reds = m[1].split(',').map(Number);
  assert.equal(reds.length, 18);
  assert.deepEqual(reds.sort((a,b)=>a-b), [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
});
