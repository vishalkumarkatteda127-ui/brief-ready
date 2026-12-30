import { apiRequest } from './api';
import { BRIEF_LIMITS, type BriefReview } from '../types/brief';

function clamp(str: string, max: number): string {
  return (str ?? '').trim().slice(0, max);
}

function serializeBriefPayload(review: BriefReview) {
  return {
    title: clamp(review.title || 'Untitled brief', BRIEF_LIMITS.TITLE_MAX) || 'Untitled brief',
    originalRequest: clamp(review.originalRequest, 12000),
    analysisMode: review.analysisMode === 'example' ? ('example' as const) : ('gemini' as const),
    confirmed: review.confirmed.slice(0, BRIEF_LIMITS.LIST_MAX).map((item) => ({
      id: clamp(item.id, 60),
      category: clamp(item.category, 60),
      detail: clamp(item.detail, 400),
      quote: clamp(item.quote, 260),
    })),
    unclear: review.unclear.slice(0, BRIEF_LIMITS.LIST_MAX).map((item) => ({
      id: clamp(item.id, 60),
      category: clamp(item.category, 60),
      phrase: clamp(item.phrase, 160),
      issue: clamp(item.issue, 500),
    })),
    missing: review.missing.slice(0, BRIEF_LIMITS.LIST_MAX).map((item) => ({
      id: clamp(item.id, 60),
      category: clamp(item.category, 60),
      item: clamp(item.item, 140),
      explanation: clamp(item.explanation, 500),
    })),
    questions: review.questions.slice(0, BRIEF_LIMITS.LIST_MAX).map((q) => ({
      id: clamp(q.id, 60),
      priority: q.priority === 'high' ? ('high' as const) : ('medium' as const),
      relatedTo: clamp(q.relatedTo, 80),
      question: clamp(q.question, 400),
      reason: clamp(q.reason, 300),
    })),
    brief: {
      objective: clamp(review.brief.objective || 'To be confirmed', BRIEF_LIMITS.MEDIUM_TEXT_MAX),
      confirmedScope: clamp(review.brief.confirmedScope || 'To be confirmed', BRIEF_LIMITS.LONG_TEXT_MAX),
      deliverables: review.brief.deliverables.slice(0, BRIEF_LIMITS.DELIVERABLES_MAX).map((d) => ({
        id: clamp(d.id, 60),
        text: clamp(d.text, 240),
        done: Boolean(d.done),
      })),
      timeline: clamp(review.brief.timeline || 'To be confirmed', BRIEF_LIMITS.SHORT_TEXT_MAX),
      clientResponsibilities: clamp(
        review.brief.clientResponsibilities || 'To be confirmed',
        BRIEF_LIMITS.MEDIUM_TEXT_MAX
      ),
      freelancerResponsibilities: clamp(
        review.brief.freelancerResponsibilities || 'To be confirmed',
        BRIEF_LIMITS.MEDIUM_TEXT_MAX
      ),
      constraints: clamp(review.brief.constraints || 'To be confirmed', BRIEF_LIMITS.MEDIUM_TEXT_MAX),
      openQuestions: clamp(review.brief.openQuestions || 'To be confirmed', BRIEF_LIMITS.LONG_TEXT_MAX),
      definitionOfDone: clamp(review.brief.definitionOfDone || 'To be confirmed', BRIEF_LIMITS.MEDIUM_TEXT_MAX),
    },
  };
}

export async function listUserBriefs(): Promise<BriefReview[]> {
  const res = await apiRequest<{ briefs: BriefReview[] }>('/api/briefs');
  return Array.isArray(res.briefs) ? res.briefs : [];
}

export async function saveBrief(review: BriefReview): Promise<BriefReview> {
  const payload = serializeBriefPayload(review);
  if (review.id) {
    const res = await apiRequest<{ brief: BriefReview }>(
      `/api/briefs/${encodeURIComponent(review.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
    return res.brief;
  }

  const res = await apiRequest<{ brief: BriefReview }>('/api/briefs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.brief;
}

export async function deleteBrief(briefId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/briefs/${encodeURIComponent(briefId)}`, {
    method: 'DELETE',
  });
}
