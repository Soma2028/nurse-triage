-- パスキーでのログイン（SPEC-social.md の 10）。Neon の SQL Editor で1回だけ実行する。
-- パスキーの秘密の鍵は端末の中だけ。ここには公開鍵だけを置く。セッションと復元コードは SHA-256 だけを置く。

-- アカウント。新しい人は u_ ＋乱数、Clerk から引き継いだ人は Clerk の ID（user_…）のまま
create table users (
  id text primary key,
  created_at timestamptz not null default now()
);

create table passkeys (
  id text primary key,                    -- credential id（base64url）
  user_id text not null references users(id) on delete cascade,
  name text not null,                     -- 「iPhone」など（作ったときの端末から自動で）
  public_key text not null,               -- 公開鍵（base64url）
  counter bigint not null default 0,
  transports text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index passkeys_user on passkeys (user_id);

create table sessions (
  token_hash text primary key,            -- Cookie の値の SHA-256
  user_id text not null references users(id) on delete cascade,
  passkey_id text,                        -- どのパスキーで入ったか（復元コードで入ったときは null）
  expires_at timestamptz not null,
  touched_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index sessions_user on sessions (user_id);

-- パスキーを作る・ログインするときの challenge（5分で期限切れ。使ったら消す）
create table auth_challenges (
  id text primary key,
  challenge text not null,
  kind text not null,                     -- 'register' か 'login'
  user_id text,                           -- 作るときの人（新しいアカウントなら、これから作る ID）
  expires_at timestamptz not null
);

-- 復元コード（1人1つ。使ったら消し、パスキーを作ったら新しいもの）
create table recovery_codes (
  user_id text primary key references users(id) on delete cascade,
  code_hash text not null unique,
  created_at timestamptz not null default now()
);
