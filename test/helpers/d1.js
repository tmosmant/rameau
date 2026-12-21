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
  arguments() {
    const values = this.params.map(toSqlite);
    // node:sqlite binds ?NNN by name and bare ? positionally.
    if (/\?\d+/.test(this.sql)) return [Object.fromEntries(values.map((value, i) => [`?${i + 1}`, value]))];
    return values;
  }
  async first() {
    return this.db.prepare(this.sql).get(...this.arguments()) ?? null;
  }
  async all() {
    return { results: this.db.prepare(this.sql).all(...this.arguments()) };
  }
  async run() {
    const { changes } = this.db.prepare(this.sql).run(...this.arguments());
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
