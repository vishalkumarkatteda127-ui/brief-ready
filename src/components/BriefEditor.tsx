import { useState } from 'react';
import {
  Copy,
  Check,
  Download,
  Save,
  Plus,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { BRIEF_LIMITS, type BriefReview, type EditableBrief } from '../types/brief';
import { downloadBriefFile } from '../lib/briefExport';

interface BriefEditorProps {
  review: BriefReview;
  isDirty: boolean;
  isSaving: boolean;
  canSaveToCloud: boolean;
  briefCopied: boolean;
  questionsCopied: boolean;
  onUpdateTitle: (title: string) => void;
  onUpdateBrief: (patch: Partial<EditableBrief>) => void;
  onCopyBrief: () => void;
  onCopyQuestions: () => void;
  onSaveBrief: () => void;
}

function isUnresolved(value: string): boolean {
  return value.trim().toLowerCase().includes('to be confirmed');
}

function BriefTextarea({
  id,
  label,
  value,
  maxLength,
  rows = 3,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  maxLength: number;
  rows?: number;
  onChange: (val: string) => void;
  hint?: string;
}) {
  const unresolved = isUnresolved(value);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-[#172026]">
          {label}
        </label>
        {unresolved && (
          <span className="text-xs font-medium text-[#8C520A]">Contains item to be confirmed</span>
        )}
      </div>
      {hint && <p className="text-xs text-[#6C7881]">{hint}</p>}
      <textarea
        id={id}
        rows={rows}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full px-3.5 py-2.5 text-sm text-[#172026] leading-relaxed rounded-lg border transition-colors resize-y ${
          unresolved
            ? 'bg-[#FDFBF6] border-[#E8CD9E] focus:border-[#8C520A]'
            : 'bg-white border-[#D0CAC0] focus:border-[#0F6A63]'
        }`}
      />
    </div>
  );
}

export function BriefEditor({
  review,
  isDirty,
  isSaving,
  canSaveToCloud,
  briefCopied,
  questionsCopied,
  onUpdateTitle,
  onUpdateBrief,
  onCopyBrief,
  onCopyQuestions,
  onSaveBrief,
}: BriefEditorProps) {
  const [newDeliverable, setNewDeliverable] = useState('');
  const [showOriginal, setShowOriginal] = useState(false);

  const handleToggleDeliverable = (id: string) => {
    onUpdateBrief({
      deliverables: review.brief.deliverables.map((d) =>
        d.id === id ? { ...d, done: !d.done } : d
      ),
    });
  };

  const handleTextDeliverable = (id: string, text: string) => {
    onUpdateBrief({
      deliverables: review.brief.deliverables.map((d) =>
        d.id === id ? { ...d, text: text.slice(0, 240) } : d
      ),
    });
  };

  const handleRemoveDeliverable = (id: string) => {
    onUpdateBrief({
      deliverables: review.brief.deliverables.filter((d) => d.id !== id),
    });
  };

  const handleAddDeliverable = () => {
    const trimmed = newDeliverable.trim();
    if (!trimmed) return;
    if (review.brief.deliverables.length >= BRIEF_LIMITS.DELIVERABLES_MAX) return;
    onUpdateBrief({
      deliverables: [
        ...review.brief.deliverables,
        {
          id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text: trimmed.slice(0, 240),
          done: false,
        },
      ],
    });
    setNewDeliverable('');
  };

  return (
    <div className="space-y-6">
      {/* Keep original request accessible while editing */}
      <div className="bg-white border border-[#E5E1D8] rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowOriginal((prev) => !prev)}
          aria-expanded={showOriginal}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#FAF9F5] transition-colors"
        >
          <span className="text-sm font-medium text-[#172026]">
            Original client request
            <span className="ml-2 font-normal text-xs text-[#6C7881]">
              (reference while editing)
            </span>
          </span>
          {showOriginal ? (
            <ChevronUp className="w-4 h-4 text-[#6C7881] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#6C7881] shrink-0" />
          )}
        </button>
        {showOriginal && (
          <div className="px-5 pb-4 pt-1 border-t border-[#E5E1D8] bg-[#FAF9F5]">
            <p className="text-sm text-[#172026] leading-relaxed whitespace-pre-wrap break-words">
              {review.originalRequest}
            </p>
          </div>
        )}
      </div>

      {/* Main editable brief document */}
      <article className="bg-white border border-[#E5E1D8] rounded-xl p-6 sm:p-8 space-y-7">
        {/* Toolbar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#E5E1D8]">
          <div className="space-y-1 flex-1 min-w-0">
            <label htmlFor="brief-title" className="text-xs font-medium text-[#6C7881]">
              Brief title
            </label>
            <input
              id="brief-title"
              type="text"
              maxLength={BRIEF_LIMITS.TITLE_MAX}
              value={review.title}
              onChange={(e) => onUpdateTitle(e.target.value)}
              className="w-full font-display text-2xl font-medium text-[#172026] bg-transparent border-b border-transparent hover:border-[#D0CAC0] focus:border-[#0F6A63] focus:outline-none py-0.5"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCopyBrief}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium text-[#172026] bg-white border border-[#D0CAC0] hover:bg-[#FAF9F5] rounded-lg whitespace-nowrap transition-colors"
            >
              {briefCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#0F6A63]" />
                  <span className="text-[#0F6A63]">Brief copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#4E5B65]" />
                  <span>Copy brief</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onCopyQuestions}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium text-[#172026] bg-white border border-[#D0CAC0] hover:bg-[#FAF9F5] rounded-lg whitespace-nowrap transition-colors"
            >
              {questionsCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#0F6A63]" />
                  <span className="text-[#0F6A63]">Questions copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#4E5B65]" />
                  <span>Copy questions</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => downloadBriefFile(review, 'md')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium text-[#172026] bg-white border border-[#D0CAC0] hover:bg-[#FAF9F5] rounded-lg whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#4E5B65]" />
              <span>Download .md</span>
            </button>

            <button
              type="button"
              onClick={() => downloadBriefFile(review, 'txt')}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-[#172026] bg-white border border-[#D0CAC0] hover:bg-[#FAF9F5] rounded-lg whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#4E5B65]" />
              <span>.txt</span>
            </button>

            <button
              type="button"
              onClick={onSaveBrief}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium text-white bg-[#0F6A63] hover:bg-[#0B534E] disabled:opacity-60 rounded-lg whitespace-nowrap transition-colors"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>
                {review.id
                  ? isDirty
                    ? 'Save changes'
                    : canSaveToCloud
                      ? 'Saved'
                      : 'Saved locally'
                  : 'Save brief'}
              </span>
            </button>
          </div>
        </div>

        <div className="space-y-6">
          <BriefTextarea
            id="brief-objective"
            label="Project objective"
            hint="Only confirmed goals are listed; unstated business outcomes stay marked To be confirmed."
            value={review.brief.objective}
            maxLength={BRIEF_LIMITS.MEDIUM_TEXT_MAX}
            rows={2}
            onChange={(val) => onUpdateBrief({ objective: val })}
          />

          <BriefTextarea
            id="brief-scope"
            label="Confirmed scope and requirements"
            hint="Factual items stated in the client’s message."
            value={review.brief.confirmedScope}
            maxLength={BRIEF_LIMITS.LONG_TEXT_MAX}
            rows={4}
            onChange={(val) => onUpdateBrief({ confirmedScope: val })}
          />

          {/* Editable Deliverables Checklist */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label className="text-sm font-semibold text-[#172026]">
                Deliverables checklist
              </label>
              <span className="text-xs text-[#6C7881] tabular-nums">
                {review.brief.deliverables.filter((d) => d.done).length} of{' '}
                {review.brief.deliverables.length} confirmed
              </span>
            </div>

            <ul className="space-y-2">
              {review.brief.deliverables.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2.5 p-2 bg-[#FAF9F5] border border-[#E5E1D8] rounded-lg"
                >
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() => handleToggleDeliverable(item.id)}
                    aria-label={`Mark "${item.text}" as confirmed`}
                    className="w-4 h-4 rounded border-[#D0CAC0] accent-[#0F6A63] shrink-0"
                  />
                  <input
                    type="text"
                    value={item.text}
                    maxLength={240}
                    onChange={(e) => handleTextDeliverable(item.id, e.target.value)}
                    aria-label="Edit deliverable item"
                    className={`flex-1 min-w-0 bg-transparent text-sm px-1 py-1 focus:outline-none ${
                      item.done ? 'line-through text-[#6C7881]' : 'text-[#172026]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveDeliverable(item.id)}
                    aria-label={`Remove "${item.text}"`}
                    className="p-1.5 text-[#6C7881] hover:text-[#8C2F39] rounded shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newDeliverable}
                onChange={(e) => setNewDeliverable(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddDeliverable();
                  }
                }}
                placeholder="Add a deliverable once confirmed…"
                maxLength={240}
                className="flex-1 px-3.5 py-2 text-sm text-[#172026] bg-white border border-[#D0CAC0] rounded-lg focus:border-[#0F6A63] placeholder:text-[#8E989F]"
              />
              <button
                type="button"
                onClick={handleAddDeliverable}
                disabled={!newDeliverable.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-[#172026] bg-[#F3F1EB] border border-[#D0CAC0] hover:bg-[#E5E1D8] disabled:opacity-50 rounded-lg whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Add item</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <BriefTextarea
              id="brief-timeline"
              label="Timeline and deadlines"
              value={review.brief.timeline}
              maxLength={BRIEF_LIMITS.SHORT_TEXT_MAX}
              rows={3}
              onChange={(val) => onUpdateBrief({ timeline: val })}
            />
            <BriefTextarea
              id="brief-constraints"
              label="Constraints and technical notes"
              value={review.brief.constraints}
              maxLength={BRIEF_LIMITS.MEDIUM_TEXT_MAX}
              rows={3}
              onChange={(val) => onUpdateBrief({ constraints: val })}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <BriefTextarea
              id="brief-client-resp"
              label="Client responsibilities"
              value={review.brief.clientResponsibilities}
              maxLength={BRIEF_LIMITS.MEDIUM_TEXT_MAX}
              rows={3}
              onChange={(val) => onUpdateBrief({ clientResponsibilities: val })}
            />
            <BriefTextarea
              id="brief-freelancer-resp"
              label="Freelancer responsibilities"
              value={review.brief.freelancerResponsibilities}
              maxLength={BRIEF_LIMITS.MEDIUM_TEXT_MAX}
              rows={3}
              onChange={(val) => onUpdateBrief({ freelancerResponsibilities: val })}
            />
          </div>

          <BriefTextarea
            id="brief-dod"
            label="Definition of done"
            hint="What counts as complete, approved, and ready to hand off."
            value={review.brief.definitionOfDone}
            maxLength={BRIEF_LIMITS.MEDIUM_TEXT_MAX}
            rows={2}
            onChange={(val) => onUpdateBrief({ definitionOfDone: val })}
          />

          <BriefTextarea
            id="brief-open-questions"
            label="Open questions"
            value={review.brief.openQuestions}
            maxLength={BRIEF_LIMITS.LONG_TEXT_MAX}
            rows={6}
            onChange={(val) => onUpdateBrief({ openQuestions: val })}
          />
        </div>
      </article>
    </div>
  );
}
