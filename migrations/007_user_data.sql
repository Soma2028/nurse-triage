-- ログインした人の課題・予定・せっていの保存（SPEC-social.md の 9）。Neon の SQL Editor で1回だけ実行する。
-- 端末の nurse-triage-v1 と同じ形の JSON を丸ごと1行に置く。rev は書くたびに1つ増える
-- （別の端末が先に書いていたら、古いもので上書きしないように）。
-- プロフィールがなくても保存できるよう、profiles には結び付けない（退会のときは別に消す）。
create table user_data (
  user_id text primary key,               -- Clerk のユーザー ID
  data jsonb not null,
  rev integer not null,
  updated_at timestamptz not null default now()
);
