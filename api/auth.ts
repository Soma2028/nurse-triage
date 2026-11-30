// パスキーでのログイン（アカウントを作る・ログイン・復元コード・パスキーの一覧と削除・ログアウト）
import { handleAuth } from './_lib/http.js'

export function GET(request: Request) {
  return handleAuth(request)
}

export function POST(request: Request) {
  return handleAuth(request)
}
