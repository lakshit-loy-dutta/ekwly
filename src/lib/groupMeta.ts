import { Calendar, Compass } from 'lucide-react';
import type { TripGroupingMode } from './types';

export interface GroupMeta {
  mode: TripGroupingMode;
  isHangout: boolean;
  singular: string;
  singularLower: string;
  plural: string;
  pluralLower: string;
  icon: typeof Compass;
  tabLabel: string;
  subtitleTag: string;
  modeDescription: string;
  createTitle: string;
  createButtonLabel: string;
  namePrompt: string;
  namePlaceholder: string;
  emptyTitle: string;
  emptyDescription: string;
  summaryBanner: string;
  pdfSubtitle: string;
}

const HANGOUT_META: GroupMeta = {
  mode: 'continuous',
  isHangout: true,
  singular: 'Hangout',
  singularLower: 'hangout',
  plural: 'Hangouts',
  pluralLower: 'hangouts',
  icon: Compass,
  tabLabel: 'Stops',
  subtitleTag: 'Hangout · one running tab',
  modeDescription:
    'One running tab across stops — cafe hops, day plans, or late nights with no midnight split.',
  createTitle: 'Start a hangout',
  createButtonLabel: 'Start hangout',
  namePrompt: 'What are you calling this hangout?',
  namePlaceholder: 'e.g. Sunday cafe hop, Saturday in Indiranagar',
  emptyTitle: 'No hangouts yet',
  emptyDescription:
    'Track cafe hops, day plans, dinners, and cabs on one running tab and settle in one transfer per person.',
  summaryBanner: 'HANGOUT SUMMARY',
  pdfSubtitle: 'Hangout Statement',
};

const VACATION_META: GroupMeta = {
  mode: 'by_day',
  isHangout: false,
  singular: 'Vacation',
  singularLower: 'vacation',
  plural: 'Vacations',
  pluralLower: 'vacations',
  icon: Calendar,
  tabLabel: 'Timeline',
  subtitleTag: 'Vacation · grouped by day',
  modeDescription: 'Organized day by day for multi-day getaways, road trips & holidays.',
  createTitle: 'Plan a vacation',
  createButtonLabel: 'Create vacation',
  namePrompt: 'Where are you headed?',
  namePlaceholder: 'e.g. Goa getaway, Coorg holiday',
  emptyTitle: 'No vacations yet',
  emptyDescription:
    'Organize multi-day getaways and holidays day by day with itemized bills, quick expenses, and a shared ledger.',
  summaryBanner: 'VACATION SUMMARY',
  pdfSubtitle: 'Vacation Statement',
};

export function getGroupMeta(mode: TripGroupingMode | string | null | undefined): GroupMeta {
  return mode === 'continuous' ? HANGOUT_META : VACATION_META;
}
