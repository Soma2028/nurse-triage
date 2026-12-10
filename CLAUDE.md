# CLAUDE.md

看護学生向けの課題トリアージ Web アプリ。仕様の正本は `SPEC.md`（通知機能は `SPEC-push.md`）、使い方・優先度の式は `README.md`。
ここには、それらに書ききれない「決めた方針」と「いまの状態」をまとめる。

## 進め方

- ユーザーへの返答は日本語で書く
- 作業は段階に分け、段階ごとにコミットする（メッセージは日本語、`feat:` `style:` `docs:` などの接頭辞）
- `main` に push すると Vercel に自動でデプロイされる（公開版 <https://nurse-triage-amber.vercel.app>）
- push すると GitHub Actions（`.github/workflows/ci.yml`）が lint・test・build・e2e を回す。デプロイとは別に動く（通らなくても公開は止まらない）。push したら `gh run list` で結果を見る
- iPhone のホーム画面のアプリは裏で開いたまま残り、読み込み直さない。`src/sync/updateCheck.ts` が、アプリに戻ってきたとき（と30分おき）に index.html の JS の名前を見て、新しい版なら読み込み直す（シート・入力の途中は待つ）。後から読み込む JS が見つからないとき（`vite:preloadError`）も読み込み直す
- 新しい画面はローカルで確認したあと、ユーザーが実機の iPhone で確かめる
- 画面や仕様を変えたら `SPEC.md` と `README.md` も合わせて直す
- 完成の条件：`npm run test` と `npm run lint` が通り、`npm run build` が警告なしで通る。`npm run e2e`（Playwright・WebKit。どのタブもページ全体が動かない・360px で横スクロールがない・課題の追加・招待のページ）が通る。画面を足したら `e2e/` にもテストを足す。初めての端末では `npx playwright install webkit chromium` が要る

## 見た目の方針（夢のタネ寄り）

「AI っぽい見た目」をなくすため、ユーザーのアプリ「夢のタネ」（`~/dev/yumetane/web`、`~/dev/yumetane/docs/design.md`）と同じ作り方にそろえている。迷ったら夢のタネを見る。

- Tailwind の初期値の色（slate・sky など）を使わない。色は `src/index.css` の `@theme` のトークンだけ
  - 生成り `#fbf8f3`＋ドットの背景、炭色の文字、差し色は紺 `#1d3f6e`
  - ホームの「今日のぶん」のバーは紺（下地は薄い紺 `primary-soft`）。炭色だと重かったため
  - タッグの黒・赤・黄・緑は判定の意味を持つので、タッグ以外に使わない（差し色に緑・朱色を選ばなかったのもこのため）。黒（締切過ぎ）は文字の炭色より一段黒い `#1a1714`
  - ただ1つの例外：暗記のスライドを隠す帯（赤シート）の赤 `--color-sheet`（ユーザーが「赤シートらしい赤」を選んだ）。暗記の画面のほかでは使わない
