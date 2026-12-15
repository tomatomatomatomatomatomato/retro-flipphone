export class GameRepository {
  constructor(private readonly db: D1Database) {}

  async best(owner: string) {
    return (await this.db.prepare('SELECT best_score FROM game_scores WHERE auth_user_id = ?1')
      .bind(owner).first<number>('best_score')) ?? 0
  }

  async submit(owner: string, score: number) {
    // Compare at write time so late requests from another device cannot lower a record.
    await this.db.prepare(`
      INSERT INTO game_scores(auth_user_id, best_score) VALUES (?1, ?2)
      ON CONFLICT(auth_user_id) DO UPDATE SET
        best_score = excluded.best_score, updated_at = excluded.updated_at
      WHERE excluded.best_score > game_scores.best_score
    `).bind(owner, score).run()
    return this.best(owner)
  }
}
