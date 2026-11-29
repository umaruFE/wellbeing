import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const base = new URL('../workbench-ui/spin-speak-v1/', import.meta.url);
const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('model.js', base), 'utf8'), context);
const model = context.SpeakModel;
const cases = JSON.parse(readFileSync(new URL('../api/db/workbench-cases.json', import.meta.url)))['spin-speak'];

test('each catalog case copies the published classroom into an independent editable activity', () => {
  for (const example of cases) {
    const draft = model.copyCase(example);
    assert.equal(draft.game, example.id);
    assert.equal(draft.step, 4);
    assert.equal(draft.confirmed, true);
    assert.equal(JSON.stringify(draft.preview), JSON.stringify(example.preview));
    assert.notEqual(draft.preview, example.preview);
    const historical = model.copyCase({...example, game:example.id, id:'published-id', pack:null, input:''});
    assert.equal(model.need(draft.game, model.activePack(historical.pack)), true);
    assert.ok(historical.input.trim());
  }
});

test('the dinner invitation copy preserves the question and six different classroom responses on earlier steps', () => {
  const example = cases.find(row => row.id === 'energy'), draft = model.copyCase(example);
  assert.equal(model.energyPair(model.activePack(draft.pack)).q, example.preview.question);
  assert.equal(draft.input.includes('How many people'), false);
  for (const {text} of example.preview.answers) assert.ok(draft.input.includes(text));
});

test('a factual question and the teacher-approved answer survive offline mood practice', () => {
  const pack = {dialog:[{q:'Do you have a library card?', a:'Yes, I use it to borrow books.'}], lines:[], pools:{acts:[]}};
  const preview = model.generate('energy', pack);
  assert.equal(preview.question, pack.dialog[0].q);
  assert.ok(preview.answers.every(row => row.text === pack.dialog[0].a));
});

test('the silly machine uses the garden vocabulary and gives a precise way to unblock an incomplete pack', () => {
  const pack = {dialog:[{q:'What do you like doing in the school garden?', a:'I like planting seeds.'}],
    lines:['I like [planting seeds].'], pools:{acts:['planting seeds','watering flowers','picking apples','digging holes','rake leaves','pull weeds']}};
  assert.equal(model.need('silly', pack), true);
  const preview = model.generate('silly', pack);
  assert.equal(preview.poolA.map(r=>r.text).join('|'), 'planting seeds|watering flowers|picking apples|digging holes|to rake leaves|to pull weeds');
  assert.equal(preview.question, pack.dialog[0].q);
  assert.match(model.requirement('silly', {...pack, pools:{acts:['planting seeds','Planting seeds']}}), /已有 1 个/);
  assert.match(model.requirement('silly', {...pack, dialog:[]}), /询问活动喜好/);
});

test('single-sentence activities generate the selected line and ignore an unselected line', () => {
  const pack={lines:['I borrow [books].','My library card is ready.'], dialog:[], pools:{acts:[]}};
  for (const id of ['volume','role']) {
    assert.equal(model.generate(id,pack,{line:pack.lines[1]}).line,pack.lines[1]);
    assert.equal(model.generate(id,pack,{line:'a previously removed line'}).line,'I borrow books.');
  }
});