- **ライトのみ。ダークモードには対応しない**（一度対応したが、やめた）
- 色を持つのはトリアージのタッグだけ。紺はボタン・選択中だけ。「超過」「足りない」は赤い文字にせず太字の炭色（危険色は入力の誤りと退会だけ）。カレンダーの今日は炭色の枠
- 余白は4の倍数だけ（4・8・12・16・24・32）。文字は 22（`text-title`）・16・14・12px の4段階だけ
- 部品は共通クラス（`ui-card` `ui-input` `ui-label`）と共通の部品（`ScreenLayout` `PageStack` `Sheet` `TaskRow` `TaskDetailPage` `Segmented`、行の一覧は `Group` `Row` `LinkRow` `Picker` `HoursStepper`）で1通りずつ。似た部品を新しく作らない
- 動きは `src/motion.ts` の値だけを使う（0.3秒・16px・ease-out、押すと97%）
- アイコンは lucide-react。絵文字アイコンは使わない
- 長い1文を折り返させず、ことがらごとに1行に分ける（根拠・時間不足のお知らせ）。それでも折り返す日本語の文は文節の切れ目でだけ折り返す：WebKit（Playwright の webkit）で 360・375・393px を撮って確かめる（Chrome とは切れ方がちがう）。外側に `ui-text`（keep-all）、文の中は `Phrase`（BudouX で文節に分けて `<wbr>`）。日付・「あと21時間」など切りたくないまとまりは `whitespace-nowrap`。ホームは全体に `ui-text` を付けている
- 文言はやわらかい話し言葉（「〜しよう」「〜だよ」）。カッコ書きの補足や説明っぽい文を増やさない
- 数字を並べたダッシュボード風のカードや、同じ形のカードの羅列にしない
- ページ全体はスクロールしない。見出しと下のタブは固定し、真ん中だけが動く（`ScreenLayout`）。iPhone 15（393×852）と SE（375×667）で、どのタブも `document.scrollHeight` が画面の高さと同じことを確かめる
- 下のタブは ホーム／課題／カレンダー／暗記 の4つ。せっていはタブにせず、どの画面でも見出しの右上の歯車から開く（`ScreenLayout` が `settingsOpener.ts` の関数があるときだけ出す。右上のアイコンは歯車だけ。iPad・PC は左のメニューのいちばん下）。せっていは今の画面の上に右からすべり込み、「‹」・左端のスワイプで閉じる（ユーザーが決めた）。ホームは今日やることだけ（キャラクターと今日のぶん・つぎにやる・今日のプラン・ほかの急ぎ。今日の時間割はいま隠している）。課題には進み具合（バーか%）を必ず見せる。744px 以上（iPad の縦から）は左にメニュー。744〜1099px は細いメニューで中身は1列、1100px 以上（iPad の横・PC）は名前つきのメニューで、ホームは2列・課題は一覧の右にくわしいページ（`useMediaQuery` の `DESK_QUERY`。index.css の `desk` と同じ幅）。ScreenLayout の `width="wide"` が広い画面で中身を広げる
- シート・大きく見る画面の後ろの幕は、生成り色の半透明だけ。ぼかし（backdrop-blur）は使わない（iPhone で動きがもったりする）
- 追加・編集・期間で塗る・もう一度たずねる確認は、下からせり上がるシート（`Sheet`）。画面にフォームや長い説明文を常に置かない（説明はせっていの「ヘルプ」から。各画面の見出しに「？」は置かない）
- 見た目はせっていに合わせる（ユーザーが気に入っている）：小見出し＋白い面の行（`Group`）、一覧から押すとページが横からすべり込む。ただし全部を同じにしない（ユーザーの希望でメリハリを残す）：行の左の色なしのアイコンの枠（`icon`）は、せっていの中と「押すとどこかへ行く行」（`LinkRow`）だけ。フォームや課題のくわしいページの値の行（種類・締切・進捗など）には付けない。ホームはせってい風にしない（ユーザーが戻した）：今日のプランは見出し入りの白いカード、時間不足のお知らせは白い枠つきの一文
- ページの切り替えは `PageStack` と `usePageNav`（`pageNav.ts`）で1通り。せっていのページ（使える時間・通知・ヘルプ・フレンド・アカウント）と、ホーム・課題から開く課題のくわしいページ（`TaskDetailPage`）、暗記の科目・テスト・スライドのビューア。見出しの左の「‹」（`ScreenLayout` の `onBack`）、画面の左端から右へのスワイプ、同じタブをもう一度押す、で一覧に戻る。切り替えは `motion.ts` の `pageSlide`
- 「実習中」の切り替えはせっていだけ。ホームの日付の横に「今日は実習日」「今日は休み」「今日はテスト」を小さく出す
- タップ領域は44px以上、入力欄は16px（iOS でズームさせない）
- iPhone のホーム画面から開いたとき、上端に白いもやを出さない：iOS 26 は時計の帯の下をぼかし、上端に固定された不透明な要素があるときだけその色で塗る。`index.css` の `body::before`（safe-area の高さの固定の帯。`pointer-events: none` を付けると Safari が見つけられない）と、`ScreenLayout` の見出しの `sticky top-0` を外さない。見出しに半透明・ぼかし・影を使わない
- 縦向きだけで使う。Android は manifest の `orientation: portrait` で固定される。iPhone は固定できないので、横向きのスマホ（`landscape-phone` の variant：横向き・高さ 500px 以下・指で操作）のときだけ `RotateNotice` が画面全体に「縦にして使ってね」を出す。横から縦に戻したときにページ全体がずれたまま残らないよう、`viewportFix.ts` が向き・大きさが変わるたびにずれを 0 に戻す（viewport は `maximum-scale=1` で自動の拡大をさせない）。ただし文字の入力中（キーボードが出ている間）は戻さない（戻すと入力欄がキーボードの裏に隠れる）。キーボードを閉じたら戻す
- キーボードが出たら、`Sheet` をキーボードの高さだけ持ち上げ、押した入力欄がシートの中で見える位置までずらす（`keyboardInset.ts`。visualViewport で高さを測る）
- 長押しで文字選択・iPhone のメニューを出さない（`index.css` で全体に `user-select: none`・`-webkit-touch-callout: none`。入力欄だけ戻す。画像は `pointer-events: none` でタップを外側に渡す）

