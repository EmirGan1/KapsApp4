import type { Client } from '@libsql/client';

/**
 * Safe, isolated KapChess database schema initialization.
 * Only creates `kapchess_*` tables and indexes; never alters or deletes any KapsApp core tables.
 */
export async function initKapChessSchema(client: Client): Promise<void> {
  const statements: string[] = [
    `CREATE TABLE IF NOT EXISTS kapchess_profiles (
      user_id INTEGER PRIMARY KEY,
      settings_json TEXT NOT NULL DEFAULT '{}',
      league_division TEXT NOT NULL DEFAULT 'Bronze',
      league_points INTEGER NOT NULL DEFAULT 0,
      league_week_key TEXT NOT NULL DEFAULT '',
      daily_streak INTEGER NOT NULL DEFAULT 0,
      last_active_day TEXT NOT NULL DEFAULT '',
      bot_wins_json TEXT NOT NULL DEFAULT '{}',
      puzzle_rush_best_3m INTEGER NOT NULL DEFAULT 0,
      puzzle_rush_best_5m INTEGER NOT NULL DEFAULT 0,
      puzzle_rush_best_survival INTEGER NOT NULL DEFAULT 0,
      puzzle_battle_wins INTEGER NOT NULL DEFAULT 0,
      puzzle_battle_losses INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_ratings (
      user_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      rating INTEGER NOT NULL DEFAULT 1200,
      rd REAL NOT NULL DEFAULT 350,
      volatility REAL NOT NULL DEFAULT 0.06,
      games_played INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0,
      peak_rating INTEGER NOT NULL DEFAULT 1200,
      lowest_rating INTEGER NOT NULL DEFAULT 1200,
      last_updated_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, category)
    )`,

    `CREATE INDEX IF NOT EXISTS idx_kapchess_ratings_cat_rating ON kapchess_ratings(category, rating DESC)`,

    `CREATE TABLE IF NOT EXISTS kapchess_rating_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      rating INTEGER NOT NULL,
      delta INTEGER NOT NULL DEFAULT 0,
      game_id TEXT,
      created_at INTEGER NOT NULL
    )`,

    `CREATE INDEX IF NOT EXISTS idx_kapchess_rating_hist_user ON kapchess_rating_history(user_id, category, created_at DESC)`,

    `CREATE TABLE IF NOT EXISTS kapchess_games (
      id TEXT PRIMARY KEY,
      mode TEXT NOT NULL,
      variant TEXT NOT NULL DEFAULT 'standard',
      rated INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      result TEXT NOT NULL DEFAULT '*',
      termination TEXT,
      winner TEXT,
      time_control_json TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'blitz',
      initial_fen TEXT NOT NULL,
      final_fen TEXT NOT NULL,
      white_id INTEGER,
      white_name TEXT NOT NULL,
      white_rating INTEGER NOT NULL DEFAULT 1200,
      white_is_bot INTEGER NOT NULL DEFAULT 0,
      white_bot_id TEXT,
      black_id INTEGER,
      black_name TEXT NOT NULL,
      black_rating INTEGER NOT NULL DEFAULT 1200,
      black_is_bot INTEGER NOT NULL DEFAULT 0,
      black_bot_id TEXT,
      white_time_ms INTEGER NOT NULL DEFAULT 300000,
      black_time_ms INTEGER NOT NULL DEFAULT 300000,
      moves_json TEXT NOT NULL DEFAULT '[]',
      variant_state_json TEXT NOT NULL DEFAULT '{}',
      opening_eco TEXT DEFAULT 'A00',
      opening_name TEXT DEFAULT 'Unclassified Opening',
      pgn TEXT DEFAULT '',
      white_rating_delta INTEGER,
      black_rating_delta INTEGER,
      tournament_id TEXT,
      club_match_id TEXT,
      created_at INTEGER NOT NULL,
      last_move_at INTEGER NOT NULL,
      completed_at INTEGER
    )`,

    `CREATE INDEX IF NOT EXISTS idx_kapchess_games_white ON kapchess_games(white_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_kapchess_games_black ON kapchess_games(black_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_kapchess_games_status ON kapchess_games(status, mode)`,

    `CREATE TABLE IF NOT EXISTS kapchess_bookmarks (
      user_id INTEGER NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      collection_name TEXT NOT NULL DEFAULT 'Favorites',
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, target_type, target_id)
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_puzzle_progress (
      user_id INTEGER NOT NULL,
      puzzle_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'solved',
      attempts INTEGER NOT NULL DEFAULT 1,
      last_attempt_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, puzzle_id)
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_academy_progress (
      user_id INTEGER NOT NULL,
      lesson_id TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      steps_completed INTEGER NOT NULL DEFAULT 0,
      review_due_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, lesson_id)
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_repertoires (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      color TEXT NOT NULL DEFAULT 'w',
      name TEXT NOT NULL,
      eco TEXT NOT NULL DEFAULT 'A00',
      moves_san_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      ease REAL NOT NULL DEFAULT 2.5,
      next_review_at INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_studies (
      id TEXT PRIMARY KEY,
      owner_id INTEGER NOT NULL,
      owner_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0,
      initial_fen TEXT NOT NULL,
      moves_json TEXT NOT NULL DEFAULT '[]',
      annotations_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'swiss',
      variant TEXT NOT NULL DEFAULT 'standard',
      time_control_json TEXT NOT NULL,
      rated INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'upcoming',
      max_players INTEGER NOT NULL DEFAULT 32,
      rounds_total INTEGER NOT NULL DEFAULT 5,
      current_round INTEGER NOT NULL DEFAULT 0,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      club_id TEXT,
      created_by INTEGER NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      started_at INTEGER,
      ends_at INTEGER,
      pairings_json TEXT NOT NULL DEFAULT '[]'
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_tournament_players (
      tournament_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      rating INTEGER NOT NULL DEFAULT 1200,
      score REAL NOT NULL DEFAULT 0,
      buchholz REAL NOT NULL DEFAULT 0,
      sb_score REAL NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      had_bye INTEGER NOT NULL DEFAULT 0,
      opponents_json TEXT NOT NULL DEFAULT '[]',
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (tournament_id, user_id)
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_clubs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 1,
      owner_id INTEGER NOT NULL,
      owner_name TEXT NOT NULL,
      accent_color TEXT NOT NULL DEFAULT '#10b981',
      created_at INTEGER NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_club_members (
      club_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (club_id, user_id)
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_club_posts (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      author_id INTEGER NOT NULL,
      author_name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'discussion',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_vote_chess (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      title TEXT NOT NULL,
      fen TEXT NOT NULL,
      moves_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      turn TEXT NOT NULL DEFAULT 'w',
      votes_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_achievements (
      user_id INTEGER NOT NULL,
      achievement_id TEXT NOT NULL,
      unlocked_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, achievement_id)
    )`,

    `CREATE TABLE IF NOT EXISTS kapchess_challenges (
      id TEXT PRIMARY KEY,
      challenger_id INTEGER NOT NULL,
      challenger_name TEXT NOT NULL,
      challenger_rating INTEGER NOT NULL DEFAULT 1200,
      target_id INTEGER,
      target_username TEXT,
      variant TEXT NOT NULL DEFAULT 'standard',
      time_control_json TEXT NOT NULL,
      rated INTEGER NOT NULL DEFAULT 1,
      color_pref TEXT NOT NULL DEFAULT 'random',
      status TEXT NOT NULL DEFAULT 'open',
      game_id TEXT,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    )`,
  ];

  for (const sql of statements) {
    await client.execute(sql);
  }
}
