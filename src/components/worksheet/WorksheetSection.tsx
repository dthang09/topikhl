import {
  getMatchRightColumn,
  type BuiltWorksheetSection,
} from '@/lib/worksheet';
import { GenkoGrid } from './GenkoGrid';
import { AnswerKey } from './AnswerKey';

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function WorksheetSection({
  section,
  sectionIndex,
  seed,
}: {
  section: BuiltWorksheetSection;
  sectionIndex: number;
  seed: number;
}) {
  const roman = ROMAN_NUMERALS[sectionIndex] ?? String(sectionIndex + 1);

  return (
    <section className="mb-6">
      <div className="worksheet-avoid-break mb-3 border-b border-slate-300 pb-1.5">
        <h2 className="text-[14px] font-bold text-slate-900">
          Phần {roman}. {section.title}
        </h2>
        <p className="mt-0.5 text-[11.5px] text-slate-600">
          {section.instruction}
        </p>
      </div>

      {section.type === 'picture-write' && (
        <div className="grid grid-cols-3 gap-4">
          {section.items.map((item, idx) => {
            if (item.type !== 'picture-write') return null;
            return (
              <div
                key={`${item.word.id}-${idx}`}
                className="worksheet-avoid-break flex flex-col items-center rounded-lg border border-slate-200 bg-white p-2.5 text-center"
              >
                <div className="mb-1.5 flex w-full items-center justify-between text-[11px] font-bold text-slate-500">
                  <span>{idx + 1}.</span>
                </div>
                {item.word.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.word.image}
                    alt={`Hình minh hoạ câu ${idx + 1}`}
                    className="mb-2.5 object-contain"
                    style={{ width: '35mm', height: '35mm' }}
                  />
                ) : (
                  <div
                    className="mb-2.5 flex items-center justify-center rounded border border-dashed border-slate-300 text-xs text-slate-400"
                    style={{ width: '35mm', height: '35mm' }}
                  >
                    {item.word.meaning}
                  </div>
                )}
                <GenkoGrid word={item.word.korean} />
              </div>
            );
          })}
        </div>
      )}

      {section.type === 'match' && (
        <div className="space-y-5">
          {section.items.map((item, groupIdx) => {
            if (item.type !== 'match') return null;
            const rightCol = getMatchRightColumn(item.pairs, seed, groupIdx);

            return (
              <div
                key={`match-${groupIdx}`}
                className="worksheet-avoid-break rounded-lg border border-slate-200 bg-white p-4"
              >
                {section.items.length > 1 && (
                  <p className="mb-2 text-[11.5px] font-bold text-slate-500">
                    Nhóm {groupIdx + 1}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-x-14 gap-y-3">
                  <div className="space-y-3">
                    {item.pairs.map((word, rowIdx) => (
                      <div
                        key={`left-${word.id}-${rowIdx}`}
                        className="flex items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2"
                      >
                        <div className="flex items-baseline gap-2">
                          <span className="text-xs font-bold text-slate-500">
                            {rowIdx + 1}.
                          </span>
                          <span className="font-kr text-[15px] font-bold text-slate-900">
                            {word.korean}
                          </span>
                        </div>
                        <span
                          aria-hidden="true"
                          className="text-xs leading-none text-slate-700"
                        >
                          ●
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3">
                    {rightCol.map((word, rowIdx) => (
                      <div
                        key={`right-${word.id}-${rowIdx}`}
                        className="flex items-center justify-start gap-2 rounded border border-slate-200 px-3 py-2"
                      >
                        <span
                          aria-hidden="true"
                          className="text-xs leading-none text-slate-700"
                        >
                          ●
                        </span>
                        <span className="text-xs font-bold text-slate-500">
                          {LETTERS[rowIdx] ?? String(rowIdx + 1)}.
                        </span>
                        <span className="text-[13px] font-medium text-slate-900">
                          {word.meaning}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {section.type === 'mcq' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
          {section.items.map((item, idx) => {
            if (item.type !== 'mcq') return null;
            const promptIsKorean = item.direction === 'ko-vi';
            const promptText = promptIsKorean
              ? item.word.korean
              : item.word.meaning;

            return (
              <div
                key={`mcq-${item.word.id}-${idx}`}
                className="worksheet-avoid-break rounded-lg border border-slate-200 bg-white p-3"
              >
                <p className="mb-2 text-[13px] font-bold text-slate-900">
                  <span className="mr-1.5 text-slate-500">{idx + 1}.</span>
                  <span className={promptIsKorean ? 'font-kr text-[15px]' : ''}>
                    {promptText}
                  </span>
                </p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12.5px] text-slate-800">
                  {item.options.map((opt, optIdx) => (
                    <div
                      key={`${opt}-${optIdx}`}
                      className="flex items-baseline gap-1.5"
                    >
                      <span className="shrink-0 font-semibold text-slate-700">
                        {CIRCLE_NUMS[optIdx] ?? `${optIdx + 1})`}
                      </span>
                      <span className={promptIsKorean ? '' : 'font-kr'}>
                        {opt}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {section.type === 'cloze' && (
        <div className="space-y-3">
          {section.items.map((item, idx) => {
            if (item.type !== 'cloze') return null;
            const formatted = item.sentence.replace(/_{2,}/g, '____________');
            return (
              <div
                key={`cloze-${item.word.id}-${idx}`}
                className="worksheet-avoid-break rounded-lg border border-slate-200 bg-white px-3.5 py-2.5"
              >
                <p className="font-kr text-[14.5px] leading-relaxed text-slate-900">
                  <span className="mr-2 font-sans text-xs font-bold text-slate-500">
                    {idx + 1}.
                  </span>
                  {formatted}
                </p>
                <p className="mt-1 pl-5 text-[11.5px] text-slate-600">
                  Gợi ý: <span className="font-medium">{item.word.meaning}</span>
                </p>
              </div>
            );
          })}
        </div>
      )}

      {section.type === 'scramble' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
          {section.items.map((item, idx) => {
            if (item.type !== 'scramble') return null;
            return (
              <div
                key={`scramble-${item.word.id}-${idx}`}
                className="worksheet-avoid-break rounded-lg border border-slate-200 bg-white p-3"
              >
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">
                    {idx + 1}.
                  </span>
                  <span className="flex-1 text-[12px] font-medium text-slate-600">
                    {item.word.meaning}
                  </span>
                </div>
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {item.tiles.map((tile, tIdx) => (
                    <span
                      key={`${tile}-${tIdx}`}
                      className="font-kr inline-flex h-8 min-w-8 items-center justify-center rounded border border-slate-400 bg-slate-50 px-2 text-[14px] font-bold text-slate-900"
                    >
                      {tile}
                    </span>
                  ))}
                </div>
                <GenkoGrid word={item.word.korean} />
              </div>
            );
          })}
        </div>
      )}

      {section.type === 'reading' && (
        <div className="space-y-4">
          {section.items.map((item, idx) => {
            if (item.type !== 'reading') return null;
            return (
              <div key={`reading-${idx}`} className="space-y-4">
                <div className="worksheet-avoid-break rounded-lg border border-slate-300 bg-slate-50/70 p-4">
                  <p className="font-kr whitespace-pre-line text-[14.5px] leading-[1.9] text-slate-900">
                    {item.passage}
                  </p>
                </div>

                <div className="space-y-3">
                  {item.questions.map((q, qIdx) => (
                    <div
                      key={`rq-${qIdx}`}
                      className="worksheet-avoid-break rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <p className="font-kr mb-2 text-[13.5px] font-bold text-slate-900">
                        <span className="mr-1.5 font-sans text-xs text-slate-500">
                          Câu {qIdx + 1}.
                        </span>
                        {q.q}
                      </p>
                      {q.options && q.options.length > 0 ? (
                        <div className="grid grid-cols-1 gap-1.5 pl-4 text-[13px] text-slate-800 sm:grid-cols-2 print:grid-cols-2">
                          {q.options.map((opt, optIdx) => (
                            <div
                              key={`${opt}-${optIdx}`}
                              className="flex items-baseline gap-1.5"
                            >
                              <span className="shrink-0 font-semibold text-slate-700">
                                {CIRCLE_NUMS[optIdx] ?? `${optIdx + 1})`}
                              </span>
                              <span className="font-kr">{opt}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="mt-3 border-b border-dashed border-slate-400 pb-5" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {section.type === 'trace' && (
        <div className="space-y-2.5">
          {section.items.map((item, idx) => {
            if (item.type !== 'trace') return null;
            const isShort = item.text.length <= 2;
            return (
              <div
                key={`trace-${item.text}-${idx}`}
                className="worksheet-avoid-break flex flex-wrap items-center gap-[1.5mm]"
              >
                <span className="mr-1 w-5 text-right text-[11px] font-bold text-slate-500">
                  {idx + 1}.
                </span>
                {/* 1 solid reference box */}
                <span
                  className="genko-box font-kr inline-flex shrink-0 items-center justify-center px-1 text-[16px] font-bold text-slate-900"
                  style={{
                    minWidth: '14mm',
                    height: '14mm',
                    width: isShort ? '14mm' : undefined,
                  }}
                >
                  <span className="relative z-10">{item.text}</span>
                </span>

                {/* 7 faint tracing boxes */}
                {Array.from({ length: 7 }).map((_, boxIdx) => (
                  <span
                    key={boxIdx}
                    className="genko-box font-kr inline-flex shrink-0 items-center justify-center px-1 text-[16px] font-medium"
                    style={{
                      minWidth: '14mm',
                      height: '14mm',
                      width: isShort ? '14mm' : undefined,
                      color: '#d1d5db',
                    }}
                  >
                    <span className="relative z-10">{item.text}</span>
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function WorksheetSheet({
  title,
  deckName,
  sections,
  seed,
  answerKey,
}: {
  title: string;
  deckName?: string;
  sections: BuiltWorksheetSection[];
  seed: number;
  answerKey: boolean;
}) {
  return (
    <article className="worksheet-sheet mx-auto w-[210mm] min-w-[210mm] rounded-xl border border-slate-200 bg-white p-[14mm] text-slate-900 shadow-lg">
      <header className="mb-6 border-b-2 border-slate-800 pb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-[20px] font-extrabold tracking-tight text-slate-900">
            {title || 'Phiếu bài tập Tiếng Hàn'}
          </h1>
          {deckName && (
            <span className="text-[11px] font-semibold text-slate-500">
              Bộ từ: {deckName}
            </span>
          )}
        </div>
        <div className="mt-3 flex items-center justify-between gap-6 text-[12.5px] font-medium text-slate-700">
          <span className="flex flex-1 items-baseline gap-2">
            <span className="shrink-0">Tên:</span>
            <span className="inline-block flex-1 border-b border-slate-500" />
          </span>
          <span className="shrink-0">Ngày: ______ / ______ / ________</span>
        </div>
      </header>

      {sections.length === 0 ? (
        <p className="py-12 text-center text-sm text-slate-500">
          Chưa có dạng bài nào khả dụng cho bộ từ đã chọn.
        </p>
      ) : (
        sections.map((section, idx) => (
          <WorksheetSection
            key={`${section.type}-${idx}`}
            section={section}
            sectionIndex={idx}
            seed={seed}
          />
        ))
      )}

      {answerKey && sections.length > 0 && (
        <AnswerKey title={title} sections={sections} seed={seed} />
      )}
    </article>
  );
}
