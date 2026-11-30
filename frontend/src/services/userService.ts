import { requestUser, UserApiError } from '../repositories/userApiRepository'

export async function loadServiceUser(token: string, signal: AbortSignal) {
  try {
    return await requestUser(token, false, signal)
  } catch (error) {
    if (
      error instanceof UserApiError &&
      error.status === 404 &&
      !signal.aborted
    )
      return requestUser(token, true, signal)
    throw error
  }
}
