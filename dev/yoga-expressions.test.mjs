import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const context = vm.createContext({});
for (const file of ['character-skins','skeletal-clips']) {
  vm.runInContext(fs.readFileSync(new URL('../workbench-ui/yoga/'+file+'.js',import.meta.url),'utf8'), context);
}
const {YogaCharacterSkins:skins, YogaSkeletalClips:rig} = context;

test('the baked figure uses the changing facial skin of every character and motion, with a seamless loop', () => {
  for (const character of skins.ids) {
    for (const {id} of rig.motions) {
      const skin = skins.getSkin(character,id === 'chair' ? 'side' : 'front');
      const faces = [];
      for (const t of [0,.13,.28,.48,.57,.69,.81,1]) {
        const face = skin.bodyAt(id,t);
        assert.ok(rig.renderFrame(character,id,t).includes(face), character + '/' + id);
        assert.doesNotMatch(face, /NaN|Infinity/);
        faces.push(face);
      }
      assert.equal(faces[0],faces.at(-1));
      assert.ok(new Set(faces).size > 3);
    }
  }
});

test('resting eyelids stay closed and glasses are fixed during gaze, blinks and breathing', () => {
  for (const [character, ink, lens] of [['Edi','#303A41','#E9F7FA'],['Milo','#3E3932','#FAF9F2']]) {
    for (const view of ['front','side']) {
      const skin = skins.getSkin(character,view);
      const measures = Array.from({length:120}, (_,frame) => skin.bodyAt('guide',frame/120));
      const elements = (svg,fill) => (svg.match(/<ellipse\b[^>]*>/g)||[]).filter(tag => tag.includes('fill="'+fill+'"'));
      const frame = elements(skin.body,lens);
      assert.equal(frame.length,2);
      assert.ok(measures.every(svg => JSON.stringify(elements(svg,lens)) === JSON.stringify(frame)));
      assert.ok(measures.some(svg => !elements(svg,ink).length));
      assert.ok(measures.some(svg => elements(svg,ink).length && svg !== skin.body));
      assert.ok(measures.every((_,i) => !elements(skin.bodyAt('savasana',i/120),ink).length));
    }
  }
});
