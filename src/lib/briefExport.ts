import type { BriefReview } from '../types/brief';

export function formatBriefAsMarkdown(review: BriefReview): string {
  const deliverables =
    review.brief.deliverables.length > 0
      ? review.brief.deliverables.map((d) => `- [${d.done ? 'x' : ' '}] ${d.text}`).join('\n')
      : '- [ ] To be confirmed';

  const confirmedBlock =
    review.confirmed.length > 0
      ? review.confirmed.map((c) => `- **${c.category}:** ${c.detail} — Quote: "${c.quote}"`).join('\n')
      : '- None explicitly confirmed in the original request.';

  const unclearBlock =
    review.unclear.length > 0
      ? review.unclear.map((u) => `- **"${u.phrase}"** (${u.category}): ${u.issue}`).join('\n')
      : '- None flagged.';

  const missingBlock =
    review.missing.length > 0
      ? review.missing.map((m) => `- **${m.item}** (${m.category}): ${m.explanation}`).join('\n')
      : '- None identified.';

  const questionsBlock =
    review.questions.length > 0
      ? review.questions
          .map((q, i) => `${i + 1}. ${q.question} _(${q.relatedTo}, ${q.priority === 'high' ? 'ask first' : 'follow-up'})_`)
          .join('\n')
      : review.brief.openQuestions || 'To be confirmed';

  const modeLabel =
    review.analysisMode === 'example'
      ? 'Example walkthrough (demo mode, not live AI)'
      : 'BriefReady review';
  const savedDate = review.updatedAt
    ? new Date(review.updatedAt).toLocaleString()
    : new Date().toLocaleString();

  return [
    `# ${review.title || 'Project Brief'}`,
    `_${modeLabel} · ${savedDate}_`,
    '',
    '## Original Client Request',
    `> ${review.originalRequest.replace(/\n/g, '\n> ')}`,
    '',
    '## Review Summary',
    `### Confirmed (${review.confirmed.length})`,
    confirmedBlock,
    '',
    `### Unclear Wording (${review.unclear.length})`,
    unclearBlock,
    '',
    `### Missing Decisions (${review.missing.length})`,
    missingBlock,
    '',
    '## Clarification Questions',
    questionsBlock,
    '',
    '---',
    '',
    '## Editable Project Brief',
    '',
    '### Project Objective',
    review.brief.objective || 'To be confirmed',
    '',
    '### Confirmed Scope and Requirements',
    review.brief.confirmedScope || 'To be confirmed',
    '',
    '### Deliverables Checklist',
    deliverables,
    '',
    '### Timeline and Deadlines',
    review.brief.timeline || 'To be confirmed',
    '',
    '### Constraints and Technical Notes',
    review.brief.constraints || 'To be confirmed',
    '',
    '### Client Responsibilities',
    review.brief.clientResponsibilities || 'To be confirmed',
    '',
    '### Freelancer Responsibilities',
    review.brief.freelancerResponsibilities || 'To be confirmed',
    '',
    '### Definition of Done',
    review.brief.definitionOfDone || 'To be confirmed',
    '',
    '### Open Questions',
    review.brief.openQuestions || 'To be confirmed',
  ].join('\n');
}

export function formatBriefAsPlainText(review: BriefReview): string {
  return formatBriefAsMarkdown(review)
    .replace(/^#{1,3}\s*/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/\*\*/g, '')
    .replace(/_([^_]+)_/g, '$1');
}

export function formatQuestionsAsText(review: BriefReview): string {
  if (review.questions.length === 0) {
    return review.brief.openQuestions || 'No open questions listed.';
  }

  const lines = [
    `Clarification questions for: ${review.title || 'Project request'}`,
    '',
    'Hi, thanks for sharing the project request. Before we lock scope and schedule, could you help clarify a few details?',
    '',
    ...review.questions.map(
      (q, index) => `${index + 1}. ${q.question} (${q.relatedTo}${q.priority === 'high' ? ', priority' : ''})`
    ),
    '',
    'Once these are confirmed, I can finalize the brief, timeline, and deliverables.',
  ];

  return lines.join('\n');
}

export function downloadBriefFile(review: BriefReview, format: 'md' | 'txt' = 'md'): void {
  const content =
    format === 'md' ? formatBriefAsMarkdown(review) : formatBriefAsPlainText(review);

  const slug =
    (review.title || 'project-brief')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50) || 'project-brief';

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug}-review.${format}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
