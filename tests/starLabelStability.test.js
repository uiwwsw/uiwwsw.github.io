import { articleAlpha, syncArticleStars } from '../src/utils/starVisibility.js';
import { updateDepthConnector } from '../src/utils/depthConnector.js';
import { PerspectiveCamera, Vector3 } from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import { packStarLabels, createStarLabelMemory, transitionStarLabels, approachingStarLabel } from '../src/utils/starSelection.js';

test('an active label keeps its placement and reserves its rectangle before new neighbors', () => {
  const active={id:'reading',x:400,y:300,offsetX:-210,offsetY:-82};
  const others=Array.from({length:8},(_,i)=>({id:String(i),x:200+i*20,y:240+i*12}));
  const labels=packStarLabels([...others,active],1000,700,false,undefined,others.map(s=>s.id),
    [{x:180,y:200,width:240,height:120}],['reading']);
  assert.equal(labels[0].id,'reading');
  assert.equal(labels[0].offsetX,-210);
  assert.equal(labels[0].offsetY,-82);
  const rect=labels[0].rect;
  for(const item of labels.slice(1)){
    const r=item.rect;
    assert.ok(r.x>=rect.x+rect.width+14 || r.x+r.width+14<=rect.x ||
      r.y>=rect.y+rect.height+14 || r.y+r.height+14<=rect.y);
  }
  assert.equal(transitionStarLabels([active],labels,10,true)[0].leavingAt,null);
});

test('leaving and rediscovering a title restores its side and height without caching stale projections',()=>{
  const memory=createStarLabelMemory();
  const a={id:'a',x:400,y:300,position:[1,2,3],offsetX:-210,offsetY:-82,leavingAt:null};
  memory.remember([a]);
  memory.remember([{...a,offsetX:12,leavingAt:3}]);
  const rediscovered=memory.apply({id:'a',x:450,y:350,position:[4,5,6]});
  assert.equal(rediscovered.offsetX,-210);
  assert.equal(rediscovered.offsetY,-82);
  assert.equal(rediscovered.x,450);
  assert.deepEqual(rediscovered.position,[4,5,6]);
  const labels=packStarLabels([rediscovered],1000,700,false,undefined,[],[]);
  assert.equal(labels[0].offsetX,-210);
  assert.equal(labels[0].offsetY,-82);
  memory.clear();
  assert.equal(memory.apply({id:'a'}).offsetX,undefined);
});

test('remembered placements adapt safely to a smaller viewport',()=>{
  const memory=createStarLabelMemory();
  memory.remember([{id:'a',offsetX:-210,offsetY:-82}]);
  const labels=packStarLabels([memory.apply({id:'a',x:30,y:400})],390,844,true,undefined,[],[]);
  assert.equal(labels.length,1);
  assert.ok(labels[0].rect.x>=12 && labels[0].rect.x+156<=378);
});


test('approaching a title protects it before hover and uses a wider exit boundary',()=>{
  const labels=[
    {id:'a',rect:{x:200,y:200,width:198,height:82},leavingAt:null},
    {id:'b',rect:{x:500,y:200,width:198,height:82},leavingAt:null},
    {id:'fading',rect:{x:100,y:100,width:198,height:82},leavingAt:1},
  ];
  assert.equal(approachingStarLabel(labels,{x:170,y:240},null),'a');
  assert.equal(approachingStarLabel(labels,{x:120,y:240},'a'),'a');
  assert.equal(approachingStarLabel(labels,{x:100,y:240},'a'),null);
  assert.equal(approachingStarLabel(labels,{x:530,y:240},'a'),'b');
  assert.equal(approachingStarLabel(labels,{x:110,y:110},null),null);
  assert.equal(approachingStarLabel(labels,{x:180,y:240},null,true),'a');
});

test('scrolling lets go of a title under a resting pointer',async()=>{
  const fs=await import('node:fs');
  const sky=fs.readFileSync(new URL('../src/components/ArticleSky.jsx',import.meta.url),'utf8');
  const release=sky.slice(sky.indexOf('labelInteraction.current.progress !== journey.target'),sky.indexOf('// Use the actual camera depth'));
  // Without forgetting the pointer, the next layout pass finds it still near
  // the title and pins the title again, for as long as the wheel turns.
  assert.match(release,/pointerLabel\.current = null/);
  assert.match(release,/pointer\.current = null/);
  assert.match(release,/pointerOverLabel\.current = null/);
});

test('only currently packed stars have labels, even on immediate reversal', () => {
  const a={id:'a'}, b={id:'b'};
  const both=transitionStarLabels([], [a,b]);
  assert.deepEqual(both.map(s=>s.id), ['a','b']);
  const next=transitionStarLabels(both, [b]);
  assert.deepEqual(next.map(s=>s.id), ['b']);
  assert.deepEqual(transitionStarLabels(next, [a,b]), both);
  assert.deepEqual(transitionStarLabels(both, []), []);
});

test('a fixed camera position gives the same brightness at any frame rate or direction', () => {
  const star={id:'a',titleStart:.2,titleEnd:.6,visibility:.7};
  const sample=p=>articleAlpha(star,p);
  assert.equal(sample(.2),0);
  assert.equal(sample(.6),0);
  assert.equal(sample(.4),.7);
  assert.ok(sample(.23)>0 && sample(.23)<sample(.27));
  assert.ok(Math.abs(sample(.23)-sample(.57))<1e-8);
  const path=[.1,.23,.4,.57,.65];
  assert.deepEqual(path.map(sample),path.slice().reverse().map(sample).reverse());
});

test('a skipped or offscreen star vanishes from both picking and the GPU buffer', () => {
  const a={id:'a',titleStart:.1,titleEnd:.4,visibility:1};
  const b={id:'b',titleStart:.3,titleEnd:.7,visibility:.5};
  const indices=new Map([['a',0],['b',1]]);
  const alpha=new Float32Array(2);
  for(const [progress,ids] of [[.2,['a']],[.35,['a','b']],[.55,['b']],[.9,[]],[.2,['a']]]){
    const projected=[a,b];
    syncArticleStars(projected,progress,indices,alpha);
    assert.deepEqual(projected.map(s=>s.id),ids);
    assert.deepEqual([...indices.keys()].filter(id=>alpha[indices.get(id)]>0),ids);
  }
  syncArticleStars([], .2,indices,alpha);
  assert.deepEqual([...alpha],[0,0]);
});

test('connector coordinates stay finite while the associated star is offscreen', () => {
  const camera = new PerspectiveCamera(46, 1, .1, 650);
  const node = { setAttribute() {} };
  const item = { position: [0, 0, -10], labelPlacement: { x: 45, y: 45 } };
  const record = { item, line: node, dot: node, keepInView: true };
  const update = () => updateDepthConnector(record, camera, {width: 100, height: 100}, false, new Vector3());
  assert.ok(update() > 0);
  for (const position of [[100, 1, -10], [1, 1, 0], [1, 1, 10]]) {
    item.position = position;
    assert.equal(update(), 0);
  }
});
