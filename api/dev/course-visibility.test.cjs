const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const ts = require('typescript');

function loadRoute(name, dependencies) {
  const file = path.resolve(__dirname, '../src/app/api', name, 'route.ts');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, URL, console, require: id => dependencies[id] || require(id) });
  return exports;
}

// Set COURSE_TEST_DATABASE_URL to a local test database. All fixture tables
// are temporary and disappear when this single session closes.
test('course library, recent courses, statistics and copies respect account ownership', {
  skip: !process.env.COURSE_TEST_DATABASE_URL,
}, async () => {
  const db = new Client({ connectionString: process.env.COURSE_TEST_DATABASE_URL });
  await db.connect();
  try {
    await db.query(`
      SET search_path TO pg_temp;
      CREATE TEMP TABLE courses (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, organization_id uuid, title text,
        description text, age_group text, unit text, duration text, theme text, keywords text[],
        status text, is_public boolean, course_data jsonb, canvas_data jsonb, reading_materials_data jsonb,
        created_at timestamptz DEFAULT now(), updated_at timestamptz, copy_count int DEFAULT 0
      );
      CREATE TEMP TABLE course_slides (course_id uuid, page_number int, title text, content jsonb, slide_type text);
      CREATE TEMP TABLE picture_books (user_id uuid, book_data jsonb);
      CREATE TEMP TABLE ppt_images (id uuid DEFAULT gen_random_uuid(), user_id uuid, category_id uuid, created_at timestamptz DEFAULT now());
      CREATE TEMP TABLE ppt_categories (id uuid);
      CREATE TEMP TABLE videos (user_id uuid, created_at timestamptz);
      CREATE TEMP TABLE voice_configs (user_id uuid, created_at timestamptz);
      CREATE TEMP TABLE generation_tasks (user_id uuid, status text, finished_at timestamptz);
    `);
    let user = { id: randomUUID(), role: 'creator', organizationId: null };
    const teacherA = user;
    const teacherB = { ...user, id: randomUUID() };
    const dependencies = {
      '@/lib/auth': { authenticate: () => ({ user, success: !!user }) },
      '@/lib/db': { db, createServerClient: () => ({ connect: async () => ({
        query: db.query.bind(db), release() {},
      }) }) },
      '@/lib/author-work-write': { withAuthorWorkWrite: fn => fn(db), previewAuthorWrites: () => false },
      '@/lib/schedule-activity-cover': { scheduleActivityCover() {} },
      '@/lib/persistRemoteImage': { persistComfyImagesInValue: async value => value },
    };
    const list = loadRoute('courses', dependencies);
    const detail = loadRoute('courses/[id]', dependencies);
    const copy = loadRoute('courses/[id]/copy', dependencies);
    const stats = loadRoute('stats', dependencies);
    const images = loadRoute('ppt-images', dependencies);
    const oldStats = loadRoute('dashboard/stats', dependencies);
    const own = randomUUID(), shared = randomUUID(), orphan = randomUUID();
    await db.query(`INSERT INTO courses(id,user_id,title,is_public,status) VALUES
      ($1,$2,'lesson A',false,'draft'), ($3,$4,'lesson B',true,'published'),
      ($5,NULL,'lesson orphan',false,'draft'), (gen_random_uuid(),$4,'unreleased',true,'draft')`,
      [own, teacherA.id, shared, teacherB.id, orphan]);
    const content = { courseTitle: 'Shared lesson' };
    await db.query('UPDATE courses SET course_data=$1, canvas_data=$2 WHERE id=$3',
      [content, { slides: ['welcome'] }, shared]);
    await db.query("INSERT INTO course_slides VALUES ($1,1,'Welcome','{}','content')", [shared]);
    await db.query("INSERT INTO picture_books VALUES ($1,'{}'),($2,'{}'),($1,'{\"_caseSourceId\":\"source\"}')",
      [teacherA.id, teacherB.id]);
    await db.query('INSERT INTO ppt_images(user_id) VALUES ($1), ($2), ($2)', [teacherA.id, teacherB.id]);
    const request = query => new Request('http://localhost/api/courses' + query);
    const library = async query => (await list.GET(request(query))).json();
    const ids = page => page.data.map(row => row.id);
    const mediaList = async () => (await images.GET(request(''))).json();
    assert.deepEqual((await mediaList()).data.map(row => row.user_id), [teacherA.id]);
    assert.equal((await mediaList()).pagination.total, 1);
    assert.equal((await (await stats.GET(request(''))).json()).data.media.images, 1);
    assert.deepEqual(ids(await library('')), [own]);
    const result = await library('?view=library&search=lesson&status=draft&limit=1');
    assert.deepEqual(ids(result), [own]);
    assert.deepEqual(result.counts, { all: 1, draft: 1, published: 0 });
    assert.equal(result.pagination.total, 1);
    assert.deepEqual(ids(await library('?view=library&page=2&limit=1')), []);
    assert.deepEqual(ids(await library('?public=true')), [shared]);
    assert.deepEqual(ids(await library('?view=library&public=true')), [own]);
    assert.equal((await detail.GET(request(''), { params: { id: shared } })).status, 404);
    assert.deepEqual(ids(await library('?userId=' + teacherB.id)), []);
    assert.equal((await detail.GET(request(''), { params: { id: own } })).status, 200);
    assert.equal((await detail.GET(request(''), { params: { id: orphan } })).status, 404);
    assert.deepEqual((await (await stats.GET(request(''))).json()).data.content, { total: 2, courses: 1, pictureBooks: 1 });
    assert.equal((await (await oldStats.GET(request(''))).json()).data.assets.totalCourses, 1);
    const requestId = randomUUID();
    const copyRequest = () => new Request('http://localhost/api/courses/copy', {
      method: 'POST', body: JSON.stringify({ requestId }),
    });
    const copyId = async () => (await (await copy.POST(copyRequest(), { params: { id: shared } })).json()).data.id;
    const id = await copyId();
    assert.equal(await copyId(), id);
    const saved = (await (await detail.GET(request(''), { params: { id } })).json()).data;
    assert.equal(saved.user_id, teacherA.id);
    assert.deepEqual(saved.course_data, content);
    assert.deepEqual(saved.canvas_data, { slides: ['welcome'] });
    assert.equal((await db.query('SELECT * FROM course_slides WHERE course_id=$1', [id])).rowCount, 1);
    const create = await list.POST(new Request('http://localhost/api/courses', {
      method: 'POST', body: JSON.stringify({ title: 'new draft' }),
    }));
    assert.equal((await create.json()).data.user_id, teacherA.id);
    user = teacherB;
    assert.deepEqual((await mediaList()).data.map(row => row.user_id), [teacherB.id, teacherB.id]);
    assert.equal((await library('?view=library')).counts.all, 2);
    assert.equal((await detail.GET(request(''), { params: { id: shared } })).status, 200);
    assert.equal((await detail.GET(request(''), { params: { id } })).status, 404);
    assert.equal((await detail.DELETE(request(''), { params: { id } })).status, 404);
    user = teacherA;
    assert.equal((await detail.DELETE(request(''), { params: { id } })).status, 200);
    user = null;
    assert.equal((await list.GET(request(''))).status, 401);
    assert.equal((await detail.GET(request(''), { params: { id: shared } })).status, 401);
  } finally {
    await db.end();
  }
});
