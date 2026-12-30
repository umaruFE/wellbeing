const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { Client } = require('pg');

function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname,'../src',file+'.ts'),'utf8');
  const {outputText} = ts.transpileModule(source, {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  });
  const exports = {};
  vm.runInNewContext(outputText,{exports,require:id=>dependencies[id]||require(id)});
  return exports;
}

const art = load('lib/activity-cover-source', {
  './db':{}, './course/course-teaching.mjs':{}, './workshop-lessons':{},
});
const route = load('app/api/activity-packs/route',{
  '@/lib/workbench-cases':load('lib/workbench-cases'),
  '@/lib/picture-book-lettering':load('lib/picture-book-lettering'),
  '@/lib/activity-cover-source':art,
  '@/lib/teacher-collections':{
    collection:(kind,handle)=>handle, uuid:value=>typeof value==='string' && value.length===36,
    fail:(error,status=400)=>({status,error}),json:data=>({status:200,data}),
  },
});
const user={id:randomUUID(),role:'creator'};
const get=(db,query,owner=user)=>route.GET({method:'GET',nextUrl:new URL('http://localhost/?'+query)},db,owner);
const post=(db,body,owner=user)=>route.POST({method:'POST',json:async()=>body},db,owner);

test('old shares display original speaking and lesson images without reading private works',async()=>{
  const lessons=[{moduleId:'spin-speak',payload:{game:'volume',id:'saved'}},
    {moduleId:'song-writing',payload:{id:'saved',draft:{sourceCaseId:'animals'}}},
    {moduleId:'picture-books',payload:{pages:[{image:'/books/first.webp'}]}},
    {moduleId:'interactive-yoga',payload:{state:{draft:{pages:[{backgroundUrl:'/ocean.webp'}]}}}},
    {moduleId:'doodle',coverUrl:'/kept.webp',payload:{words:[{imageUrl:'/other.webp'}]}}];
  const db={query:async sql=>{
    assert.match(sql,/SELECT edition FROM teacher_collections/);
    return {rows:[{edition:{lessons}}]};
  }};
  const response=await get(db,'share='+randomUUID());
  assert.equal(response.data.lessons[0].coverUrl,'/workbench-v6/spin-speak-v1/assets/library-covers/volume-v2.jpg');
  assert.equal(response.data.lessons[1].coverUrl,'/activity-covers/song-animals.webp');
  assert.equal(response.data.lessons[2].coverUrl,'/books/first.webp');
  assert.equal(response.data.lessons[3].coverUrl,'/ocean.webp');
  assert.equal(response.data.lessons[4].coverUrl,'/kept.webp');
});

test('quick add rejects invalid, repeated and unavailable entries before writing',async()=>{
  const id=randomUUID(), item={moduleId:'doodle',id:'42'};
  const db={query:async sql=>{
    if(sql.includes('FROM workbench_activities'))return {rows:[{work:{id:'42',title:'Pets'}}]};
    assert.match(sql,/FOR UPDATE/);
    return {rows:[{content:[item]}]};
  }};
  assert.equal((await post(db,{action:'append',id,items:[item]})).status,409);
  assert.equal((await post(db,{action:'append',id,items:[item,item]})).status,400);
  assert.equal((await post(db,{action:'append',id,items:[{moduleId:'courses',id:'42'}]})).status,400);
  assert.equal((await post(db,{action:'append',id,items:[{moduleId:'picture-books',id:'1'}]},{...user,role:'viewer'})).status,403);
});

