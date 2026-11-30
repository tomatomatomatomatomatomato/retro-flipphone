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
  if (token === 'Bearer alice' || token === 'Bearer bob')
    return Response.json({
      id: token.endsWith('alice') ? alice : bob,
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

before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("test") } }',
      compatibilityDate: '2026-11-19',
      d1Databases: ['DB'],
    }),
  )
  db = (await mf.getD1Database('DB')) as unknown as D1Database
  const schema = await readFile(
    new NodeURL('../migrations/0001_create_users.sql', import.meta.url),
    'utf8',
  )
  await db.prepare(schema).run()
  env = {
    DB: db,
    SUPABASE_URL: 'https://test.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    ALLOWED_ORIGINS: 'http://localhost:5173',
  }
})
beforeEach(async () => {
  await db.prepare('DELETE FROM users').run()
})
after(async () => {
  await mf?.dispose()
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
