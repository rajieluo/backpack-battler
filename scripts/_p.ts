import { ITEMS, priceOf, craftCost } from '../src/data';
console.log(JSON.stringify(Object.fromEntries(ITEMS.filter(i=>i.rarity==='Epic'||i.rarity==='Rare').map(i=>[i.id,[priceOf(i.id),craftCost(i.id)]]))));
