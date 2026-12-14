import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { URL as NodeURL } from 'node:url'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { handleRequest } from '../src/index'
import { authenticate, type AuthFetch } from '../src/middleware/auth'
import { ApiError, type Env } from '../src/domain/user'
import { UserRepository } from '../src/repositories/userRepository'
import { bootstrapUser, generateUserNumber } from '../src/services/userService'

const alice = '11111111-1111-4111-8111-111111111111'
const bob = '22222222-2222-4222-8222-222222222222'
const charlie = '33333333-3333-4333-8333-333333333333'
let mf: Miniflare
let db: D1Database
let env: Env
const authFetch: AuthFetch = async (url, options) => {
  assert.equal(String(url), 'https://test.supabase.co/auth/v1/user')
  assert.equal(options?.redirect, 'manual')
  assert.equal(
    new Headers(options?.headers).get('apikey'),
    'sb_publishable_test',
  )
  const token = new Headers(options?.headers).get('Authorization')
  const id = new Map([
    ['Bearer alice', alice],
    ['Bearer bob', bob],
    ['Bearer charlie', charlie],
  ]).get(token ?? '')
  if (id)
    return Response.json({
      id,
      identities: [{ provider: 'google' }],
    })
  return Response.json({ message: 'invalid token' }, { status: 401 })
}
const request = (
  path: string,
  token?: string,
  method = 'GET',
  origin = 'http://localhost:5173',
) =>
  new Request(`http://localhost${path}`, {
    method,
    headers: {
      Origin: origin,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })
const call = (path: string, token?: string, method = 'GET') =>
  handleRequest(request(path, token, method), env, authFetch)
const send = (token: string | undefined, data: object) =>
  handleRequest(new Request('http://localhost/api/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(data),
  }), env, authFetch)

async function registerMessageUsers() {
  await db.batch([
    db.prepare('INSERT INTO users (auth_user_id, user_number) VALUES (?1, ?2)').bind(alice, '12345678'),
    db.prepare('INSERT INTO users (auth_user_id, user_number) VALUES (?1, ?2)').bind(bob, '23456789'),
    db.prepare('INSERT INTO users (auth_user_id, user_number) VALUES (?1, ?2)').bind(charlie, '34567890'),
  ])
}

before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("test") } }',
      compatibilityDate: '2026-11-19',
      d1Databases: ['DB'],
      r2Buckets: ['PHONE_IMAGES'],
    }),
  )
  db = (await mf.getD1Database('DB')) as unknown as D1Database
  const schema = await readFile(
    new NodeURL('../migrations/0001_create_users.sql', import.meta.url),
    'utf8',
  )
  await db.prepare(schema).run()
  const messagesSchema = await readFile(
    new NodeURL('../migrations/0002_create_messages.sql', import.meta.url),
    'utf8',
  )
  await db.batch(messagesSchema.split(';').map((sql) => sql.trim()).filter(Boolean)
    .map((sql) => db.prepare(sql)))
  const phoneSchema = await readFile(
    new NodeURL('../migrations/0003_create_phone_decorations.sql', import.meta.url),
    'utf8',
  )
  await db.prepare(phoneSchema).run()
  const imageSchema = await readFile(
    new NodeURL('../migrations/0004_create_phone_images.sql', import.meta.url),
    'utf8',
  )
  // Prepare complete triggers, whose bodies contain their own semicolons.
  const imageStatements = imageSchema.match(/CREATE TRIGGER[\s\S]*?\nEND;|CREATE (?:TABLE|INDEX)[\s\S]*?;/g) ?? []
  await db.batch(imageStatements.map((sql) => db.prepare(sql)))
  env = {
    DB: db,
    PHONE_IMAGES: (await mf.getR2Bucket('PHONE_IMAGES')) as unknown as R2Bucket,
    SUPABASE_URL: 'https://test.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    ALLOWED_ORIGINS: 'http://localhost:5173',
  }
})
beforeEach(async () => {
  await db.prepare('DELETE FROM phone_decorations').run()
  await db.prepare('DELETE FROM phone_images').run()
  await db.prepare('DELETE FROM messages').run()
  await db.prepare('DELETE FROM users').run()
})
after(async () => {
  await mf?.dispose()
})

