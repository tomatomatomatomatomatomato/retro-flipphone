import { imageLimits } from '../../../frontend/src/domain/phoneImages'

export class PhoneImageRepository {
  constructor(private readonly db: D1Database) {}

  list(owner: string) {
    return this.db.prepare(`
      SELECT id, content_type AS contentType, byte_size AS byteSize, state FROM phone_images
      WHERE auth_user_id = ?1 AND state IN ('ready', 'deleting') ORDER BY created_at DESC, id
    `).bind(owner).all<{ id: string; contentType: string; byteSize: number; state: 'ready' | 'deleting' }>()
  }

  find(owner: string, id: string) {
    return this.db.prepare(`
      SELECT content_type AS contentType, state FROM phone_images WHERE auth_user_id = ?1 AND id = ?2
    `).bind(owner, id).first<{ contentType: string; state: string }>()
  }

  reserve(owner: string, id: string, type: string, size: number) {
    return this.db.prepare(`
      INSERT INTO phone_images (auth_user_id, id, content_type, byte_size, state)
      SELECT ?1, ?2, ?3, ?4, 'uploading'
      FROM (
        SELECT count(*) AS files, coalesce(sum(byte_size), 0) AS bytes
        FROM phone_images WHERE auth_user_id = ?1
      )
      WHERE files < ?5 AND bytes + ?4 <= ?6
      RETURNING id
    `).bind(owner, id, type, size, imageLimits.count, imageLimits.accountBytes).first()
  }

  ready(owner: string, id: string) {
    return this.db.prepare(`
      UPDATE phone_images SET state = 'ready' WHERE auth_user_id = ?1 AND id = ?2 AND state = 'uploading'
    `).bind(owner, id).run()
  }

  markDeleting(owner: string, id: string) {
    return this.db.prepare(`
      UPDATE phone_images SET state = 'deleting'
      WHERE auth_user_id = ?1 AND id = ?2 AND state IN ('ready', 'deleting')
        AND NOT EXISTS (
          SELECT 1 FROM phone_decorations AS phone, json_tree(phone.decoration_json) AS field
          WHERE phone.auth_user_id = ?1 AND (
            (field.key = 'assetId' AND field.value = ?2) OR
            (field.key = 'catalogId' AND field.value = 'upload:' || ?2)
          )
        )
      RETURNING id
    `).bind(owner, id).first()
  }

  remove(owner: string, id: string, state: 'deleting' | 'uploading') {
    return this.db.prepare(`
      DELETE FROM phone_images WHERE auth_user_id = ?1 AND id = ?2 AND state = ?3
    `).bind(owner, id, state).run()
  }
}
