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

  async send(senderId: string, recipientNumber: string, content: string) {
    const result = await this.db
      .prepare(`
        INSERT INTO messages (sender_id, recipient_id, content)
        SELECT ?1, auth_user_id, ?3 FROM users WHERE user_number = ?2
      `)
      .bind(senderId, recipientNumber, content)
      .run()
    return result.meta.changes === 1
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
