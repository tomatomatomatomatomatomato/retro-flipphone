import { checkRequest, creditWrite } from './creditRepository'

export type Mailbox = 'inbox' | 'outbox'

interface Message {
  id: number
  senderNumber: string
  recipientNumber: string
  content: string
  sentAt: string
}

export class MessageRepository {
  constructor(private readonly db: D1Database) {}

  async send(senderId: string, recipientNumber: string, content: string, requestId: string) {
    await creditWrite(this.db
      .prepare(`
        INSERT INTO messages (sender_id, recipient_id, content, request_id)
        SELECT ?1, auth_user_id, ?3, ?4 FROM users WHERE user_number = ?2
        ON CONFLICT(sender_id, request_id) DO NOTHING
      `)
      .bind(senderId, recipientNumber, content, requestId)
      .run(), true)
    checkRequest(await this.db.prepare(`
      SELECT (u.user_number = ?2 AND m.content = ?3) AS matches
      FROM messages m JOIN users u ON u.auth_user_id = m.recipient_id
      WHERE m.sender_id = ?1 AND m.request_id = ?4
    `).bind(senderId, recipientNumber, content, requestId).first<{ matches: number }>())
  }

  async list(authId: string, mailbox: Mailbox) {
    const owner = mailbox === 'inbox' ? 'recipient_id' : 'sender_id'
    const { results } = await this.db
      .prepare(`
        SELECT m.id, sender.user_number AS senderNumber,
               recipient.user_number AS recipientNumber,
               m.content, m.sent_at AS sentAt
        FROM messages AS m
        JOIN users AS sender ON sender.auth_user_id = m.sender_id
        JOIN users AS recipient ON recipient.auth_user_id = m.recipient_id
        WHERE m.${owner} = ?1
        ORDER BY m.sent_at DESC, m.id DESC
        LIMIT 10
      `)
      .bind(authId)
      .all<Message>()
    return results
  }
}
