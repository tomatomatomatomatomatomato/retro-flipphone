import { ApiError, type Env } from './domain/user'
import { authenticate, type AuthFetch } from './middleware/auth'
import { MessageRepository } from './repositories/messageRepository'
import { PhoneDecorationRepository } from './repositories/phoneDecorationRepository'
import { PhoneImageRepository } from './repositories/phoneImageRepository'
import { isImageId } from '../../frontend/src/domain/phoneImages'
import { UserRepository } from './repositories/userRepository'
import { sendMessage } from './services/messageService'
import { saveDecoration } from './services/phoneDecorationService'
import { deleteImage, getImage, uploadImage } from './services/phoneImageService'
import { bootstrapUser } from './services/userService'
import { CreditRepository } from './repositories/creditRepository'
import { giftCredits } from './services/creditService'
import { GameRepository } from './repositories/gameRepository'
import { gameRecord } from './services/gameService'

const messageRoutes = {
  '/api/messages': 'POST',
  '/api/messages/inbox': 'GET',
  '/api/messages/outbox': 'GET',
} as const

export async function handleRequest(
  request: Request,
  env: Env,
  authFetch: AuthFetch = fetch,
): Promise<Response> {
  const origin = request.headers.get('Origin')
  const allowed = env.ALLOWED_ORIGINS.split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  })
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers })
  if (origin && !allowed.includes(origin))
    return json(
      {
        error: {
          code: 'ORIGIN_DENIED',
          message: '허용되지 않은 요청 출처입니다.',
        },
      },
      403,
    )
  if (origin) headers.set('Access-Control-Allow-Origin', origin)
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers })
  const path = new URL(request.url).pathname
  const phoneRoute = path === '/api/phone-decoration'
  const gameRoute = path === '/api/games/egg-bird/best'
  const creditRoute = path === '/api/credits' || path === '/api/credits/gifts'
  const imageCollection = path === '/api/phone-images'
  const imageId = path.startsWith('/api/phone-images/') ? path.slice('/api/phone-images/'.length) : null
  const imageRoute = imageCollection || isImageId(imageId)
  const messageMethod = Object.hasOwn(messageRoutes, path)
    ? messageRoutes[path as keyof typeof messageRoutes]
    : undefined
  try {
    if (!gameRoute && !creditRoute && !phoneRoute && !imageRoute && !messageMethod && path !== '/api/users/me' && path !== '/api/users/me/bootstrap')
      throw new ApiError(404, 'NOT_FOUND', '요청한 API가 없습니다.')
    const expected = creditRoute ? [path.endsWith('/gifts') ? 'POST' : 'GET']
      : phoneRoute || gameRoute ? ['GET', 'PUT'] : imageCollection ? ['GET', 'POST']
      : imageRoute ? ['GET', 'DELETE'] : [messageMethod ?? (path.endsWith('/bootstrap') ? 'POST' : 'GET')]
    if (!expected.includes(request.method)) {
      headers.set('Allow', `${expected.join(', ')}, OPTIONS`)
      throw new ApiError(
        405,
        'METHOD_NOT_ALLOWED',
        '허용되지 않은 요청 방식입니다.',
      )
    }
    const authId = await authenticate(request, env, authFetch)
    const repository = new UserRepository(env.DB)
    const user =
      path === '/api/users/me/bootstrap'
        ? await bootstrapUser(repository, authId)
        : await repository.findByAuthId(authId)
    if (!user)
      throw new ApiError(404, 'USER_NOT_FOUND', '사용자 등록이 필요합니다.')
    if (gameRoute) return json({ best: await gameRecord(new GameRepository(env.DB), authId, request) })
    if (creditRoute) {
      const credits = new CreditRepository(env.DB)
      if (request.method === 'POST') await giftCredits(credits, authId, user, request)
      return json(await credits.summary(authId))
    }
    if (imageRoute) {
      const bucket = env.PHONE_IMAGES
      if (!bucket) throw new ApiError(503, 'IMAGE_STORAGE_UNAVAILABLE', '이미지 저장소 연결을 확인해 주세요.')
      const images = new PhoneImageRepository(env.DB)
      if (imageId && request.method === 'GET') return await getImage(images, bucket, authId, imageId, headers)
      if (imageId) {
        await deleteImage(images, bucket, authId, imageId)
        return new Response(null, { status: 204, headers })
      }
      if (request.method === 'POST') return json({ image: await uploadImage(images, bucket, authId, request) }, 201)
      return json({ images: (await images.list(authId)).results })
    }
    if (phoneRoute) {
      const phones = new PhoneDecorationRepository(env.DB)
      const phone = request.method === 'PUT'
        ? await saveDecoration(phones, authId, request)
        : await phones.find(authId)
      return json({ phone })
    }
    if (messageMethod) {
      const messages = new MessageRepository(env.DB)
      if (messageMethod === 'POST') {
        await sendMessage(messages, authId, request)
        return json({ sent: true, credits: await new CreditRepository(env.DB).summary(authId) }, 201)
      }
      const mailbox = path === '/api/messages/inbox' ? 'inbox' : 'outbox'
      return json({ messages: await messages.list(authId, mailbox) })
    }
    return json({ user })
  } catch (error) {
    const safe =
      error instanceof ApiError
        ? error
        : new ApiError(
            503,
            'DATA_UNAVAILABLE',
            gameRoute ? '게임 기록을 처리하지 못했습니다. 다시 시도해 주세요.' :
            imageRoute ? '이미지 요청을 처리하지 못했습니다. 다시 시도해 주세요.' : phoneRoute
              ? '계정 꾸미기를 처리하지 못했습니다. 다시 시도해 주세요.'
              : messageMethod
              ? '문자 요청을 처리하지 못했습니다. 다시 시도해 주세요.'
              : '사용자 정보를 처리하지 못했습니다. 다시 시도해 주세요.',
          )
    return json(
      { error: { code: safe.code, message: safe.message } },
      safe.status,
    )
  }
}

export default {
  fetch: (request: Request, env: Env) => handleRequest(request, env),
}
