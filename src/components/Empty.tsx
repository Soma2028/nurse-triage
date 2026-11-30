import { Chara } from './Chara'
import { Phrase } from './Phrase'

/** 何もないときの一言（キャラクターと、太字の1行・補足の1行）。ホーム・暗記で共通 */
export function Empty({ mood, lines }: { mood: 'happy' | 'normal'; lines: [string, string] }) {
  return (
    <div className="flex items-center gap-4 rounded-3xl px-2 py-4">
      <Chara mood={mood} size={64} />
      <p className="text-sm text-ink-muted">
        <b className="block text-base text-ink">
          <Phrase text={lines[0]} />
        </b>
        <Phrase text={lines[1]} />
      </p>
    </div>
  )
}