## キャラクター

- ナースキャップのフクロウ（ユーザーが用意した絵）。ホームのいちばん上（今日のぶんの横。顔が変わる）、空いた画面、完了のトーストに出す
- 表情：ふつう＝笑顔、心配（黒・赤があるとき）＝困り顔、うれしい（今日のぶんが終わった・片づいた・完了）＝喜び。`src/assets/chara/{normal,worry,happy}.png`（透過・256px）。ほかの表情（応援・驚き・疲れ・感謝・焦り）は `src/assets/chara/extra/` に取ってある（アプリには読み込まれない）。くわしくは `src/assets/chara/README.md`
- 絵は、背景を透明にし、まわりの飾り（キラキラ・音符など）を外して、表情ごとに同じ大きさ・足もとの位置にそろえて切り出した。絵そのものを描き変えたり、別のキャラクターにしたりしない
- アプリのアイコン（`public/` の apple-touch-icon・icon-192/512・maskable・favicon.png）は笑顔の絵。ホーム画面用は透過にせず生成り色で塗る

## 実習スケジュール機能（実装済み）

- カレンダーのタブで、TimeTree のように実習・休み・テストの予定と課題の締切を月の表に出す。右下の＋で期間（実習・休み・テスト）や課題を追加、日付をタップでその日のシート（予定の変更・続いている期間をまとめて外す・その日の締切の課題）。表を左右になぞると前後の月に移る
- テストの日は、タッグの色とまぎれないよう塗らずに点線の枠と「試」で見せる。使える時間はふだんと同じ
- 計算は `src/logic/schedule.ts`。今日以降に印があれば、締切までに使える時間を日ごとに合計する（実習日＝実習中の時間、印なし・テスト＝ふだんの時間、休み＝0h）
- 今日が実習日なら「実習中」を自動で ON。スイッチで今日だけ手動で切り替えられる（`settings.practiceOverride`、翌日には自動に戻る）
- 今日以降に印がないときは、従来どおり `max(0, days) × H` で、スイッチも手動
- 保存は `nurse-triage-v1` の `schedule`（キーはローカル時刻の `YYYY-MM-DD`）。60日より前の印は読み込み時に消す
- 日付の境界はローカル時刻の0時。テストは `TZ=Asia/Tokyo` で動かす（`npm run test` に設定済み）

## 通知機能（作っている途中）

