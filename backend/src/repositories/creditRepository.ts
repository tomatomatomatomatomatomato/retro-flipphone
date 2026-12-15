import { ApiError } from '../domain/user'

// A constraint failure in a trigger rejects the entire D1 statement.
export async function creditWrite(operation: Promise<unknown>, message = false) {
  try {
    await operation
  } catch (error) {
    if (String(error).includes('INSUFFICIENT_CREDITS'))
      throw new ApiError(409, 'INSUFFICIENT_CREDITS', message
        ? '보유한 알이 부족하여 문자를 보낼 수 없습니다.' : '보유한 알이 부족하여 선물할 수 없습니다.')
    if (String(error).includes('CREDIT_OVERFLOW'))
      throw new ApiError(409, 'CREDIT_OVERFLOW', '받는 사람의 보유 한도를 초과합니다.')
    throw error
  }
}

export function checkRequest(row: { matches: number } | null) {
  if (!row) throw new ApiError(404, 'RECIPIENT_NOT_FOUND', '등록되지 않은 사용자 번호입니다.')
  if (!row.matches) throw new ApiError(409, 'REQUEST_CONFLICT', '이미 다른 내용으로 처리된 요청입니다.')
}

export class CreditRepository {
  constructor(private readonly db: D1Database) {}

  async gift(owner: string, number: string, amount: number, id: string) {
    await creditWrite(this.db.prepare(`
      INSERT INTO credit_transactions(kind, owner_id, recipient_id, amount, request_id)
      SELECT 'gift', ?1, auth_user_id, ?3, ?4 FROM users WHERE user_number = ?2
      ON CONFLICT(owner_id, kind, request_id) DO NOTHING
    `).bind(owner, number, amount, id).run())
    checkRequest(await this.db.prepare(`
      SELECT (u.user_number = ?2 AND t.amount = ?3) AS matches
      FROM credit_transactions t JOIN users u ON u.auth_user_id = t.recipient_id
      WHERE t.owner_id = ?1 AND t.kind = 'gift' AND t.request_id = ?4
    `).bind(owner, number, amount, id).first<{ matches: number }>())
  }

  async summary(owner: string) {
    const [account, history] = await this.db.batch<Record<string, unknown>>([
      this.db.prepare(`SELECT credit_balance AS balance, message_cost AS messageCost
        FROM users CROSS JOIN credit_policy WHERE auth_user_id = ?1`).bind(owner),
      this.db.prepare(`
        SELECT t.id, CASE WHEN t.kind = 'gift' THEN
          CASE WHEN t.owner_id = ?1 THEN 'sent' ELSE 'received' END ELSE t.kind END AS kind,
          t.amount, t.created_at AS createdAt, other.user_number AS peer
        FROM credit_transactions t
        LEFT JOIN users other ON other.auth_user_id =
          CASE WHEN t.owner_id = ?1 THEN t.recipient_id ELSE t.owner_id END
        WHERE t.owner_id = ?1 OR t.recipient_id = ?1 ORDER BY t.id DESC LIMIT 10
      `).bind(owner),
    ])
    return { ...account.results[0], history: history.results }
  }
}
