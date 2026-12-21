// Un D1 minimal au-dessus de node:sqlite, pour tester le Worker sans Cloudflare.
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const toSqlite = value => value instanceof Uint8Array ? value : value === undefined ? null : value;

class Statement {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }
  bind(...params) {
    return new Statement(this.db, this.sql, params);
  }
  prepared() {
    // D1 accepte ?1, ?2… : node:sqlite aussi, avec des paramètres positionnels.
    return this.db.prepare(this.sql);
  }
  async first() {
    return this.prepared().get(...this.params.map(toSqlite)) ?? null;
  }
  async all() {
    return { results: this.prepared().all(...this.params.map(toSqlite)) };
  }
  async run() {
    const { changes } = this.prepared().run(...this.params.map(toSqlite));
    return { meta: { changes, size_after: this.db.prepare('SELECT page_count * page_size AS size FROM pragma_page_count, pragma_page_size').get().size } };
  }
}

export function createD1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const folder = new URL('../../migrations/', import.meta.url);
  for (const file of readdirSync(folder).filter(name => name.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(file, folder), 'utf8'));
  }
  return {
    raw: db,
    prepare: sql => new Statement(db, sql),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
