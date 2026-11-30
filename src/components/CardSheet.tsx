import { useId, useState, type FormEvent } from 'react'
import type { Card, Deck } from '../types'
import { Group, Picker, Row } from './Group'
import { Sheet } from './Sheet'

/** 「新しい科目」を選んだとき */
const NEW = '__new'

const primaryBtn =
  'min-h-12 rounded-full bg-primary text-base font-bold text-on-primary transition hover:bg-primary-strong'
const dangerLink =
  'min-h-11 self-center rounded-full px-4 text-sm font-bold text-danger transition hover:bg-danger-soft'
const field =
  'block w-full min-w-0 resize-none bg-transparent px-4 py-3 text-base leading-6 text-ink placeholder:text-ink-muted focus:outline-none'

export interface CardDraft {
  /** 編集する問題（なければ新しく作る） */
  card?: Card
  /** はじめに選んでおく科目 */
  deckId?: string
}

/**
 * 一問一答の問題を足す・直すシート。科目・問題・答え。科目はその場で新しく作ることもできる。
 * onSave に、保存先の科目（新しい科目なら name だけ）と問題を渡す
 */
export function CardSheet({
  draft,
  decks,
  onSave,
  onRemove,
  onClose,
}: {
  draft: CardDraft | null
  decks: Deck[]
  onSave: (to: { deckId: string } | { name: string }, card: Card) => void
  onRemove: (card: Card) => void
  onClose: () => void
}) {
  return (
    <Sheet
      open={draft !== null}
      title={draft?.card ? '問題を直す' : '問題を追加'}
      onClose={onClose}
      focusFirstInput={!draft?.card}
    >
      {draft && <CardForm draft={draft} decks={decks} onSave={onSave} onRemove={onRemove} />}
    </Sheet>
  )
}

function CardForm({
  draft,
  decks,
  onSave,
  onRemove,
}: {
  draft: CardDraft
  decks: Deck[]
  onSave: (to: { deckId: string } | { name: string }, card: Card) => void
  onRemove: (card: Card) => void
}) {
  const id = useId()
  const [deckId, setDeckId] = useState(draft.deckId ?? decks[0]?.id ?? NEW)
  const [name, setName] = useState('')
  const [q, setQ] = useState(draft.card?.q ?? '')
  const [a, setA] = useState(draft.card?.a ?? '')
  const [error, setError] = useState<string | null>(null)
  const isNew = deckId === NEW

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (isNew && !name.trim()) return setError('科目の名前を入れてね')
    if (!q.trim()) return setError('問題を入れてね')
    if (!a.trim()) return setError('答えを入れてね')
    const card: Card = {
      ...draft.card,
      id: draft.card?.id ?? crypto.randomUUID(),
      q: q.trim(),
      a: a.trim(),
    }
    onSave(isNew ? { name: name.trim() } : { deckId }, card)
  }

  const deckName = isNew ? '新しい科目' : (decks.find((d) => d.id === deckId)?.name ?? '')

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <Group>
        <Row label="科目" htmlFor={`${id}-deck`}>
          <Picker text={deckName}>
            <select
              id={`${id}-deck`}
              className="ui-picker"
              value={deckId}
              onChange={(e) => setDeckId(e.target.value)}
            >
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              <option value={NEW}>新しい科目</option>
            </select>
          </Picker>
        </Row>
        {isNew && (
          <input
            aria-label="新しい科目の名前"
            className="min-h-12 w-full min-w-0 bg-transparent px-4 text-base text-ink placeholder:text-ink-muted focus:outline-none"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="科目の名前　例：解剖生理学"
            autoComplete="off"
          />
        )}
      </Group>

      <Group>
        <textarea
          aria-label="問題"
          rows={3}
          className={field}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="問題　例：成人の正常な呼吸数は？"
        />
        <textarea
          aria-label="答え"
          rows={2}
          className={field}
          value={a}
          onChange={(e) => setA(e.target.value)}
          placeholder="答え　例：12〜20回/分"
        />
      </Group>

      {error && (
        <p role="alert" className="px-4 text-sm font-bold text-danger">
          {error}
        </p>
      )}

      <button type="submit" className={primaryBtn}>
        {draft.card ? '保存する' : '追加する'}
      </button>
      {draft.card && (
        <button type="button" onClick={() => onRemove(draft.card!)} className={dangerLink}>
          この問題を消す
        </button>
      )}
    </form>
  )
}
