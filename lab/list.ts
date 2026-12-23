/** Turns "styl:number[:colors]" and names of old worlds into recipes: npx tsx lab/list.ts nahoda:3 bunky … > file.jsonl */
import { PRESETS } from './old-presets';
import { fixRecipe } from '../src/world/recipe';
import { PHYSICS } from '../src/sim/law';
import { wild } from './wild';

for (const a of process.argv.slice(2)) {
  const [style, no, colors] = a.split(':');
  const p = PRESETS.find((x) => x.id === a);
  const r = p ? fixRecipe({ species: p.species, matrix: p.matrix, weights: p.weights, physics: { ...PHYSICS, ...p.physics }, crowd: p.density ?? 1, layout: p.layout ?? 'random', seed: 7 }) : wild(Number(no), style!, Number(colors ?? 0));
  console.log(JSON.stringify({ name: a, r }));
}
