import {
  getMatchRightColumn,
  type BuiltWorksheetSection,
} from '@/lib/worksheet';

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function AnswerKey({
  title,
  sections,
  seed,
}: {
  title: string;
  sections: BuiltWorksheetSection[];
  seed: number;
}) {
  return (
    <div className="worksheet-page-break pt-2 text-slate-900">
      <header className="mb-5 border-b-2 border-slate-800 pb-2">
        <h2 className="text-[17px] font-extrabold tracking-tight text-slate-900">
          ĐÁP ÁN — {title || 'Phiếu bài tập Tiếng Hàn'}
        </h2>
        <p className="mt-0.5 text-[11px] text-slate-500">
          Mã đề: #{seed}
        </p>
      </header>

      <div className="space-y-4">
        {sections.map((section, secIdx) => {
          const roman = ROMAN_NUMERALS[secIdx] ?? String(secIdx + 1);
          return (
            <div
              key={`ans-${section.type}-${secIdx}`}
              className="worksheet-avoid-break rounded-lg border border-slate-200 bg-slate-50/50 p-3"
            >
              <h3 className="mb-2 text-[13px] font-bold text-slate-900">
                Phần {roman}. {section.title}
              </h3>

              {section.type === 'picture-write' && (
                <ol className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-3">
                  {section.items.map((item, idx) => {
                    if (item.type !== 'picture-write') return null;
                    return (
                      <li key={`${item.word.id}-${idx}`}>
                        <span className="font-bold text-slate-500">
                          {idx + 1}.
                        </span>{' '}
                        <span className="font-kr font-bold text-slate-900">
                          {item.word.korean}
                        </span>{' '}
                        <span className="text-slate-600">
                          ({item.word.meaning})
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}

              {section.type === 'match' && (
                <div className="space-y-1.5 text-[12px]">
                  {section.items.map((item, groupIdx) => {
                    if (item.type !== 'match') return null;
                    const rightCol = getMatchRightColumn(
                      item.pairs,
                      seed,
                      groupIdx,
                    );
                    const mappings = item.pairs.map((word, leftIdx) => {
                      const rightIdx = rightCol.findIndex(
                        (r) => r.id === word.id,
                      );
                      const letter =
                        rightIdx >= 0
                          ? (LETTERS[rightIdx] ?? String(rightIdx + 1))
                          : '?';
                      return `${leftIdx + 1}–${letter}`;
                    });
                    return (
                      <p key={`ans-match-${groupIdx}`}>
                        {section.items.length > 1 && (
                          <span className="mr-2 font-bold text-slate-600">
                            Nhóm {groupIdx + 1}:
                          </span>
                        )}
                        <span className="font-semibold text-slate-900">
                          {mappings.join('   •   ')}
                        </span>
                      </p>
                    );
                  })}
                </div>
              )}

              {section.type === 'mcq' && (
                <ol className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-3">
                  {section.items.map((item, idx) => {
                    if (item.type !== 'mcq') return null;
                    const answerText = item.options[item.answer] ?? '';
                    const isKr = item.direction === 'vi-ko';
                    return (
                      <li key={`ans-mcq-${item.word.id}-${idx}`}>
                        <span className="font-bold text-slate-500">
                          {idx + 1}.
                        </span>{' '}
                        <span className="font-bold text-slate-900">
                          {CIRCLE_NUMS[item.answer] ?? `${item.answer + 1})`}
                        </span>{' '}
                        <span className={isKr ? 'font-kr' : ''}>
                          {answerText}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}

              {section.type === 'cloze' && (
                <ol className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-3">
                  {section.items.map((item, idx) => {
                    if (item.type !== 'cloze') return null;
                    return (
                      <li key={`ans-cloze-${item.word.id}-${idx}`}>
                        <span className="font-bold text-slate-500">
                          {idx + 1}.
                        </span>{' '}
                        <span className="font-kr font-bold text-slate-900">
                          {item.word.korean}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}

              {section.type === 'scramble' && (
                <ol className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-3">
                  {section.items.map((item, idx) => {
                    if (item.type !== 'scramble') return null;
                    return (
                      <li key={`ans-scramble-${item.word.id}-${idx}`}>
                        <span className="font-bold text-slate-500">
                          {idx + 1}.
                        </span>{' '}
                        <span className="font-kr font-bold text-slate-900">
                          {item.word.korean}
                        </span>{' '}
                        <span className="text-slate-600">
                          ({item.word.meaning})
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}

              {section.type === 'reading' && (
                <div className="space-y-2 text-[12px]">
                  {section.items.map((item, idx) => {
                    if (item.type !== 'reading') return null;
                    return (
                      <div key={`ans-reading-${idx}`} className="space-y-2">
                        <ol className="space-y-1">
                          {item.questions.map((q, qIdx) => (
                            <li key={`ans-rq-${qIdx}`}>
                              <span className="font-bold text-slate-500">
                                Câu {qIdx + 1}:
                              </span>{' '}
                              <span className="font-bold text-slate-900">
                                {CIRCLE_NUMS[q.answer] ?? `${q.answer + 1})`}
                              </span>{' '}
                              <span className="font-kr">
                                {q.options[q.answer] ?? ''}
                              </span>
                            </li>
                          ))}
                        </ol>
                        {item.translation && (
                          <div className="rounded border border-slate-200 bg-white p-2.5 text-[11.5px] leading-relaxed text-slate-700">
                            <span className="font-bold text-slate-900">
                              Bản dịch tham khảo:{' '}
                            </span>
                            {item.translation}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {section.type === 'trace' && (
                <p className="text-[12px] text-slate-700">
                  Các chữ tập viết:{' '}
                  <span className="font-kr font-semibold text-slate-900">
                    {section.items
                      .map((item) => (item.type === 'trace' ? item.text : ''))
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
