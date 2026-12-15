import { requestCredits, type Gift } from '../repositories/creditApiRepository'
import { authService } from './authService'

export function loadCredits(number: string, signal: AbortSignal) {
  return requestCredits(authService.getAccessToken(number), signal)
}

export function sendGift(number: string, signal: AbortSignal, gift: Gift) {
  return requestCredits(authService.getAccessToken(number), signal, gift)
}