test('account phones are isolated and revision checks protect both creation and updates', async () => {
  await registerMessageUsers()
  const path = '/api/phone-decoration'
  const decoration = {
    designId: 'slim', colorId: 'pink', wallpaperId: 'night',
    stickers: [
      { id: 'wrap', catalogId: 'star', surface: 'front-top', x: -8, y: 21, rotation: 45, size: 145 },
      { id: 'back', catalogId: 'heart', surface: 'back', x: 0, y: 80, rotation: -90 },
      { id: 'left', catalogId: 'flower', surface: 'left-side', x: 100, y: 50, rotation: 0, size: 100 },
      { id: 'right', catalogId: 'music', surface: 'right-side', x: 55, y: 99, rotation: 180, size: 50 },
    ],
  }
  const put = (token: string | undefined, payload: unknown) => handleRequest(
    new Request(`http://localhost${path}`, {
      method: 'PUT',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: JSON.stringify(payload),
    }),
    env,
    authFetch,
  )
  assert.equal((await call(path)).status, 401)
  assert.equal((await put(undefined, { decoration, revision: 0 })).status, 401)
  assert.deepEqual(await (await call(path, 'alice')).json(), { phone: null })
  assert.equal((await put('alice', { decoration, revision: 1 })).status, 409)
  assert.equal((await put('alice', { decoration, revision: -1 })).status, 400)
  assert.equal((await put('alice', {
    revision: 0, decoration: { ...decoration, stickers: [decoration.stickers[0], decoration.stickers[0]] },
  })).status, 400)
  assert.equal((await put('alice', {
    revision: 0, decoration: { ...decoration, stickers: [{ ...decoration.stickers[0], x: -30 }] },
  })).status, 400)
  assert.equal((await put('alice', { decoration, revision: 0, extra: 'x'.repeat(256 * 1024) })).status, 413)

  const save = await put('alice', { decoration, revision: 0, auth_user_id: bob })
  assert.equal(save.status, 200)
  const saved = await save.json() as { phone: { revision: number; savedAt: string; decoration: unknown } }
  assert.equal(saved.phone.revision, 1)
  assert.deepEqual(saved.phone.decoration, decoration)
  assert.deepEqual(await (await call(path, 'alice')).json(), saved)
  assert.deepEqual(await (await call(`${path}?auth_user_id=${alice}`, 'bob')).json(), { phone: null })
  assert.equal((await put('alice', { decoration, revision: 0 })).status, 409)

  const writes = await Promise.all(['blue', 'mint'].map((colorId) =>
    put('alice', { decoration: { ...decoration, colorId }, revision: 1 })))
  assert.deepEqual(writes.map((response) => response.status).sort(), [200, 409])
  const latest = await writes.find((response) => response.ok)!.json() as typeof saved
  assert.equal(latest.phone.revision, 2)
  assert.deepEqual(await (await call(path, 'alice')).json(), latest)
  assert.equal((await put('bob', { decoration, revision: 0 })).status, 200)
  assert.deepEqual(await (await call(path, 'alice')).json(), latest)
})