- `SPEC-push.md` の段階どおりに進める。段階6（README）まで済み。cron-job.org は15分おきに動いている。テーブルは Neon（iad1）に作成済み
- service worker（`public/sw.js`）は通知と、電波がないときに開けるようにする役。覚えるのは、ページ（電波を先に、だめなら覚えた index.html）・`/assets/`（一度取れば覚えたもの）・アイコンなどの決まったファイルだけ。`/api/` と、新しい版の確認の `fetch('/')`（ページを開くリクエストではない）には手を出さない（古い画面が残らないように）。`vercel.json` で `/sw.js` は `no-cache`。電波がないときのテストは `e2e/offline.spec.ts`（Playwright の WebKit は service worker を動かさないので Chromium）
- `registerServiceWorker` は、main.tsx がログインのキーを待つ間にページの load が終わっていても、すぐ登録する（load を待つと登録されないことがあった）
- 課題名はサーバーに送らないのが初期設定（課題名に患者の情報が入りやすいため）
- 環境変数・Neon・cron-job.org の準備はユーザーがやる。段階3の前に必要なものを示して待つ
- セキュリティのヘッダー（CSP・X-Frame-Options など）は `vercel.json` にある。CSP は自分のアプリと Clerk（`cosmic-chow-5908.clerk.accounts.dev`・`*.protect.clerk.com`・`img.clerk.com`。引き継ぎの間だけ。Clerk を外したら消す）と Cloudflare のロボット対策だけを許す。外のサイトの読み込みを足すときも CSP を直す
- 秘密の値（`.env*`）はリポジトリに入れない
- VAPID の公開鍵は、アプリが `/api/vapid-key` から取る（フロント用の環境変数は使わない）

## ログイン・フレンド（実装済み）

