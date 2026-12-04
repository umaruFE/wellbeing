import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(new URL('../api/package.json', import.meta.url));
const ts = require('typescript');
const source = readFileSync(new URL('../api/src/lib/speaking-tempo.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext}}).outputText;
const { normalizeTempo } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const material = {source:'big, small, tall, short', lines:['It is big.'], dialog:[], edited:[]};
const beats = ['Big','Small','Tall','Short'].map(word=>[word+',',word.toLowerCase()+',','it is',word.toLowerCase()+'.']);
const draft = { kind:'word', frame:'{x}, {x}, it is {x}.', beats };

test('keeps four natural groups in each of four lines and covers the supplied vocabulary', () => {
  const result = normalizeTempo(draft,material);
  assert.deepEqual(result.lines, beats.map(row=>row.join(' ')));
  assert.throws(()=>normalizeTempo({...draft,beats:beats.slice(1)},material));
  assert.throws(()=>normalizeTempo({...draft,beats:beats.map(row=>row.slice(1))},material));
  assert.throws(()=>normalizeTempo({...draft,beats:beats.map(()=>beats[0])},material));
  assert.throws(()=>normalizeTempo({...draft,beats:beats.map(row=>[row[0],row[1],'it likes',row[3]])},material));
  assert.throws(()=>normalizeTempo({...draft,frame:'{x}',kind:'passage'},material));
  assert.throws(()=>normalizeTempo({...draft,beats:beats.map(row=>[row[0],row[1],'it is','new.'])},material));
});

test('a familiar expression can take one beat or four beats, and name blanks survive', () => {
  const reading = {source:'Thank you. Nice to meet you. Hello!',lines:[],dialog:[{q:'Hello!',a:'Thank you.'}],edited:[]};
  const rows = [['Thank you,','thank you,','thank you,','(___).'],['Nice','to','meet','you.'],['Hello,','hello,','hello,','(___).'],['Thank you,','thank you,','thank you,','(___).']];
  const passage = {kind:'passage',beats:rows};
  assert.deepEqual(normalizeTempo(passage,reading).beats,rows);
  assert.throws(()=>normalizeTempo({...passage,beats:[['Thank','you,','thank you,','(___).'],...rows.slice(1)]},reading));
  assert.throws(()=>normalizeTempo({...passage,beats:[rows[0],['Nice to','meet','you,','(___).'],...rows.slice(2)]},reading));
});

test('topics and grammar points use the confirmed lesson, literal phrases stay intact', () => {
  const rows = ['gardening','cooking','reading','swimming'].map(word=>['I','am',word,word+'.']);
  const lesson = {source:'现在进行时',lines:['I am gardening. I am cooking.'],dialog:[{q:'Are you reading?',a:'I am swimming.'}],edited:[]};
  for(const kind of ['grammar','topic']) {
    assert.doesNotThrow(()=>normalizeTempo({kind,frame:'I am {x} {x}.',beats:rows},lesson));
    assert.throws(()=>normalizeTempo({kind,frame:'I am {x} {x}.',beats:rows}, {...lesson,dialog:[]}));
  }
  const phrases = ['play chess','play ball','read books','cook rice'];
  const phraseRows=phrases.map(phrase=>[phrase+',',phrase+',','we',phrase+'.']);
  assert.doesNotThrow(()=>normalizeTempo({kind:'phrase',frame:'{x}, {x}, we {x}.',beats:phraseRows},{...lesson,source:phrases.join(', ')}));
  assert.throws(()=>normalizeTempo({kind:'phrase',frame:'{x}, {x}, we {x}.',beats:phraseRows},{...lesson,source:'play chess, play ball, read books, cook beans'}));
});
