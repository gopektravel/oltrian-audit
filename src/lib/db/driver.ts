/**
 * Database driver abstraction.
 *
 * Two implementations:
 *  - PGlite (embedded Postgres WASM) for local development and hermetic tests
 *  - postgres-js for Supabase / any real Postgres server
 *
 * Everything above this layer speaks standard SQL through `Db`.
 */

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
}

export interface Db {
  readonly dialect: "pglite" | "postgres";
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  many<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Minimal client shape shared by pglite and postgres-js. */
interface RawClient {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }> | { rows: unknown[] };
  /** Run a multi-statement SQL string (no parameters). */
  exec?(sql: string): Promise<unknown> | unknown;
  close?(): Promise<void> | void;
  /** Run fn on a reserved connection wrapped in a real transaction. */
  begin?<T>(fn: (tx: { query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }> }) => Promise<T>): Promise<T>;
}

export class SqlDb implements Db {
  constructor(
    readonly dialect: "pglite" | "postgres",
    private readonly raw: RawClient,
  ) {}

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const res = await this.raw.query(sql, params);
    return { rows: res.rows as T[] };
  }

  async one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const { rows } = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async many<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const { rows } = await this.query<T>(sql, params);
    return rows;
  }

  async exec(sql: string): Promise<void> {
    if (this.raw.exec) {
      await this.raw.exec(sql);
      return;
    }
    await this.raw.query(sql);
  }

  private tx: Promise<unknown> = Promise.resolve();

  async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    if (this.raw.begin) {
      // Real Postgres: postgres-js reserves one connection for the transaction.
      return this.raw.begin(async (tx) => fn(new SqlDb(this.dialect, tx)));
    }
    // One connection, no reserved tx handle (PGlite, memory): a second
    // transaction starting mid-way would issue its BEGIN/COMMIT inside the
    // first one and corrupt both. Serialise them on this connection.
    const run = this.tx.then(async () => {
      await this.exec("begin");
      try {
        const result = await fn(this);
        await this.exec("commit");
        return result;
      } catch (err) {
        await this.exec("rollback");
        throw err;
      }
    });
    this.tx = run.catch(() => undefined);
    return run;
  }

  async close(): Promise<void> {
    if (this.raw.close) await this.raw.close();
  }
}
