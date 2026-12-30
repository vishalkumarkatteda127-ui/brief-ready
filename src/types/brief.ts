export type AnalysisMode = 'gemini' | 'example';

export interface ConfirmedItem {
  id: string;
  category: string;
  detail: string;
  quote: string;
}

export interface UnclearItem {
  id: string;
  category: string;
  phrase: string;
  issue: string;
}

export interface MissingItem {
  id: string;
  category: string;
  item: string;
  explanation: string;
}

export interface ClarificationQuestion {
  id: string;
  priority: 'high' | 'medium';
  relatedTo: string;
  question: string;
  reason: string;
}

export interface DeliverableItem {
  id: string;
  text: string;
  done: boolean;
}

export interface EditableBrief {
  objective: string;
  confirmedScope: string;
  deliverables: DeliverableItem[];
  timeline: string;
  clientResponsibilities: string;
  freelancerResponsibilities: string;
  constraints: string;
  openQuestions: string;
  definitionOfDone: string;
}

export interface BriefReview {
  id?: string;
  ownerId?: string;
  title: string;
  originalRequest: string;
  analysisMode: AnalysisMode;
  confirmed: ConfirmedItem[];
  unclear: UnclearItem[];
  missing: MissingItem[];
  questions: ClarificationQuestion[];
  brief: EditableBrief;
  createdAt?: string | null;
  updatedAt?: string | null;
}

// Shared field limits enforced on client and backend
export const BRIEF_LIMITS = {
  TITLE_MAX: 140,
  REQUEST_MIN: 5,
  REQUEST_MAX: 10000,
  LIST_MAX: 30,
  DELIVERABLES_MAX: 40,
  SHORT_TEXT_MAX: 1000,
  MEDIUM_TEXT_MAX: 2000,
  LONG_TEXT_MAX: 4000,
  DISPLAY_NAME_MAX: 120,
  PHOTO_URL_MAX: 500,
} as const;

export const EXAMPLE_REQUEST = 'Build a modern website quickly.';

export function buildExampleDemoReview(): BriefReview {
  return {
    title: 'Modern website (initial request)',
    originalRequest: EXAMPLE_REQUEST,
    analysisMode: 'example',
    confirmed: [
      {
        id: 'c-1',
        category: 'Deliverable type',
        detail: 'The client wants a website built.',
        quote: 'Build a modern website',
      },
    ],
    unclear: [
      {
        id: 'u-1',
        category: 'Design direction',
        phrase: 'modern',
        issue:
          'This describes a feeling rather than a concrete visual direction. Needs reference sites, brand guidelines, layout expectations, or specific qualities the client wants.',
      },
      {
        id: 'u-2',
        category: 'Timeline',
        phrase: 'quickly',
        issue:
          'No calendar date or timeframe is given. "Quickly" could mean a few days, two weeks, or two months—making scheduling and scope trade-offs impossible.',
      },
    ],
    missing: [
      {
        id: 'm-1',
        category: 'Objective & audience',
        item: 'Project purpose and target audience',
        explanation:
          'The request does not explain why the website is being built, who it serves, or what action visitors should take.',
      },
      {
        id: 'm-2',
        category: 'Pages & scope',
        item: 'Required pages and structure',
        explanation:
          'No page list, sitemap, or section count is stated (for example, whether this is a single landing page or a multi-page site).',
      },
      {
        id: 'm-3',
        category: 'Features',
        item: 'Interactive features and integrations',
        explanation:
          'No functionality is mentioned, such as forms, booking, e-commerce, accounts, analytics, or CMS editing.',
      },
      {
        id: 'm-4',
        category: 'Content ownership',
        item: 'Copy, images, and brand assets',
        explanation:
          'It is unclear whether the client is providing finished text, photos, and branding, or expecting them to be created.',
      },
      {
        id: 'm-5',
        category: 'Deadline',
        item: 'Target launch date and milestones',
        explanation:
          'No concrete launch date, review dates, or external deadline is provided.',
      },
      {
        id: 'm-6',
        category: 'Constraints',
        item: 'Budget, platform, and hosting constraints',
        explanation:
          'No technology preferences, existing domain/hosting details, accessibility needs, or budget range are stated.',
      },
      {
        id: 'm-7',
        category: 'Definition of done',
        item: 'Completion criteria and handoff',
        explanation:
          'The request does not define what counts as finished (revision rounds, device testing, launch support, or ownership handoff).',
      },
    ],
    questions: [
      {
        id: 'q-1',
        priority: 'high',
        relatedTo: 'Timeline',
        question: 'What target launch date do you have in mind, and is that date tied to an external event?',
        reason: 'Replaces "quickly" with a realistic schedule.',
      },
      {
        id: 'q-2',
        priority: 'high',
        relatedTo: 'Objective',
        question: 'What is the main goal of the website, and what action should visitors take first?',
        reason: 'Aligns structure and content with the intended outcome.',
      },
      {
        id: 'q-3',
        priority: 'high',
        relatedTo: 'Pages & features',
        question: 'Which pages and features do you need for the initial launch (for example, forms, CMS, or integrations)?',
        reason: 'Prevents unexpected scope additions once work begins.',
      },
      {
        id: 'q-4',
        priority: 'high',
        relatedTo: 'Design direction',
        question: 'When you say "modern," are there two or three websites you like—and what specifically appeals to you about them?',
        reason: 'Turns a subjective adjective into concrete design references.',
      },
      {
        id: 'q-5',
        priority: 'medium',
        relatedTo: 'Content ownership',
        question: 'Who will provide the final copy, photography, logo, and brand assets—and when will they be ready?',
        reason: 'Content delays often determine whether a fast launch is feasible.',
      },
      {
        id: 'q-6',
        priority: 'medium',
        relatedTo: 'Constraints',
        question: 'Do you already have a domain, hosting, preferred platform, or budget range we should work within?',
        reason: 'Establishes technical and commercial boundaries up front.',
      },
      {
        id: 'q-7',
        priority: 'medium',
        relatedTo: 'Definition of done',
        question: 'How should we decide the project is complete (number of review rounds, approval process, and launch handoff)?',
        reason: 'Creates shared expectations for sign-off.',
      },
    ],
    brief: {
      objective: 'Build a website. Business goal and target audience: To be confirmed.',
      confirmedScope: '- Build a website (quoted: "Build a modern website").',
      deliverables: [
        { id: 'd-1', text: 'Website (exact pages, features, and format: To be confirmed)', done: false },
      ],
      timeline: 'To be confirmed — request states "quickly" with no target date or milestones.',
      clientResponsibilities: 'To be confirmed',
      freelancerResponsibilities: 'To be confirmed',
      constraints: 'To be confirmed',
      openQuestions: [
        '1. What target launch date do you have in mind, and is that date tied to an external event?',
        '2. What is the main goal of the website, and what action should visitors take first?',
        '3. Which pages and features do you need for the initial launch (for example, forms, CMS, or integrations)?',
        '4. When you say "modern," are there two or three websites you like—and what specifically appeals to you about them?',
        '5. Who will provide the final copy, photography, logo, and brand assets—and when will they be ready?',
        '6. Do you already have a domain, hosting, preferred platform, or budget range we should work within?',
        '7. How should we decide the project is complete (number of review rounds, approval process, and launch handoff)?',
      ].join('\n'),
      definitionOfDone: 'To be confirmed',
    },
  };
}
