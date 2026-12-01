import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { parse } from '@babel/parser';
import traverse from '@babel/traverse';
import { englishExampleCopy, englishFrameCopy } from '../src/modules/integrated-workbench/frameCopy.mjs';

test('both locales supply every static React translation key, including accessible labels', async () => {
  const src = new URL('../src/', import.meta.url);
  const catalogs = await Promise.all(['zh', 'en'].map(async language => [
    language, JSON.parse(await readFile(new URL(`i18n/locales/${language}.json`, src), 'utf8')),
  ]));
  const missing = new Set();
  function check(key) {
    if (typeof key !== 'string' || !key.includes('.')) return;
    for (const [language, catalog] of catalogs) {
      const lookup = path => path.split('.').reduce((value, segment) => value?.[segment], catalog);
      if (lookup(key) == null && lookup(key + '_other') == null) missing.add(language + ': ' + key);
    }
  }
  async function visit(dir) {
    for (const file of await readdir(dir, { withFileTypes: true })) {
      const location = new URL(file.name + (file.isDirectory() ? '/' : ''), dir);
      if (file.isDirectory()) await visit(location);
      else if (/\.jsx?$/.test(file.name)) {
        const ast = parse(await readFile(location, 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
        traverse.default(ast, {
          CallExpression({ node }) {
            if (node.callee.name === 't' || node.callee.property?.name === 't') check(node.arguments[0]?.value);
          },
          JSXOpeningElement({ node }) {
            if (node.name.name === 'LocalizedText') check(node.attributes.find(attr => attr.name?.name === 'id')?.value?.value);
          },
        });
      }
    }
  }
  await visit(src);
  assert.deepEqual([...missing], []);
});

test('packaged activity chrome formats counts and preserves the content in a title', () => {
  assert.equal(englishFrameCopy('共 1 项'), '1 item');
  assert.equal(englishFrameCopy('共 12 项'), '12 items');
  assert.equal(englishFrameCopy('1 个单词 · 2 张配图'), '1 word · 2 pictures');
  assert.equal(englishFrameCopy('歌曲名称：我的歌'), 'Song title: 我的歌');
  assert.equal(englishFrameCopy('学生与课堂设置 · 4–6 岁 · 初级 · 全班'), 'Class settings · Ages 4–6 · Elementary · Whole class');
  assert.equal(englishFrameCopy('我要唱自己的歌'), undefined);
});

test('translations of built-in case titles are separate from teacher-authored text', () => {
  assert.equal(englishFrameCopy('唱出今天的心情'), undefined);
  assert.equal(englishExampleCopy('唱出今天的心情'), 'Sing How You Feel Today');
  assert.equal(englishExampleCopy('太空朋友 · 动作词练习 · 歌词猎人'), 'Space Friends · Action words · Lyric Hunter');
  assert.equal(englishExampleCopy('我的新案例 · 歌词猎人'), undefined);
});
