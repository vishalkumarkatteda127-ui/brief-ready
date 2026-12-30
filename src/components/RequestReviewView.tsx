import { useMemo, useState, type ReactNode } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  CircleSlash,
  Copy,
  Check,
  MessageSquareText,
  Download,
  Save,
  Loader2,
} from 'lucide-react';
import type { BriefReview } from '../types/brief';
import { downloadBriefFile } from '../lib/briefExport';

interface RequestReviewViewProps {
  review: BriefReview;
  isDirty: boolean;
  isSaving: boolean;
  onSaveReview: () => void;
  onCopyQuestions: () => void;
  questionsCopied: boolean;
  onJumpToBrief: () => void;
}

type FilterTab = 'all' | 'confirmed' | 'unclear' | 'missing';

interface TextSegment {
  text: string;
  kind: 'plain' | 'unclear' | 'confirmed';
}

function buildHighlightedSegments(review: BriefReview): TextSegment[] {
  const source = review.originalRequest;
  if (!source) return [];

  const lower = source.toLowerCase();
  const spans: Array<{ start: number; end: number; kind: 'unclear' | 'confirmed' }> = [];

  // Mark unclear phrases first so vague words stand out clearly
  for (const item of review.unclear) {
    const phrase = item.phrase.trim();
    if (!phrase) continue;
    const idx = lower.indexOf(phrase.toLowerCase());
    if (idx !== -1) {
      spans.push({ start: idx, end: idx + phrase.length, kind: 'unclear' });
    }
  }

  for (const item of review.confirmed) {
    const quote = item.quote.trim();
    if (!quote) continue;
    const idx = lower.indexOf(quote.toLowerCase());
    if (idx !== -1) {
      // Only add confirmed span where it does not overwrite an unclear phrase
      const overlapsUnclear = spans.some(
        (s) => s.kind === 'unclear' && idx < s.end && idx + quote.length > s.start
      );
      if (!overlapsUnclear) {
        spans.push({ start: idx, end: idx + quote.length, kind: 'confirmed' });
      }
    }
  }

  // Sort and split safely without overlapping ranges
  const boundaries = new Set<number>([0, source.length]);
  for (const span of spans) {
    boundaries.add(span.start);
    boundaries.add(span.end);
  }
  const sortedPoints = Array.from(boundaries).sort((a, b) => a - b);

  const segments: TextSegment[] = [];
  for (let i = 0; i < sortedPoints.length - 1; i++) {
    const start = sortedPoints[i];
    const end = sortedPoints[i + 1];
    if (end <= start) continue;

    let kind: TextSegment['kind'] = 'plain';
    if (spans.some((s) => s.kind === 'unclear' && start >= s.start && end <= s.end)) {
      kind = 'unclear';
    } else if (spans.some((s) => s.kind === 'confirmed' && start >= s.start && end <= s.end)) {
      kind = 'confirmed';
    }

    segments.push({ text: source.slice(start, end), kind });
  }

  return segments;
}

function SectionHeading({
  icon,
  title,
  count,
  subtitle,
  toneClass,
}: {
  icon: ReactNode;
  title: string;
  count: number;
  subtitle: string;
  toneClass: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#E5E1D8]">
      <div className="space-y-0.5">
        <div className={`flex items-center gap-2 font-semibold text-base ${toneClass}`}>
          {icon}
          <h3>{title}</h3>
          <span className="text-xs font-mono-tabular text-[#6C7881] font-normal">({count})</span>
        </div>
        <p className="text-xs text-[#6C7881]">{subtitle}</p>
      </div>
    </div>
  );
}

