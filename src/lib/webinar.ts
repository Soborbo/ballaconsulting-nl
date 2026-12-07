/**
 * The next Investor Briefing. Edit this file for every new webinar:
 * the /webinar page, the homepage banner and /api/webinar all read it.
 */
export const WEBINAR = {
  /** Stored with each application; change it for every new session. */
  id: '2027-01-13',
  title: 'Hungary Investor Briefing',
  dateLabel: 'Wednesday, 13 January 2027',
  /** e.g. '16:00–17:30 CET'. Empty = "time to be confirmed". */
  timeLabel: '',
  /**
   * WebinarGeek registration link. When set, applicants get it right after
   * applying (open registration). Leave empty to review requests by hand and
   * send the link personally (closed-door mode).
   */
  registrationUrl: '',
  /** Set false after the session to show "next briefing coming soon". */
  open: true,
};

export const INVESTOR_TYPES = {
  family_office: 'Family office',
  institutional: 'Institutional investor / fund',
  private: 'Private investor',
  entrepreneur: 'Entrepreneur / company',
  project_owner: 'Project owner seeking capital',
  other: 'Other',
} as const;

export const INTERESTS = {
  residential: 'Residential assets',
  commercial: 'Commercial assets',
  hospitality: 'Hotels & hospitality',
  green: 'Green & renewable projects',
  company: 'Company formation (Kft)',
} as const;

export const TICKET_SIZES = {
  under_250k: 'Under €250k',
  '250k_1m': '€250k – €1M',
  '1m_5m': '€1M – €5M',
  over_5m: 'Over €5M',
  undisclosed: 'Prefer not to say',
} as const;

export const TIMELINES = {
  '0_6m': 'Within 6 months',
  '6_12m': '6–12 months',
  '12m_plus': 'More than 12 months',
  exploring: 'Just exploring',
} as const;