- `SPEC-social.md` の段階1〜10はすべて済み（ログイン・プロフィール・フレンド・招待リンクと QR・今日の進み具合・応援・課題の保存・パスキー）。テーブルは `migrations/002_social.sql`・`003_blocks.sql`・`007_user_data.sql`・`008_passkeys.sql`（どれも実行済み）
- API が 500 を返すときは `http.ts` の `reportError` が `[api-error]` をログに出し、`api_errors`（`006_api_errors.sql`）に残す。cron が `ERROR_ALERT_USER_ID` の端末に通知する（`api/_lib/errorLog.ts`）。新しい API も `handle`・`handleAuthed` を通せば自動で入る
- API の回数制限は `api/_lib/rateLimit.ts`（決まりは `LIMITS`）。数えられないときは通す（アプリを止めない）。新しい API を足すときは、ここで回数を決める
- 新しいテーブル・列が要る変更では、SQL を `migrations/` に足し、ユーザーに実行してもらう。**実行し忘れても読み込みが止まらないようにする**：`socialDb.ts` の `Schema` に足し、ないときは「ないもの」として読む（写真なし・0件など）。ないものを使う操作は `NotReadyError`（503・`not_ready`）で断る。`socialDb.pglite.test.ts` に、その SQL をまだ実行していないときのテストも足す
- 招待リンクは `vercel.json` の rewrite で index.html を返し、`main.tsx` の `takeInviteFromUrl` でコードを取り出してアドレスを `/` に戻す。`InviteSheet` は招待から開いたときだけ読み込む
- 進み具合は `ProgressSync`（SocialSync の中）が、変わったら2秒まとめて `/api/progress` に送る。送るのは日付と数だけ。見せるのをやめるとサーバーの分も消す
- 応援はフレンドにだけ、同じ相手に1日（日本時間）3回まで。相手の端末に通知で届けるため、`DeviceLink` が通知の端末（devices.user_id）にログインした人を付け、ログアウトの前に外す。通知の文面に課題のことは書かない
- QR は `qrcode-generator` で SVG を作る（白地に炭色・まわりに4マスの余白）。「QR を出す」で `Zoom`（写真を大きく見るのと共通の部品）に大きく出す
- iPhone ではリンクからホーム画面のアプリを開けない。招待リンクを Safari・LINE で開くと、アプリの代わりに招待の専用ページ（`InvitePage`。`main.tsx` → `Root.tsx` で出し分け）を出し、コードをコピーしてアプリで貼り付けてもらう（`openExternalBrowser=1` で LINE の中のブラウザを避ける）。index.html の og:image は公開版のアドレスを直接書いているので、ドメインを変えたら直す
- `AccountGroups`（プロフィール・フレンド・アカウントのページ）は別のファイルに分けて必要なときだけ読み込む（main の JS を 500kB 未満に保つ）。`AccountGroups` は起動の1.5秒後に先に読み込み（`accountGroupsLoader.ts`）、読み込み済みなら lazy でも待たずに出す（せっていを初めて開いたときにプロフィールの行が遅れて出ないように）
- プロフィールはログインしなくても作れる（`localProfile.ts`、端末の中だけ）。ログイン中は `useMyProfile`（`/api/profile`）がもとで、端末の分をそろえる。写真は端末で 192px の JPEG に縮めた data URL（`photo.ts`）を profiles.photo に置く。`Avatar` は写真があれば写真、なければ絵。`zoomable` を付けると写真をタップで大きく見られる（行全体が押せる場所では付けない）
- 自分のプロフィールは `useMyProfile`（`/api/profile`）。localStorage にも置き、次に開いたときに読み込みを待たずに出す。ログインした直後でプロフィールがなければ、作るシートを開く
- **ログインはパスキー**（2026-11-30 に Clerk から変えた。Clerk の本番には有料のドメインが要るため）。くわしくは `SPEC-social.md` の 2章。パスキーは `nurse-triage-amber.vercel.app` にひもづく（ドメインを変えたら全員作り直し）
  - **パスキーは1人1つまでと復元コード**（ユーザーが決めた。2026-12-02）。足すボタンはない。なくしたら復元コードで入って作り直し、前のパスキーと置きかわる（`passkeyAuth.ts` の `recovering`）。復元コードはパスキーをなくしたときのただ1つの道なので外さない
  - 端末：`src/auth/session.ts` の `useAuth()`（Clerk の useAuth と同じ形）・`src/auth/passkey.ts`（`prepare` で challenge を先に受け取る。iPhone は押してすぐでないとパスキーの画面を出さない）・`PasskeyLogin`（作る・ログイン・復元コード）。「ログイン中」にするのは復元コードを見せ終わってから（先にすると、ログインのシートが閉じてしまう）
  - サーバー：`api/auth.ts`（`?action=` で分ける。Vercel の関数の数を増やさない）・`api/_lib/passkeyAuth.ts`・`http.ts`（Cookie `__Host-nts` を読む・出す、書き込みの Origin の確認）・`identity.ts` の `appIdentity`（`nts_` なら自前、ほかは Clerk）
  - Clerk は引き継ぎの間だけ。前に Clerk でアカウントを作った人（端末に `user_…` の ID）にだけ `MigrationGate` が Clerk を読み込み、パスキーを作ってもらう。みんなが引き継いだら Clerk を外す（別の作業）
  - e2e のパスキーは `e2e/passkey.spec.ts`（Chromium のにせの認証器）。`/api` は `vite.config.ts` の `e2eApi`（E2E_API=1 の開発サーバー・5175）が、手元の Postgres（`e2e/apiDeps.ts`）で答える。`http.ts` の `getSocialDeps` は e2e のときだけ `globalThis.__nurseTriageSocialDeps` を使う
