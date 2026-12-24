import assert from 'node:assert/strict';
import test from 'node:test';
import { illustrationPrompt, illustratedPage } from '../src/modules/picture-book/illustrationPrompt.mjs';
import { pageDisplay, teachingButtonProps } from '../src/modules/picture-book/pictureBookPages.js';

test('each page requests the exact English once, without conflicting lettering instructions', () => {
  const text = 'There are four people in my family. We play together every weekend.';
  const page = {text,imagePrompt:'A little girl with a portrait. A handwritten caption reads “'+text+'” A classroom blackboard behind her and friends smiling.'};
  const {prompt,negative_prompt} = illustrationPrompt(page);
  assert.match(prompt,/little girl.*friends smiling/);
  assert.match(prompt,/exact visible English text/);
  assert.equal(prompt.split(text).length,2);
  assert.ok(prompt.includes(JSON.stringify(text)));
  assert.doesNotMatch(prompt,/handwritten|wordless|unlettered|without (?:words|writing)|no text/i);
  assert.doesNotMatch(negative_prompt,/(?:^|,\s*)(?:text|letters|words|typography)(?:,|$)/i);
  assert.equal(page.text,text);
});

test('the latest teacher text replaces stale titles and preserves apostrophes and punctuation', () => {
  const text="What's your favorite color?";
  const {prompt} = illustrationPrompt({text,imagePrompt:'A girl holding a school poster with the handwritten title “My Family” above a picture of her parents and baby brother.'});
  assert.ok(prompt.includes(JSON.stringify(text)));
  assert.match(prompt,/parents and baby brother/);
  assert.doesNotMatch(prompt,/My Family|title|poster|handwritten/i);
});

test('edited descriptions keep English separate until the single lettering instruction', () => {
  const {prompt} = illustrationPrompt({text:'Hello!',imageDescription:'三个小朋友在画画。画面只允许出现这些英文文字：Goodbye!'});
  assert.match(prompt,/小朋友在画画/);
  assert.match(prompt,/"Hello!"/);
  assert.doesNotMatch(prompt,/Goodbye|文字/);
  assert.match(illustrationPrompt({text:' ',imageDescription:'A tree'}).prompt,/Wordless/);
});

test('classroom suppresses duplicate captions only for images generated with matching text', () => {
  const text='My Family';
  const page=illustratedPage({text},'/family.png');
  let opening;
  teachingButtonProps({pages:[page]},value => {opening=value;}).onClick();
  const [slide]=opening.pages;
  assert.deepEqual(pageDisplay(slide),{showImage:true,failed:false,caption:'',alt:text});
  assert.equal(pageDisplay(slide,slide.image).caption,text);
  assert.equal(pageDisplay(slide,slide.image).failed,true);
  const revised=pageDisplay({...slide,text:'My Friends'});
  assert.equal(revised.showImage,false);
  assert.equal(revised.caption,'My Friends');
  const manual=pageDisplay({image:slide.image,text});
  assert.equal(manual.showImage,true);
  assert.equal(manual.caption,text);
});
