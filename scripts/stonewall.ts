import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
for (const foe of ['wren','lyra','brakka','kesh']) {
  let rocks=0, blocks=0, broke=0, crush=0, fights=40, stuck=0;
  for (let i=0;i<fights;i++){
    const r = simulate({name:'a',championId:'pebble',round:8,board:botBoard(8,i*7+1,undefined,'pebble').board},{name:'b',championId:foe,round:8,board:botBoard(8,i*13+5,undefined,foe).board},i);
    rocks+=r.events.filter(e=>e.kind==='rock').length;
    blocks+=r.events.filter(e=>e.kind==='rockBlock').length;
    broke+=r.events.filter(e=>e.kind==='rockGone'&&e.broke).length;
    crush+=r.events.filter(e=>e.kind==='hit'&&e.skill==='Stonewall').length;
    // overlap check
    for (const s of r.snapshots) for (const k of s.rocks??[]) for (const sd of [0,1]) { if (Math.hypot(s.pos[sd][0]-k[0],s.pos[sd][1]-k[1]) < s.size[sd]+k[2]-3) stuck++; }
  }
  console.log(foe, 'rocks/fight', (rocks/fights).toFixed(1), 'blocks', (blocks/fights).toFixed(1), 'broke', (broke/fights).toFixed(1), 'crush', (crush/fights).toFixed(1), 'overlapTicks', stuck);
}