- 退会は DB のデータ（パスキー・セッションも）を先に消してから、Clerk の ID なら Clerk のアカウントも消す
- プロフィールとフレンドはせっていの中に置く（下のタブは増やさない）。ただしホームのキャラクターの横に、フレンドの様子の一言（人のアイコン＋「3人ががんばってるよ ›」。今日1つ以上完了にした人数。だれもいなければ「フレンドの様子を見る」）を出し、押すとせっていのフレンドのページを開く（ユーザーが選んだ）。数は Clerk を使わない `social/friendsSummary.ts` が、フレンドの一覧の保存（`nurse-triage-friends`）から読む。一覧は `FriendsRefresh`（SocialSync の中）が起動したときとアプリに戻ってきたとき（1分に1回まで）に読み直す

## 暗記（実装済み）

- 下のタブ「暗記」（`StudyScreen`）。一問一答とスライドの赤シート。くわしくは SPEC.md の「暗記」
- 一問一答は `nurse-triage-v1` の `decks`（ログイン中は `DataSync` でサーバーにも）。問題は自分で入力する（AI で作らない。ユーザーが選んだ）
- スライドは IndexedDB（`store/slides.ts`）だけ。サーバーには送らない（`/api/data` は 1MB まで）。画像は ArrayBuffer で置く（WebKit のプライベートブラウズ・Playwright では Blob を置けない）。ヘルプに「アプリを消すとスライドも消える」
- PDF は pdf.js（`utils/pdf.ts`。PDF を選んだときだけ読み込む別のファイル）。pdf.js 6 は eval を使わない（`isEvalSupported` はなくなった）ので CSP に unsafe-eval は要らない。日本語の文字の対応表・標準のフォントは `vite.config.ts` の `pdfjsAssets` が `/pdfjs/` に出す。画像は `blob:` の URL で出すので CSP の `img-src` に `blob:` がある
- 帯は「自動」（はじめ）だと文字の行に合わせる（`logic/textFit.ts`。画素は `store/slidePixels.ts` が長い辺 1000px で読み、2ページ分だけ覚える）。選んだ帯は端の取っ手で直せる（ユーザーが「赤シートの作り方がやりづらい」と言ったので足した）
- ビューアの「大きく見る」は、見出し・タブ・余白を隠すだけ（横幅は1割ほどしか増えない）。横向き・90度回して見る案もあったが、ユーザーはこれを選んだ
- ホームのキャラクターの横に、暗記のお知らせ（「テストまであと3日・まだ12問 ›」。テストの日が7日以内で、まだおぼえていない問題があるときだけ。押すと暗記のタブ。`logic/home.ts` の `studyNudge`）。フレンドの様子と同じ形にそろえる
- 暗記の画面は「ごちゃごちゃしてきた」と言われて見直した（2026-11-30）：ビューアの道具は下の1列だけ（モードの切り替えの段・「元の大きさ」・ごみ箱のボタンはなくした。帯を描く／完了・太さはシート・帯の「×」）。科目のページの操作は「科目を編集」の1行にまとめた。道具を足すときは、360px で1列に収まるかを先に確かめる
- 画面の言葉では「帯」と言わない（わかりにくいと言われた）。ボタンは「隠す」「完了」「全部見る／全部隠す」、数は「隠した所 3か所」、幅は「隠す幅」。コードの中の名前（mask・帯）はそのまま
- ビューアの指の計算は `logic/slideGeometry.ts`（純粋な関数でテスト）。帯の位置はページに対する 0〜1。2本指の拡大・長押しは Playwright で確かめにくいので、実機で確かめる。e2e は `e2e/study.spec.ts`（PDF は `e2e/slides.pdf`）

## 時間割（作ったが、いまは隠している）

- ユーザーが「いらないかも。でもいつでも呼び戻せるように」と言ったので、`src/constants.ts` の `TIMETABLE_ENABLED = false` で画面から隠している。`true` に戻すだけで元どおり（部品・保存・テストは残す。消さない）。戻すときは SPEC.md・README.md の「隠している」の書き方も直す