// Optional integration run on an isolated test database. Only session-local tables are populated.
test('seven studios share stable IDs and appending preserves the published lesson and prevents duplicates', {
  skip: !process.env.PACK_TEST_DATABASE_URL,
}, async()=>{
  const db=new Client({connectionString:process.env.PACK_TEST_DATABASE_URL});
  await db.connect();
  try {
    await db.query(`
      CREATE TEMP TABLE users(id uuid,organization_id uuid);
      CREATE TEMP TABLE picture_books(id int,user_id uuid,title text,book_data jsonb,cover_url text);
      CREATE TEMP TABLE song_writing_works(id int,user_id uuid,title text,work_data jsonb,cover_url text);
      CREATE TEMP TABLE creative_works(id int,user_id uuid,module_id text,title text,parameters jsonb);
      CREATE TEMP TABLE workbench_activities(module_id text,user_id uuid,organization_key text,snapshot jsonb);
      CREATE TEMP TABLE teacher_collections(id uuid PRIMARY KEY,owner_id uuid,kind text,title text,content jsonb,
        share_id uuid,edition jsonb,updated_at timestamptz DEFAULT now());`);
    await db.query('INSERT INTO users VALUES ($1,NULL)',[user.id]);
    await db.query('INSERT INTO picture_books VALUES (1,$1,$2,$3,$4)',[user.id,'Garden',{pages:[{text:'Hello'}]},'/garden.webp']);
    await db.query('INSERT INTO song_writing_works VALUES (2,$1,$2,$3)',[user.id,'Friends',{workbench:{id:'local-song',sourceCaseId:'animals'}}]);
    for(const [id,moduleId,parameters] of [[3,'music-star-quest',{workbench:{activityId:'local-music'}}],
      [4,'interactive-yoga',{workbenchYoga:{id:'local-yoga',sourceCaseId:'forest'}}]]){
      await db.query('INSERT INTO creative_works VALUES ($1,$2,$3,$4,$5)',[id,user.id,moduleId,moduleId,parameters]);
    }
    const game={id:'1',game:'tempo',title:'Family',published:{game:'volume',title:'Family',content:{line:'Hello'}}};
    for(const [moduleId,snapshot] of [['spin-speak',{draft:game}],['move-match',{activities:[{id:'1',templateId:'be-three'}]}],
      ['doodle',{items:[{id:'1',sourceCaseId:'food'}]}]]){
      await db.query("INSERT INTO workbench_activities VALUES ($1,$2,'',$3)",[moduleId,user.id,snapshot]);
    }
    const {data:pack}=await post(db,{action:'publish',title:'Class',items:[{moduleId:'picture-books',id:'1'},{moduleId:'spin-speak',id:'1'}]});
    assert.match(pack.items[1].coverUrl,/tempo-v2.jpg$/);
    const append=(moduleId,id)=>post(db,{action:'append',id:pack.id,items:[{moduleId,id}]});
    for(const [moduleId,key,expected] of [['song-writing','local-song','2'],['music-star-quest','local-music','3'],
      ['interactive-yoga','local-yoga','4'],['move-match','1','1'],['doodle','1','1']]){
      const {data}=await get(db,'studio='+moduleId+'&workId='+key);
      assert.equal(data.workId,expected);
      assert.equal((await append(moduleId,data.workId)).status,200);
      assert.equal((await append(moduleId,data.workId)).status,409);
    }
    const [draft]=(await get(db,'')).data;
    assert.equal(draft.items.length,7);
    assert.equal(draft.items[0].coverUrl,'/garden.webp');
    assert.equal(draft.items[2].coverUrl,'/activity-covers/song-animals.webp');
    assert.ok(draft.items.slice(1).every(item=>fs.existsSync(path.join(__dirname,'../../public',item.coverUrl))));
    assert.equal(draft.items[5].coverUrl,'/workbench-v6/move-match-v1/covers/be-three.webp');
    assert.equal(draft.items[6].coverUrl,'/activity-covers/doodle-food.webp');
    assert.equal(draft.shareId,pack.shareId);
    const {data:edition}=await get(db,'share='+pack.shareId);
    assert.equal(edition.lessons.length,2);
    assert.equal(edition.lessons[0].coverUrl,'/garden.webp');
    assert.match(edition.lessons[1].coverUrl,/volume-v2.jpg$/);
    assert.equal((await append('doodle','unavailable')).status,409);
    await db.query('UPDATE teacher_collections SET owner_id=$1',[randomUUID()]);
    assert.equal((await append('doodle','1')).status,404);
    assert.equal((await get(db,'')).data.length,0);
  } finally {await db.end();}
});
