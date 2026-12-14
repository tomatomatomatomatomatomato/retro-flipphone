export interface User {
  userNumber: string
  creditBalance: number
}

export interface Env {
  DB: D1Database
  PHONE_IMAGES?: R2Bucket
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
  ALLOWED_ORIGINS: string
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