- せっていの「時間割」のページ（`TimetablePage`）で、月〜金（スイッチで土曜日も）× 1〜6限の表に授業名・教室を入れる。時限の時刻も変えられる
- ホームの「今日の時間割」（`TodayClasses`。今日のプランの上。今日のプランと同じ白いカードに1コマ1行で「1限／9:00／授業名」の列をそろえる。横に並べる形・小さな札の形は見づらかったのでやめた）。行を押すと、そのコマを変えるシート（`ClassSheet`。せっていの時間割と同じ中身）。実習の日・休みの日は出さない（`logic/timetable.ts` の `todayClasses`）
- 保存は `nurse-triage-v1` の `timetable`。端末の中だけで、サーバーには送らない。使える時間の計算には使わない

## はじめの画面（実装済み）

- スマホのブラウザで開いたときは、その前に「ホーム画面に追加してね」の案内（`InstallPage`。判定は `src/install.ts`、出し分けは `Root.tsx`）。ホーム画面から開いたとき・PC では出さない。スマホはブラウザのままでは使えない（「ブラウザのまま使う」はユーザーの希望でなくした。招待のページの「このブラウザで申請する」も PC だけ）。iPhone は Safari とホーム画面のアプリで保存が別なので、追加して開くと「ようこそ」から始まる。e2e は `e2e/fixtures.ts` の `test` でホーム画面から開いたことにする（`navigator.standalone`）。PC の画面は `PC` の設定で開く（`browser.newPage` は iPhone の設定を受け継ぐため）。案内は `e2e/install.spec.ts`

- 初めて開いたとき（ホーム画面に追加し直したときも、端末の保存が空なので同じ）は、アプリの代わりに「ようこそ」の画面（`WelcomePage`。`FirstRunGate` で出し分け）
- 選べるのは：アカウントを作る（`WelcomeAccount`。パスキーでアカウントを作る・ログイン・復元コード（`PasskeyLogin`）→ プロフィールがなければ作るシート）・ゲストではじめる。ログインすると、保存してある課題に置き換わる（端末に課題がないので、たずねない）
- 「初めて」は `store/firstRun.ts`：`nurse-triage-v1` も `nurse-triage-welcomed` もないとき。main.tsx でストアが保存する前に調べる。招待リンクから来たときは出さない（招待の案内を優先）
- e2e は `playwright.config.ts` の storageState で済ませた状態から始める。はじめの画面は `e2e/welcome.spec.ts`

## 課題の保存（ログイン中。実装済み）

- ファイルのバックアップ（書き出し・読み込み）はやめ、ログインした人の課題・予定・せっていをサーバーに置く形にした（ユーザーが決めた。2026-11-30）。**課題名もサーバーに置く**（それまでの「課題名を送らない」はやめた。通知とフレンドは今までどおり課題名を使わない）
- テーブルは `migrations/007_user_data.sql`（1人1行。`nurse-triage-v1` と同じ形の JSON と rev）。API は `/api/data`（GET・PUT。PUT は baseRev がちがえば 409）
- 端末は `DataSync`（SocialSync の中）。決め方と流れは `src/sync/cloudData.ts`（`decide`・`syncOnce`。テストは `cloudData.test.ts`）。`nurse-triage-cloud` に、最後にそろえた userId・rev・データの指紋を置く。端末に課題も完了も0件なら、たずねずにサーバーの分を使う
- 保存の形（`Persisted`）を変えるときは、古い形も `toPersisted` で読めるようにする（サーバーには古い端末が置いた分が残る）

## やらないこと（いまのところ）

- 時間割のファイルからの取り込み・時間割を使える時間の計算に使うこと、.ics の取り込み（README の「今後やりたいこと」）
- 課題の中身をフレンドに見せること（フレンドに見せるのはプロフィールと今日の数だけ）
- 最初のデモ（サンプル）の課題（なくした。はじめは課題なし）・「サンプルに戻す」ボタン・せっていの「すべて消す」・ファイルのバックアップ（なくした）
