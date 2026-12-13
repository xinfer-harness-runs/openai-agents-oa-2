import pg from 'pg'
import type {PoolClient} from 'pg'

export class Database extends pg.Pool {
  constructor() {
    if(!process.env.DATABASE_URL) throw Error('DATABASE_URL is required')
    super({connectionString:process.env.DATABASE_URL,max:10})
  }
  async migrate() {
    await this.transaction(async db=>{
      await db.query('SELECT pg_advisory_xact_lock(17503812)')
      await db.query(`
        CREATE TABLE IF NOT EXISTS games(id uuid PRIMARY KEY, snapshot jsonb NOT NULL);
        CREATE TABLE IF NOT EXISTS copies(
          id uuid PRIMARY KEY, name text NOT NULL, address text NOT NULL UNIQUE,
          alive_until timestamptz NOT NULL, cpu real NOT NULL, memory real NOT NULL
        );
        ALTER TABLE games ADD COLUMN IF NOT EXISTS owner uuid;
        CREATE INDEX IF NOT EXISTS games_owner ON games(owner);
        CREATE INDEX IF NOT EXISTS games_tokens ON games USING gin ((snapshot->'tokens'));
        CREATE TABLE IF NOT EXISTS players (
          id uuid PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL,
          password text NOT NULL, rating integer NOT NULL DEFAULT 1500,
          confirmed boolean NOT NULL DEFAULT true
        );
        CREATE TABLE IF NOT EXISTS invitations (
          game uuid REFERENCES games, sender uuid REFERENCES players, recipient uuid REFERENCES players,
          sent timestamptz DEFAULT clock_timestamp(), mailed boolean NOT NULL
        );
        CREATE INDEX IF NOT EXISTS invite_limit ON invitations(sender,sent) WHERE mailed;
        CREATE TABLE IF NOT EXISTS rating_changes (
          match uuid, player uuid REFERENCES players, before int NOT NULL, after int NOT NULL, PRIMARY KEY(match,player)
        );
        CREATE INDEX IF NOT EXISTS games_match ON games((snapshot->>'matchId'));
        CREATE TABLE IF NOT EXISTS test_mail(id bigserial PRIMARY KEY, recipient text NOT NULL, subject text NOT NULL, body text NOT NULL);
        CREATE INDEX IF NOT EXISTS test_mail_recipient ON test_mail(recipient,id);
        CREATE TABLE IF NOT EXISTS codes (
          player uuid REFERENCES players, purpose text, code text NOT NULL, expires timestamptz NOT NULL,
          tries int NOT NULL DEFAULT 0, PRIMARY KEY(player,purpose)
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token text PRIMARY KEY, player uuid NOT NULL REFERENCES players
        );
      `)
    })
  }
  async transaction<T>(work:(db:PoolClient)=>Promise<T>):Promise<T> {
    const db=await this.connect()
    try {
      await db.query('BEGIN')
      const result=await work(db)
      await db.query('COMMIT')
      return result
    } catch(error) {
      await db.query('ROLLBACK')
      throw error
    } finally { db.release() }
  }
}