export function RequestReviewView({
  review,
  isDirty,
  isSaving,
  onSaveReview,
  onCopyQuestions,
  questionsCopied,
  onJumpToBrief,
}: RequestReviewViewProps) {
  const [filter, setFilter] = useState<FilterTab>('all');

  const segments = useMemo(() => buildHighlightedSegments(review), [review]);

  const showConfirmed = filter === 'all' || filter === 'confirmed';
  const showUnclear = filter === 'all' || filter === 'unclear';
  const showMissing = filter === 'all' || filter === 'missing';

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Original wording always visible */}
        <section className="xl:col-span-5 xl:sticky xl:top-24 bg-white border border-[#E5E1D8] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-medium text-[#172026]">Original request</h2>
            <span className="text-xs text-[#6C7881] tabular-nums">
              {review.originalRequest.split(/\s+/).filter(Boolean).length} words
            </span>
          </div>

          <div className="text-[15px] leading-[1.7] text-[#172026] whitespace-pre-wrap break-words bg-[#FAF9F5] border border-[#E5E1D8] rounded-lg p-4">
            {segments.map((seg, idx) => {
              if (seg.kind === 'unclear') {
                return (
                  <mark
                    key={idx}
                    className="bg-[#FDF5E6] text-[#6E3F05] border-b border-[#E8CD9E] px-0.5 rounded-[2px]"
                    title="Unclear wording — needs clarification"
                  >
                    {seg.text}
                  </mark>
                );
              }
              if (seg.kind === 'confirmed') {
                return (
                  <mark
                    key={idx}
                    className="bg-[#ECF5F4] text-[#0B534E] px-0.5 rounded-[2px]"
                    title="Confirmed detail"
                  >
                    {seg.text}
                  </mark>
                );
              }
              return <span key={idx}>{seg.text}</span>;
            })}
          </div>

          {/* Legend with explicit labels and icons */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#4E5B65] pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-3 rounded-[2px] bg-[#ECF5F4] border border-[#B9DCD8]" />
              <span>Confirmed quote</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-3 rounded-[2px] bg-[#FDF5E6] border border-[#E8CD9E]" />
              <span>Unclear phrase</span>
            </span>
          </div>

          <div className="pt-3 border-t border-[#E5E1D8] grid grid-cols-3 gap-3 text-left">
            <div>
              <p className="text-xs text-[#6C7881]">Confirmed</p>
              <p className="text-2xl font-display font-medium text-[#0F6A63] tabular-nums">
                {review.confirmed.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6C7881]">Unclear</p>
              <p className="text-2xl font-display font-medium text-[#8C520A] tabular-nums">
                {review.unclear.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6C7881]">Missing</p>
              <p className="text-2xl font-display font-medium text-[#8C2F39] tabular-nums">
                {review.missing.length}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={onJumpToBrief}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#0F6A63] hover:bg-[#0B534E] rounded-lg transition-colors"
            >
              Edit project brief
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onSaveReview}
                disabled={isSaving}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 min-h-[40px] text-xs font-medium text-[#172026] bg-white border border-[#D0CAC0] hover:bg-[#FAF9F5] disabled:opacity-60 rounded-lg transition-colors"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5 text-[#0F6A63]" />
                )}
                <span>{review.id && !isDirty ? 'Saved' : 'Save review'}</span>
              </button>

              <button
                type="button"
                onClick={() => downloadBriefFile(review, 'md')}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 min-h-[40px] text-xs font-medium text-[#172026] bg-white border border-[#D0CAC0] hover:bg-[#FAF9F5] rounded-lg transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#4E5B65]" />
                <span>Download .md</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => downloadBriefFile(review, 'txt')}
              className="w-full text-center text-xs text-[#6C7881] hover:text-[#172026] underline underline-offset-4 decoration-[#D0CAC0] py-1 transition-colors"
            >
              Download plain text (.txt)
            </button>
          </div>
        </section>

        {/* Right: Structured review findings */}
        <section className="xl:col-span-7 space-y-6">
          {/* Interactive segmented filter */}
          <div
            role="tablist"
            aria-label="Filter review findings"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3F1EB] border border-[#E5E1D8] rounded-lg"
          >
            {(
              [
                { key: 'all', label: `All (${review.confirmed.length + review.unclear.length + review.missing.length})` },
                { key: 'confirmed', label: `Confirmed (${review.confirmed.length})` },
                { key: 'unclear', label: `Unclear (${review.unclear.length})` },
                { key: 'missing', label: `Missing (${review.missing.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filter === tab.key}
                onClick={() => setFilter(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors tabular-nums ${
                  filter === tab.key
                    ? 'bg-white text-[#172026] shadow-xs'
                    : 'text-[#4E5B65] hover:text-[#172026]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Confirmed section */}
          {showConfirmed && (
            <div className="bg-white border border-[#E5E1D8] rounded-xl p-6 space-y-4">
              <SectionHeading
                icon={<CheckCircle2 className="w-4 h-4 shrink-0" />}
                title="Confirmed"
                count={review.confirmed.length}
                subtitle="Explicitly stated in the request, backed by a short exact quote."
                toneClass="text-[#0F6A63]"
              />
              {review.confirmed.length === 0 ? (
                <p className="text-sm text-[#6C7881]">
                  No specific requirements were explicitly confirmed in the pasted text.
                </p>
              ) : (
                <ul className="divide-y divide-[#E5E1D8]">
                  {review.confirmed.map((item) => (
                    <li key={item.id} className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#0F6A63] font-medium">
                        <span>Confirmed</span>
                        <span className="text-[#D0CAC0]" aria-hidden="true">·</span>
                        <span className="text-[#6C7881] font-normal">{item.category}</span>
                      </div>
                      <p className="text-sm text-[#172026] leading-relaxed">{item.detail}</p>
                      <blockquote className="text-xs text-[#0B534E] bg-[#ECF5F4] border border-[#B9DCD8] rounded-md px-3 py-2 italic">
                        “{item.quote}”
                      </blockquote>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Unclear section */}
          {showUnclear && (
            <div className="bg-white border border-[#E5E1D8] rounded-xl p-6 space-y-4">
              <SectionHeading
                icon={<AlertTriangle className="w-4 h-4 shrink-0" />}
                title="Unclear wording"
                count={review.unclear.length}
                subtitle="Mentioned in the request, but too open-ended to plan or price reliably."
                toneClass="text-[#8C520A]"
              />
              {review.unclear.length === 0 ? (
                <p className="text-sm text-[#6C7881]">
                  No vague or ambiguous wording was flagged in the original text.
                </p>
              ) : (
                <ul className="divide-y divide-[#E5E1D8]">
                  {review.unclear.map((item) => (
                    <li key={item.id} className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#8C520A] font-medium">
                        <span>Unclear</span>
                        <span className="text-[#D0CAC0]" aria-hidden="true">·</span>
                        <span className="text-[#6C7881] font-normal">{item.category}</span>
                      </div>
                      <p className="text-sm text-[#172026]">
                        Phrase:{' '}
                        <span className="font-medium bg-[#FDF5E6] text-[#6E3F05] border border-[#E8CD9E] px-1.5 py-0.5 rounded">
                          “{item.phrase}”
                        </span>
                      </p>
                      <p className="text-sm text-[#4E5B65] leading-relaxed">{item.issue}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Missing section */}
          {showMissing && (
            <div className="bg-white border border-[#E5E1D8] rounded-xl p-6 space-y-4">
              <SectionHeading
                icon={<CircleSlash className="w-4 h-4 shrink-0" />}
                title="Missing decisions"
                count={review.missing.length}
                subtitle="Not stated anywhere in the request. No quote is attached."
                toneClass="text-[#8C2F39]"
              />
              {review.missing.length === 0 ? (
                <p className="text-sm text-[#6C7881]">No major missing details were identified.</p>
              ) : (
                <ul className="divide-y divide-[#E5E1D8]">
                  {review.missing.map((item) => (
                    <li key={item.id} className="py-3.5 first:pt-1 last:pb-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#8C2F39] font-medium">
                        <span>Missing</span>
                        <span className="text-[#D0CAC0]" aria-hidden="true">·</span>
                        <span className="text-[#6C7881] font-normal">{item.category}</span>
                      </div>
                      <p className="text-sm font-medium text-[#172026]">{item.item}</p>
                      <p className="text-sm text-[#4E5B65] leading-relaxed">{item.explanation}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Prioritized Clarification Questions */}
      <section className="bg-white border border-[#E5E1D8] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E5E1D8]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#172026]">
              <MessageSquareText className="w-4 h-4 text-[#0F6A63]" />
              <h2 className="font-display text-2xl font-medium">Clarification questions</h2>
            </div>
            <p className="text-sm text-[#4E5B65]">
              Neutral, specific questions to send back before finalizing scope and dates.
            </p>
          </div>
          <button
            type="button"
            onClick={onCopyQuestions}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium text-[#172026] bg-white border border-[#D0CAC0] hover:bg-[#FAF9F5] rounded-lg whitespace-nowrap shrink-0 transition-colors"
          >
            {questionsCopied ? (
              <>
                <Check className="w-4 h-4 text-[#0F6A63]" />
                <span className="text-[#0F6A63]">Questions copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#4E5B65]" />
                <span>Copy questions</span>
              </>
            )}
          </button>
        </div>

        {review.questions.length === 0 ? (
          <p className="text-sm text-[#6C7881]">No clarification questions generated.</p>
        ) : (
          <ol className="divide-y divide-[#E5E1D8]">
            {review.questions.map((q, index) => (
              <li key={q.id} className="py-4 first:pt-1 last:pb-1 flex items-start gap-4">
                <span className="font-mono-tabular text-xs text-[#6C7881] pt-1 w-6 shrink-0">
                  {String(index + 1).padStart(2, '0')}.
                </span>
                <div className="space-y-1 min-w-0">
                  <p className="text-[15px] text-[#172026] leading-relaxed font-medium">
                    {q.question}
                  </p>
                  <p className="text-xs text-[#6C7881]">
                    <span>{q.relatedTo}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className={q.priority === 'high' ? 'text-[#8C520A] font-medium' : ''}>
                      {q.priority === 'high' ? 'Ask first' : 'Follow-up'}
                    </span>
                    {q.reason && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{q.reason}</span>
                      </>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
