import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { corridorStars } from '../src/utils/flightCorridor.js';
import { flightPose } from '../src/utils/observatory.js';
import { createStarProjector } from '../src/utils/starVisibility.js';
import { packStarLabels } from '../src/utils/starSelection.js';
import { resolveBand, planStations, bandOfArticle, readingGrid, READING_START, READING_END } from '../src/utils/depthBands.js';

const articles=Array.from({length:62},(_,i)=>({id:String(i),topic:'essay'}));
const overlaps=(a,b)=>a.x<b.x+b.width && a.x+a.width>b.x && a.y<b.y+b.height && a.y+a.height>b.y;
test('every depth band owns a non-overlapping readable layout on PC, mobile and landscape',()=>{
  for(const [width,height] of [[320,568],[390,844],[760,600],[844,390],[1200,754],[1440,900]]){
    const compact=width<=760, grid=readingGrid(width,height,compact);
    for(const seed of [1,42,999]){
      const stars=corridorStars(articles,{id:'home',origin:[0,0,0]},compact,seed,{width,height});
      const camera=new PerspectiveCamera(compact?58:46,width/height,.1,650),project=createStarProjector();
      for(let band=0;band<stars[0].bandCount;band++){
        const own=stars.filter(s=>s.bandIndex===band), pose=flightPose(own[0].readAt,compact);
        camera.position.set(...pose.position);camera.lookAt(...pose.target);camera.updateMatrixWorld();
        const projected=own.map(s=>project(s,camera,width,height));
        assert.ok(projected.every(Boolean),`${width}/${seed}/${band} all stars pickable`);
        const desired=projected.map(s=>({...s,offsetX:s.labelPlacement.x-s.x,offsetY:s.labelPlacement.y-s.y}));
        const labels=packStarLabels(desired,width,height,compact,undefined,[],[]);
        assert.equal(labels.length,own.length,`${width}/${band}: every title fits`);
        assert.ok(labels.length<=grid.capacity);
        labels.forEach((a,i)=>{
          assert.ok(a.rect.x>=12 && a.rect.x+a.rect.width<=width-12);
          assert.ok(a.rect.y>=grid.top && a.rect.y+a.rect.height<=height-grid.bottom);
          for(const b of labels.slice(i+1)) assert.equal(overlaps(a.rect,b.rect),false);
        });
      }
    }
  }
});
test('writing is grouped into stations with open space between them',()=>{
  const plan=planStations(65,4);
  assert.equal(plan.stations.length,5);
  assert.deepEqual(plan.stations.map(s=>s.articles),[13,13,13,13,13]);
  assert.equal(plan.bands.reduce((n,b)=>n+b.count,0),65);
  assert.equal(plan.bands[0].center,READING_START);
  assert.ok(Math.abs(plan.bands.at(-1).center-READING_END)<1e-9);
  plan.bands.forEach((band,index)=>{
    assert.ok(band.count>=1 && band.count<=4);
    if(!index) return;
    const gap=band.center-plan.bands[index-1].center;
    // Neighbours inside a station sit one step apart; a new station is far.
    if(band.station===plan.bands[index-1].station) assert.ok(Math.abs(gap-plan.unit)<1e-9);
    else assert.ok(gap>plan.unit*3);
  });
  for(let i=0;i<65;i++){
    const band=plan.bands[bandOfArticle(plan,i)];
    assert.ok(i>=band.first && i<band.first+band.count,`article ${i} is in its band`);
  }
  for(const [count,size] of [[1,1],[3,4],[7,2],[40,1],[300,4],[1000,4]]){
    const p=planStations(count,size);
    assert.equal(p.bands.reduce((n,b)=>n+b.count,0),count);
    assert.ok(p.stations.length>=1 && p.stations.length<=6);
    assert.ok(p.bands.every(b=>Number.isFinite(b.center) && b.center>=READING_START-1e-9 && b.center<=READING_END+1e-9));
  }
});
test('titles hold through small reversals and let go between stations',()=>{
  const plan=planStations(65,4), step=plan.unit, at=(i)=>plan.bands[i].center;
  const middle=at(1)+step*.5;
  for(const delta of [-.1,.1,-.1,.1]) assert.equal(resolveBand(middle+delta*step,plan,1),1);
  assert.equal(resolveBand(middle+step*.2,plan,1),2);
  assert.equal(resolveBand(middle-step*.1,plan,2),2);
  assert.equal(resolveBand(at(17),plan,1),17);
  const last=plan.stations[0].last;
  assert.equal(resolveBand((at(last)+at(last+1))/2,plan,last),-1,'no titles in the open stretch');
  assert.equal(resolveBand(1,plan,plan.bands.length-1),-1,'the last titles let go near the planet');
  assert.equal(resolveBand(0,plan,null),-1);
});
test('current-band stars stay discoverable throughout forward and reverse boundary crossings',()=>{
  for(const [width,height] of [[320,568],[390,844],[844,390],[1200,754]]){
    const compact=width<=760, stars=corridorStars(articles,{origin:[0,0,0]},compact,42,{width,height});
    const camera=new PerspectiveCamera(compact?58:46,width/height,.1,650),project=createStarProjector();
    let band=null;
    for(const direction of [1,-1]){
      for(let step=0;step<=100;step++){
        const p=direction===1?.12+step*.0088:1-step*.0088;
        const pose=flightPose(p,compact);
        camera.position.set(...pose.position);camera.lookAt(...pose.target);camera.updateMatrixWorld();
        band=resolveBand(p,stars[0].plan,band);
        for(const star of stars.filter(s=>s.bandIndex===band))
          assert.ok(project(star,camera,width,height),`${width}/${direction}/${p}: ${star.id}`);
      }
    }
  }
});

test('individual title windows follow seeded depth and overlap across adjacent bands',()=>{
  for(const compact of [true,false]){
    const make=()=>corridorStars(articles,{origin:[0,0,0]},compact,123);
    const stars=make(), again=make();
    for(const [i,star] of stars.entries()){
      assert.ok(star.titleStart < star.readAt && star.readAt < star.titleEnd);
      assert.equal(star.titleStart,again[i].titleStart);
      assert.equal(star.titleEnd,again[i].titleEnd);
    }
    for(const key of ['titleStart','titleEnd'])
      assert.equal(new Set(stars.map(s=>s[key])).size,stars.length);
    const first=stars.filter(s=>s.bandIndex===0);
    const second=stars.filter(s=>s.bandIndex===1);
    assert.ok(Math.max(...first.map(s=>s.titleEnd)) > Math.min(...second.map(s=>s.titleStart)));
  }
});
