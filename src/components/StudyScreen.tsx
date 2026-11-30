import { useState } from 'react'
import { knownCount } from '../logic/quiz'
import { useStore } from '../store/context'
import { useSlideSets } from '../store/slides'
import { countPdfPages, readPdf } from '../utils/pdf'
import type { Card } from '../types'
import { CardSheet, type CardDraft } from './CardSheet'
import { DeckPage } from './DeckPage'
import { Empty } from './Empty'
import { Group, LinkRow } from './Group'
import { PageStack } from './PageStack'
import { QuizPage } from './QuizPage'
import { ScreenLayout } from './ScreenLayout'
import { Segmented } from './Segmented'
import { SlideImportSheet } from './SlideImportSheet'
import { SlideList } from './SlideList'
import { SlideViewer } from './SlideViewer'
import { Meter } from './TaskRow'
import { usePageNav } from './pageNav'

type Tab = 'cards' | 'slides'

/** 中のページ。'top' が一覧、`deck:ID` が科目のページ、`quiz:ID` がテスト、`slides:ID` がスライドのビューア */
type Page = 'top' | `deck:${string}` | `quiz:${string}` | `slides:${string}`

/**
 * 暗記のタブ。一問一答（科目ごとの問題とテスト）と、スライドの赤シート。
 * 一覧から科目を押すとページが横からすべり込む（せっていと同じ PageStack）
 */
export function StudyScreen() {
  const { state, dispatch } = useStore()
  const { decks } = state
  const [tab, setTab] = useState<Tab>('cards')
  const { page, dir, go, back, backTo, isTop } = usePageNav<Page>('top')
  const [draft, setDraft] = useState<CardDraft | null>(null)
  const slideSets = useSlideSets()
  const [importing, setImporting] = useState(false)

  const [kind, id] = page === 'top' ? ['top', ''] : (page.split(/:(.*)/s) as [string, string])
  const deck = decks.find((d) => d.id === id)
  const slideSet = kind === 'slides' ? slideSets?.find((s) => s.id === id) : undefined

  const saveCard = (to: { deckId: string } | { name: string }, card: Card) => {
    let deckId: string
    if ('deckId' in to) {
      deckId = to.deckId
    } else {
      deckId = crypto.randomUUID()
      dispatch({ type: 'addDeck', deck: { id: deckId, name: to.name, cards: [] } })
    }
    dispatch({ type: 'saveCard', deckId, card })
    setDraft(null)
  }
  const removeCard = (card: Card) => {
    const from = decks.find((d) => d.cards.some((c) => c.id === card.id))
    if (from) dispatch({ type: 'removeCard', deckId: from.id, cardId: card.id })
    setDraft(null)
  }

  let content
  if (kind === 'deck' && deck) {
    content = (
      <DeckPage
        deck={deck}
        onBack={back}
        onAdd={() => setDraft({ deckId: deck.id })}
        onEdit={(card) => setDraft({ card, deckId: deck.id })}
        onQuiz={() => go(`quiz:${deck.id}`)}
        onRename={(name) => dispatch({ type: 'renameDeck', id: deck.id, name })}
        onResetKnown={() => dispatch({ type: 'resetKnown', deckId: deck.id })}
        onRemove={() => {
          back()
          dispatch({ type: 'removeDeck', id: deck.id })
        }}
      />
    )
  } else if (kind === 'slides' && slideSet) {
    content = <SlideViewer key={slideSet.id} set={slideSet} onBack={back} />
  } else if (kind === 'quiz' && deck) {
    content = (
      <QuizPage
        deck={deck}
        onAnswer={(cardId, gotIt) =>
          dispatch({ type: 'setKnown', deckId: deck.id, cardId, known: gotIt })
        }
        onBack={() => backTo(`deck:${deck.id}`)}
      />
    )
  } else {
    content = (
      <ScreenLayout
        title="暗記"
        sub={
          <Segmented
            label="暗記の種類"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'cards', label: '一問一答' },
              { value: 'slides', label: 'スライド' },
            ]}
          />
        }
        onAdd={
          tab === 'cards' ? () => setDraft({ deckId: decks[0]?.id }) : () => setImporting(true)
        }
        addLabel={tab === 'cards' ? '問題を追加する' : 'スライドを読み込む'}
      >
        {tab === 'cards' ? (
          decks.length === 0 ? (
            <Empty mood="normal" lines={['まだ問題がないよ。', '右下の＋から作ってね。']} />
          ) : (
            <Group label="科目">
              {decks.map((d) => {
                const known = knownCount(d.cards)
                const total = d.cards.length
                return (
                  <LinkRow
                    key={d.id}
                    label={d.name}
                    onClick={() => go(`deck:${d.id}`)}
                    value={
                      <span className="inline-flex items-center gap-2">
                        <span className="tabular-nums">
                          {known}/{total}
                        </span>
                        <Meter
                          value={total ? (known / total) * 100 : 0}
                          label={`${d.name}のおぼえた問題`}
                          className="w-12"
                        />
                      </span>
                    }
                  />
                )
              })}
            </Group>
          )
        ) : slideSets === null ? null : slideSets.length === 0 ? (
          <Empty mood="normal" lines={['スライドはまだないよ。', '右下の＋から読み込んでね。']} />
        ) : (
          <SlideList sets={slideSets} onOpen={(sid) => go(`slides:${sid}`)} />
        )}
      </ScreenLayout>
    )
  }

  return (
    <>
      {/* テストからは、左端のスワイプでも科目のページに戻る */}
      <PageStack
        pageKey={page}
        dir={dir}
        isTop={isTop}
        onBack={kind === 'quiz' && deck ? () => backTo(`deck:${deck.id}`) : back}
      >
        {content}
      </PageStack>
      <SlideImportSheet
        open={importing}
        readPdf={readPdf}
        countPdfPages={countPdfPages}
        onClose={() => setImporting(false)}
        onDone={(sid) => {
          setImporting(false)
          go(`slides:${sid}`)
        }}
      />
      <CardSheet
        draft={draft}
        decks={decks}
        onSave={saveCard}
        onRemove={removeCard}
        onClose={() => setDraft(null)}
      />
    </>
  )
}
