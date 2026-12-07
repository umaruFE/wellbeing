import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// One persisted acceptance receipt per prompt. The turn counter is shared by all
// workers so adding cards does not give the first submitting workflow extra turns.
export class JobQueue {
  constructor(file) {
    if (file !== ':memory:') {
      // SQLite releases this lock on process exit, including an unclean shutdown.
      this.owner = new DatabaseSync(file + '.owner');
      try {
        this.owner.exec('BEGIN EXCLUSIVE');
      } catch {
        this.owner.close();
        throw new Error('另一个调度进程正在使用这个队列');
      }
    }
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS lanes (name TEXT PRIMARY KEY, turn INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT UNIQUE NOT NULL, lane TEXT NOT NULL, kind TEXT NOT NULL, pinned TEXT,
        state TEXT NOT NULL, payload TEXT, worker TEXT, remote TEXT, error TEXT
      );
      CREATE INDEX IF NOT EXISTS pending ON jobs(state,kind,lane);
      UPDATE jobs SET state='failed',error='调度器在提交时重启，需核对原 GPU 任务',payload=NULL WHERE state='sending';`);
  }

  add(lane, kind, pinned, body) {
    const id = 'pool_' + randomUUID();
    this.db.prepare('INSERT OR IGNORE INTO lanes(name) VALUES (?)').run(lane);
    this.db.prepare("INSERT INTO jobs(id,lane,kind,pinned,state,payload) VALUES(?,?,?,?,'queued',?)")
      .run(id, lane, kind, pinned, JSON.stringify(body));
    return id;
  }

  claim(worker) {
    const slots = worker.kinds.map(() => '?').join(',');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const job = this.db.prepare(`SELECT j.id,j.lane,j.payload FROM jobs j JOIN lanes l ON j.lane=l.name
        WHERE j.state='queued' AND (j.pinned IS NULL OR j.pinned=?) AND j.kind IN (${slots})
        ORDER BY l.turn,j.rowid LIMIT 1`).get(worker.id, ...worker.kinds);
      if (job) {
        this.db.prepare("UPDATE jobs SET state='sending',worker=? WHERE id=?").run(worker.id, job.id);
        this.db.prepare('UPDATE lanes SET turn=(SELECT max(turn)+1 FROM lanes) WHERE name=?').run(job.lane);
      }
      this.db.exec('COMMIT');
      return job;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  finish(id, remote, error) {
    this.db.prepare('UPDATE jobs SET state=?, remote=?, error=?, payload=NULL WHERE id=?')
      .run(error ? 'failed' : 'submitted', remote, error, id);
  }

  lookup(id) {
    return this.db.prepare('SELECT state,worker,remote,error FROM jobs WHERE id=?').get(id);
  }

  waiting() {
    return this.db.prepare("SELECT lane,count(*) AS count FROM jobs WHERE state='queued' GROUP BY lane").all();
  }

  close() { this.db.close(); this.owner?.close(); }
}
