import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const pools = sqliteTable("pools", {
  id: integer("id").primaryKey(),
  version: integer("version").notNull(),
  state: text("state").notNull(),
  writer: text("writer").notNull(),
});

// Only open public lobbies have a listing. One active listing per owner.
export const matchRooms = sqliteTable("match_rooms", {
  owner: text("owner").primaryKey(),
  session: text("session").notNull(),
  address: text("address").notNull().unique(),
  nickname: text("nickname").notNull(),
  cabinet: integer("cabinet").notNull(),
  tray: integer("tray").notNull(),
  seconds: integer("seconds").notNull(),
  seats: integer("seats").notNull(),
  expires: integer("expires").notNull(),
});

// A new room seeds its own two meters at first start. Reuse on rematch.
export const matchPots = sqliteTable("match_pots", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  session: text("session").notNull(),
  version: integer("version").notNull(),
  state: text("state").notNull(),
  writer: text("writer").notNull(),
  updated: integer("updated").notNull(),
});

// Each authenticated seat reports the replay. Only rounds confirmed by
// all finishers are included in the player's machine records.
export const matchResults = sqliteTable("match_results", {
  player: text("player").notNull(),
  room: text("room").notNull(),
  round: text("round").notNull(),
  seat: integer("seat").notNull(),
  cabinet: integer("cabinet").notNull(),
  score: integer("score").notNull(),
  won: integer("won").notNull(),
  report: text("report"),
}, table => [
  uniqueIndex("match_player_round").on(table.player, table.room, table.round),
  uniqueIndex("match_round_seat").on(table.room, table.round, table.seat),
]);

export const seats = sqliteTable("seats", {
  id: text("id").primaryKey(),
  seq: integer("seq").notNull(),
  collected: integer("collected").notNull(),
  receipt: text("receipt").notNull(),
  allowance: integer("allowance").notNull(),
  updated: integer("updated").notNull(),
});

export const players = sqliteTable("players", {
  id: text("id").primaryKey(),
  state: text("state"),
  revision: integer("revision").notNull().default(0),
  editedBalance: integer("edited_balance"),
  active: text("active"),
  platform: text("platform"),
  seen: integer("seen").notNull().default(0),
  allowance: integer("allowance").notNull().default(0),
  receipt: text("receipt"),
  browserSession: text("link").unique(),
  browserExpiry: integer("deadline"),
  device: text("device").unique(),
  expires: integer("expires"),
});

export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey(),
  username: text("username").notNull(),
  salt: text("salt").notNull(),
  verifier: text("verifier").notNull(),
  iterations: integer("iterations").notNull(),
  role: text("role").notNull().default("user"),
});

export const adminChanges = sqliteTable("admin_changes", {
  ticket: text("ticket").primaryKey(),
  actor: text("actor").notNull(),
  target: text("target").notNull(),
  before: integer("before_units").notNull(),
  after: integer("after_units").notNull(),
  at: integer("at").notNull(),
});

export const loginLimits = sqliteTable("login_limits", {
  id: text("id").primaryKey(),
  attempts: integer("attempts").notNull(),
  until: integer("until").notNull(),
});

export const securityKeys = sqliteTable("security_keys", {
  account: text("account").primaryKey(),
  credential: text("credential").notNull().unique(),
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull(),
  registered: integer("registered").notNull(),
});

export const keyChecks = sqliteTable("key_checks", {
  id: text("id").primaryKey(),
  code: text("code").unique(),
  challenge: text("challenge").notNull(),
  kind: text("kind").notNull(),
  expires: integer("expires").notNull(),
  verified: integer("verified").notNull().default(0),
});
