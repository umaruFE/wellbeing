import assert from 'node:assert/strict';
import test from 'node:test';
import { illustrationPrompt, illustratedPage, textPositions } from '../src/modules/picture-book/illustrationPrompt.mjs';
import { pageDisplay, teachingButtonProps } from '../src/modules/picture-book/pictureBookPages.js';
import { layoutLettering } from '../src/modules/picture-book/pageLettering.mjs';

test('English is typeset once and legacy captions are stripped from the illustration brief', () => {
  const text = 'There are four people in my family. We play together every weekend.';
  const page = {text,imagePrompt:'A little girl with a portrait. A handwritten caption reads “'+text+'” A classroom blackboard behind her and friends smiling.'};
  const {prompt,negative_prompt} = illustrationPrompt(page);
  assert.match(prompt,/little girl.*friends smiling/);
  assert.match(prompt,/Wordless art/);
  assert.doesNotMatch(prompt,/handwritten|weekend|people/i);
  assert.match(negative_prompt,/letters.*typography/);
  assert.equal(page.text,text);
});

test('a cover reserves space beside the art and removes a title without losing the subject', () => {
  const page={pageType:'cover',text:'My Family',imagePrompt:'A girl holding a school poster with the handwritten title “My Family” above a picture of her parents and baby brother.'};
  const {prompt} = illustrationPrompt(page);
  assert.match(prompt,/parents and baby brother/);
  assert.match(prompt,/LEFT half/);
  assert.doesNotMatch(prompt,/My Family|title|poster|handwritten/i);
  assert.equal(illustratedPage(page,'/family.png').textPosition,'left');
});

test('edited Chinese descriptions with old lettering and a teacher position are respected', () => {
  const page={textPosition:'right',text:'Hello!',imageDescription:'三个小朋友在画画。画面只允许出现这些英文文字：Hello!'};
  const {prompt} = illustrationPrompt(page);
  assert.match(prompt,/小朋友在画画/);
  assert.match(prompt,/RIGHT half/);
  assert.doesNotMatch(prompt,/Hello|文字/);
});

test('edited text is shown over the same artwork in class and falls back if the picture fails', () => {
  const page=illustratedPage({text:'My Family',imageText:'Old words'},'/family.png');
  let opening;
  page.text='My Friends';
  page.textPosition='right';
  teachingButtonProps({pages:[page]},value => {opening=value;}).onClick();
  const [slide]=opening.pages;
  assert.equal(slide.textPosition,'right');
  assert.equal(slide.image,'/family.png');
  assert.deepEqual(pageDisplay(slide),{showImage:true,failed:false,caption:'',alt:'My Friends'});
  assert.equal(pageDisplay(slide,slide.image).caption,'My Friends');
  assert.equal(pageDisplay(slide,slide.image).failed,true);
  assert.equal(pageDisplay({image:slide.image,text:'Legacy'}).caption,'Legacy');
  assert.equal(pageDisplay({image:slide.image,text:'Printed',imageText:'Printed'}).caption,'');
});

test('all four placements preserve words, punctuation and intentional line breaks within the frame', () => {
  const measure=(str,px)=>str.length*px*.65;
  for (const position of textPositions) {
    for (const text of ['Which color shows how you feel?', 'Good night,\nlittle fox.', 'Let’s jump\nin the\npuddles!', 'pneumonoultramicroscopicsilicovolcanoconiosis']) {
      const {lines,x,y,size,lineHeight,boxWidth}=layoutLettering(text,position,1024,576,measure);
      assert.equal(lines.join(' '),text.replaceAll('\n',' '));
      if (text.includes('\n')) assert.deepEqual(lines,text.split('\n'));
      assert.ok(lines.every(line=>measure(line,size)<=boxWidth));
      assert.ok(x-boxWidth/2>=0 && x+boxWidth/2<=1024);
      assert.ok(y-lineHeight/2>=0 && y+(lines.length-.5)*lineHeight<=576);
    }
  }
});
