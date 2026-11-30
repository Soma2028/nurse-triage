// ログインした人の課題・予定・せっていを読む・置く
import { handleAuthed } from './_lib/http.js'
import { MAX_DATA_BYTES, getData, putData } from './_lib/userData.js'

export function GET(request: Request) {
  return handleAuthed(request, (token, _input, deps) => getData(token, deps))
}

export function PUT(request: Request) {
  return handleAuthed(request, putData, MAX_DATA_BYTES)
}
