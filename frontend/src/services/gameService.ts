import { authService } from './authService'
import { requestBest } from '../repositories/gameApiRepository'

export async function syncBest(userNumber: string, score?: number) {
  return requestBest(authService.getAccessToken(userNumber), score)
}