test('private phone images survive rereads, reject invalid input and protect stored references', async () => {
  await registerMessageUsers()
  const path = '/api/phone-images'
  const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=', 'base64'))
  const upload = (token?: string, bytes = png, contentType = 'image/png') => handleRequest(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': contentType, ...(token && { Authorization: `Bearer ${token}` }) },
      body: bytes,
    }), env, authFetch,
  )
  assert.equal((await upload()).status, 401)
  assert.equal((await upload('alice', png, 'image/svg+xml')).status, 415)
  assert.equal((await upload('alice', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status, 400)
  assert.equal((await upload('alice', new Uint8Array(2 * 1024 * 1024 + 1))).status, 413)
  const tooWide = png.slice()
  new DataView(tooWide.buffer).setUint32(16, 2049)
  assert.equal((await upload('alice', tooWide)).status, 400)

  const posted = await upload('alice')
  assert.equal(posted.status, 201, await posted.clone().text())
  const { image } = await posted.json() as { image: { id: string } }
  const item = `${path}/${image.id}`
  const download = await call(item, 'alice')
  assert.equal(download.headers.get('Content-Type'), 'image/png')
  assert.equal(download.headers.get('Cache-Control'), 'no-store')
  assert.equal(download.headers.get('X-Content-Type-Options'), 'nosniff')
  assert.deepEqual(new Uint8Array(await download.arrayBuffer()), png)
  assert.deepEqual(await (await call(path, 'alice')).json(), { images: [image] })
  assert.deepEqual(await (await call(path, 'bob')).json(), { images: [] })
  assert.equal((await call(item)).status, 401)
  assert.equal((await call(item, 'bob')).status, 404)
  assert.equal((await call(item, 'bob', 'DELETE')).status, 404)

  const phonePath = '/api/phone-decoration'
  const classic = { designId: 'classic', colorId: 'silver', wallpaperId: 'sky', stickers: [] }
  const metal = {
    ...classic, designId: 'metal',
    customWallpaper: { assetId: image.id, zoom: 140, x: -20, y: 10, fit: 'contain' },
    stickers: [{ id: 'wrap', catalogId: `upload:${image.id}`, surface: 'left-side', x: 4, y: 24, size: 120, rotation: 15 }],
  }
  const decoration = {
    ...classic,
    designId: 'slider',
    otherModels: { metal, antenna: { ...classic, designId: 'antenna' } },
  }
  const save = (token: string, revision: number, value: object) => handleRequest(
    new Request(`http://localhost${phonePath}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ revision, decoration: value }),
    }), env, authFetch,
  )
  const rejected = await save('bob', 0, decoration)
  assert.equal(rejected.status, 400, await rejected.clone().text())
  const saved = await save('alice', 0, decoration)
  assert.equal(saved.status, 200, await saved.clone().text())
  assert.deepEqual(await (await call(phonePath, 'alice')).json(), await saved.json())
  assert.equal((await call(item, 'alice', 'DELETE')).status, 409)
  assert.equal((await save('alice', 0, classic)).status, 409)
  assert.equal((await save('alice', 1, classic)).status, 200)
  assert.equal((await call(item, 'alice', 'DELETE')).status, 204)
  assert.equal((await call(item, 'alice')).status, 404)
  assert.equal((await save('alice', 2, decoration)).status, 400)
})

test('Google account A sends to B, with both mailboxes scoped to the verified account', async () => {
  await registerMessageUsers()
  const draft = { recipientNumber: '23456789', content: '안녕! 📱' }
  assert.equal((await send(undefined, draft)).status, 401)
  assert.equal((await call('/api/messages/inbox')).status, 401)
  assert.equal((await call('/api/messages/outbox', 'expired')).status, 401)

  const response = await send('alice', { ...draft, senderNumber: '34567890', senderId: charlie })
  assert.equal(response.status, 201)
  assert.deepEqual(await response.json(), { sent: true })
  const inbox = await call('/api/messages/inbox', 'bob')
  assert.equal(inbox.headers.get('Cache-Control'), 'no-store')
  const { messages } = await inbox.json() as { messages: {
    id: number; senderNumber: string; recipientNumber: string; content: string; sentAt: string
  }[] }
  assert.equal(messages.length, 1)
  assert.deepEqual(Object.keys(messages[0]).sort(), ['content', 'id', 'recipientNumber', 'senderNumber', 'sentAt'])
  assert.equal(messages[0].senderNumber, '12345678')
  assert.equal(messages[0].recipientNumber, draft.recipientNumber)
  assert.equal(messages[0].content, draft.content)
  assert.equal(new Date(messages[0].sentAt).toISOString(), messages[0].sentAt)
  assert.deepEqual(await (await call('/api/messages/outbox', 'alice')).json(), { messages })
  for (const path of ['/api/messages/inbox', '/api/messages/outbox']) {
    assert.deepEqual(await (await call(`${path}?userNumber=23456789`, 'charlie')).json(), { messages: [] })
  }
  assert.deepEqual(await (await call('/api/messages/inbox', 'alice')).json(), { messages: [] })
  assert.deepEqual(await (await call('/api/messages/outbox', 'bob')).json(), { messages: [] })
  assert.equal((await call(`/api/messages/${messages[0].id}`, 'charlie')).status, 404)
  assert.deepEqual(
    (await db.prepare('SELECT credit_balance FROM users').all()).results,
    Array.from({ length: 3 }, () => ({ credit_balance: 0 })),
  )
})

test('message validation and latest 10 messages per mailbox, including timestamp ties', async () => {
  assert.equal((await send('alice', { recipientNumber: '23456789', content: '안녕' })).status, 404)
  await registerMessageUsers()
  assert.equal((await send('alice', { recipientNumber: '99999999', content: '안녕' })).status, 404)
  for (const [recipientNumber, content] of [
    ['2345678', '안녕'],
    ['02345678', '안녕'],
    ['23456789', '   '],
    ['23456789', '📱'.repeat(101)],
    ['23456789', '안녕\0'],
  ]) {
    assert.equal((await send('alice', { recipientNumber, content })).status, 400)
  }
  const contents = ['📱'.repeat(100), ...Array.from({ length: 11 }, (_, index) => `문자 ${index}`)]
  for (const content of contents) {
    assert.equal((await send('alice', { recipientNumber: '23456789', content })).status, 201)
  }
  await db.prepare("UPDATE messages SET sent_at = '2026-12-01T00:00:00.000Z'").run()
  for (const [box, token] of [['inbox', 'bob'], ['outbox', 'alice']]) {
    const { messages } = await (await call(`/api/messages/${box}`, token)).json() as {
      messages: { content: string }[]
    }
    assert.deepEqual(messages.map(({ content }) => content), contents.slice(-10).reverse())
  }
  assert.equal((await db.prepare('SELECT count(*) AS n FROM messages').first<{ n: number }>())?.n, 12)
})

test('unauthenticated, expired, modified and foreign tokens cannot read or create users', async () => {
  for (const token of [undefined, 'expired', 'modified', 'foreign-project']) {
    assert.equal((await call('/api/users/me', token)).status, 401)
    assert.equal(
      (await call('/api/users/me/bootstrap', token, 'POST')).status,
      401,
    )
  }
  assert.equal(
    (await db
      .prepare('SELECT count(*) AS n FROM users')
      .first<{ n: number }>())!.n,
    0,
  )
})
test('first login creates one row; relogin and GET preserve number and balance', async () => {
  assert.equal((await call('/api/users/me', 'alice')).status, 404)
  const response = await call('/api/users/me/bootstrap', 'alice', 'POST')
  assert.equal(response.status, 200)
  const first = (await response.json()) as {
    user: { userNumber: string; creditBalance: number }
  }
  assert.match(first.user.userNumber, /^[1-9]\d{7}$/)
  assert.equal(first.user.creditBalance, 0)
  await db
    .prepare('UPDATE users SET credit_balance = 17 WHERE auth_user_id = ?1')
    .bind(alice)
    .run()
  const second = (await (
    await call('/api/users/me/bootstrap', 'alice', 'POST')
  ).json()) as typeof first
  assert.deepEqual(second.user, { ...first.user, creditBalance: 17 })
  assert.deepEqual(await (await call('/api/users/me', 'alice')).json(), second)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.equal(
    response.headers.get('Access-Control-Allow-Origin'),
    'http://localhost:5173',
  )
})
test('same-account concurrent first requests return one number and one row', async () => {
  const results = await Promise.all(
    Array.from(
      { length: 12 },
      async () =>
        (
          await call('/api/users/me/bootstrap', 'alice', 'POST')
        ).json() as Promise<{ user: { userNumber: string } }>,
    ),
  )
  assert.equal(new Set(results.map((result) => result.user.userNumber)).size, 1)
  assert.equal(
    (await db
      .prepare('SELECT count(*) AS n FROM users')
      .first<{ n: number }>())!.n,
    1,
  )
})
test('number collision retries and never steals another account row', async () => {
  const repository = new UserRepository(db)
  await bootstrapUser(repository, alice, () => '12345678')
  let attempts = 0
  const user = await bootstrapUser(repository, bob, () =>
    ++attempts === 1 ? '12345678' : '87654321',
  )
  assert.equal(attempts, 2)
  assert.equal(user.userNumber, '87654321')
  assert.equal((await repository.findByAuthId(alice))!.userNumber, '12345678')
})
test('collision retry cap returns controlled error, no partial user', async () => {
  const repository = new UserRepository(db)
  await bootstrapUser(repository, alice, () => '12345678')
  let attempts = 0
  await assert.rejects(
    bootstrapUser(repository, bob, () => {
      attempts++
      return '12345678'
    }),
    (error: unknown) =>
      error instanceof ApiError && error.code === 'NUMBER_RETRY_EXHAUSTED',
  )
  assert.equal(attempts, 10)
  assert.equal(await repository.findByAuthId(bob), null)
})
test('database enforces uniqueness, eight digits and nonnegative integer credits', async () => {
  await db
    .prepare('INSERT INTO users (auth_user_id,user_number) VALUES (?1,?2)')
    .bind(alice, '12345678')
    .run()
  for (const number of ['12345678', '1234', '01234567', 'abcdefgh']) {
    await assert.rejects(
      db
        .prepare('INSERT INTO users (auth_user_id,user_number) VALUES (?1,?2)')
        .bind(bob, number)
        .run(),
    )
  }
  for (const balance of [-1, 1.5])
    await assert.rejects(
      db.prepare('UPDATE users SET credit_balance = ?1').bind(balance).run(),
    )
})
test('GET cannot select another user through query parameters; request body cannot set identity or credits', async () => {
  await call('/api/users/me/bootstrap', 'alice', 'POST')
  const response = await handleRequest(
    new Request('http://localhost/api/users/me/bootstrap', {
      method: 'POST',
      headers: { Authorization: 'Bearer bob' },
      body: JSON.stringify({
        auth_user_id: alice,
        credit_balance: 999,
        user_number: '12345678',
      }),
    }),
    env,
    authFetch,
  )
  const bobData = await response.json()
  assert.deepEqual(
    await (await call(`/api/users/me?auth_user_id=${alice}`, 'bob')).json(),
    bobData,
  )
  assert.notDeepEqual(
    await (await call('/api/users/me', 'alice')).json(),
    bobData,
  )
})
test('non-Google and anonymous users are denied; upstream outages fail closed', async () => {
  for (const user of [
    { id: alice, identities: [{ provider: 'email' }] },
    { id: alice, is_anonymous: true, identities: [{ provider: 'google' }] },
  ]) {
    const response = await handleRequest(
      request('/api/users/me/bootstrap', 'alice', 'POST'),
      env,
      async () => Response.json(user),
    )
    assert.equal(response.status, 403)
  }
  for (const upstream of [
    async () => new Response('down', { status: 503 }),
    async () =>
      new Response(null, {
        status: 302,
        headers: { Location: 'https://example.com/' },
      }),
    async () => {
      throw new Error('secret upstream details')
    },
    async () => new Response('invalid-json'),
  ]) {
    const response = await handleRequest(
      request('/api/users/me/bootstrap', 'alice', 'POST'),
      env,
      upstream,
    )
    assert.equal(response.status, 503)
    assert(!(await response.text()).includes('secret upstream details'))
  }
  assert.equal(
    (await db
      .prepare('SELECT count(*) AS n FROM users')
      .first<{ n: number }>())!.n,
    0,
  )
})
test('CORS, preflight, unknown route and method checks', async () => {
  assert.equal(
    (
      await handleRequest(
        request('/api/users/me', 'alice', 'GET', 'https://evil.example'),
        env,
        authFetch,
      )
    ).status,
    403,
  )
  assert.equal((await call('/api/users/me', undefined, 'OPTIONS')).status, 204)
  assert.equal((await call('/api/users/12345678', 'alice')).status, 404)
  assert.equal((await call('/api/users/me', 'alice', 'POST')).status, 405)
})
test('missing configuration and D1 failures return safe 503', async () => {
  await assert.rejects(
    authenticate(
      request('/api/users/me', 'alice'),
      { ...env, SUPABASE_URL: '' },
      authFetch,
    ),
    (error: unknown) => error instanceof ApiError && error.status === 503,
  )
  const response = await handleRequest(
    request('/api/users/me', 'alice'),
    {
      ...env,
      DB: {
        prepare() {
          throw new Error('private sql details')
        },
      } as unknown as D1Database,
    },
    authFetch,
  )
  assert.equal(response.status, 503)
  assert(!(await response.text()).includes('private sql details'))
})
test('generated user numbers always have eight digits without leading zero', () => {
  for (let i = 0; i < 1000; i++)
    assert.match(generateUserNumber(), /^[1-9]\d{7}$/)
})
