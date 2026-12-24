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

test('desktop and compact titles remain clickable through their minimum, then fade together', () => {
  for (const [compact, minimum] of [[false, 2.05], [true, 2.6]]) {
    const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' };
    let labels = transitionStarLabels([], [a], 0, false, { compact });
    for (const t of [0.2, 1.2, minimum - 0.01]) {
      labels = transitionStarLabels(labels, [b], t, false, { compact });
      assert.deepEqual(labels, [{ ...a, enteredAt: 0, leavingAt: null }]);
    }
    labels = transitionStarLabels(labels, [b], minimum, false, { compact });
    assert.equal(labels[0].leavingAt, minimum);
    labels = transitionStarLabels(labels, [c], minimum + 0.79, false, { compact });
    assert.equal(labels[0].id, 'a');
    assert.deepEqual(transitionStarLabels(labels, [c], minimum + 0.8, false, { compact }),
      [{ ...c, enteredAt: minimum + 0.8, leavingAt: null }]);
  }
});

test('fast travel clears even a newly entered title in either motion mode', () => {
  const held = transitionStarLabels([], [{id:'first'}], 0);
  for (const immediate of [false, true])
    assert.deepEqual(transitionStarLabels(held, [{id:'next'}], .1, immediate, {skipping:true}), []);
});

test('one star can enter while a different rectangle is still occupied', () => {
  const star = (id,x) => ({id, rect:{x,y:100,width:198,height:82}});
  const a = star('a',10), b = star('b',15), c = star('c',400);
  const held = transitionStarLabels([], [a,c], 0);
  assert.deepEqual(held.map(s=>s.id), ['a']);
  const next = transitionStarLabels(held, [b,c], .2);
  assert.deepEqual(next.map(s=>s.id), ['a','c']);
});

test('a slow pass and a reversal keep the original entry time', () => {
  const a = { id: 'a' };
  const start = transitionStarLabels([], [a], 1);
  const leaving = transitionStarLabels(start, [], 8);
  assert.equal(leaving[0].leavingAt, 8);
  assert.deepEqual(transitionStarLabels(leaving, [a], 8.5), start);
  assert.deepEqual(transitionStarLabels(start, [], 1.2, true), []);
  const gone = transitionStarLabels(leaving, [], 9);
  assert.equal(transitionStarLabels(gone, [a], 10)[0].enteredAt, 10);
});

test('a lingering label keeps its last visible connector when the star passes the camera', () => {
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
