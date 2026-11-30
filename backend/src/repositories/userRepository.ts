import type { User } from '../domain/user'

export class UserRepository {
  constructor(private db: D1Database) {}

  async findByAuthId(authId: string): Promise<User | null> {
    const row = await this.db
      .prepare(
        'SELECT user_number, credit_balance FROM users WHERE auth_user_id = ?1',
      )
      .bind(authId)
      .first<{ user_number: string; credit_balance: number }>()
    return row
      ? { userNumber: row.user_number, creditBalance: row.credit_balance }
      : null
  }

  async insertIfAvailable(authId: string, number: string): Promise<void> {
    // DO NOTHING handles both unique constraints without resetting an existing balance.
    // CHECK violations and infrastructure failures still propagate as errors.
    await this.db
      .prepare(
        'INSERT INTO users (auth_user_id, user_number) VALUES (?1, ?2) ON CONFLICT DO NOTHING',
      )
      .bind(authId, number)
      .run()
  }
}
