import { syllables } from '@/lib/hangul';

export function GenkoGrid({
  word,
  count,
  sizeMm = 12,
  className = '',
}: {
  word?: string;
  count?: number;
  sizeMm?: number;
  className?: string;
}) {
  const boxCount =
    count ?? Math.max(2, word ? syllables(word).length + 1 : 4);

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-[1.5mm] ${className}`}
      aria-label={`Ô tập viết (${boxCount} ô)`}
    >
      {Array.from({ length: boxCount }).map((_, idx) => (
        <span
          key={idx}
          className="genko-box inline-block shrink-0"
          style={{
            width: `${sizeMm}mm`,
            height: `${sizeMm}mm`,
          }}
        />
      ))}
    </div>
  );
}
