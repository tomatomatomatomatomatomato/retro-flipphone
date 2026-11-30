interface PhoneRow {
  decorationJson: string
  revision: number
  savedAt: string
}

export class PhoneDecorationRepository {
  constructor(private readonly db: D1Database) {}

  async find(authId: string) {
    const row = await this.db.prepare(`
      SELECT decoration_json AS decorationJson, revision, saved_at AS savedAt
      FROM phone_decorations WHERE auth_user_id = ?1
    `).bind(authId).first<PhoneRow>()
    return row && {
      decoration: JSON.parse(row.decorationJson) as unknown,
      revision: row.revision,
      savedAt: row.savedAt,
    }
  }

  save(authId: string, decorationJson: string, revision: number) {
    const statement = revision === 0
      ? this.db.prepare(`
          INSERT INTO phone_decorations (auth_user_id, decoration_json, revision, saved_at)
          VALUES (?1, ?2, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
          ON CONFLICT (auth_user_id) DO NOTHING
          RETURNING revision, saved_at AS savedAt
        `).bind(authId, decorationJson)
      : this.db.prepare(`
          UPDATE phone_decorations
          SET decoration_json = ?2, revision = revision + 1,
              saved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE auth_user_id = ?1 AND revision = ?3
          RETURNING revision, saved_at AS savedAt
        `).bind(authId, decorationJson, revision)
    return statement.first<Omit<PhoneRow, 'decorationJson'>>()
  }
}
