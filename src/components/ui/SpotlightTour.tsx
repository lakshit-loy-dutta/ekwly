import { useState, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Lightbulb,
  Receipt,
  Sparkles,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { storage } from '../../lib/storage';
import { utils } from '../../lib/utils';
import { BrandLogo, BrandWordmark } from './BrandLoader';

interface TutorialStep {
  kind: 'welcome' | 'free-guide' | 'pro-bonus';
  badge: string;
  title: string;
  description: string;
  howToBullets: string[];
  highlightTip: string;
  icon: typeof Receipt;
  accentColor: string;
}

const TOUR_SLIDES: TutorialStep[] = [
  {
    kind: 'welcome',
    badge: 'Welcome to Ekwly',
    title: 'Split bills, hangouts & vacations to the last rupee',
    description:
      'Ekwly routes Indian Food GST, Liquor VAT, service charges, and multi-layer discounts strictly to the people who ordered each item.',
    howToBullets: [
      'Free forever for unlimited bills, hangouts, vacations, taxes, and UPI QRs',
      'Non-drinkers never subsidize bar VAT or alcohol service charges',
      'Works solo on one phone or live multiplayer via table Invite QR',
    ],
    highlightTip: 'Take a 20-second tour to see the full workflow.',
    icon: Receipt,
    accentColor: 'text-primary bg-primary/10 border-primary/25',
  },
  {
    kind: 'free-guide',
    badge: 'Step 1 of 4',
    title: 'Tap + to start a bill, hangout, or vacation',
    description:
      'Use the center + button to scan a paper receipt, open a running Hangout tab across stops, or plan a day-by-day Vacation.',
    howToBullets: [
      'AI Magic Scan reads dishes, GST/VAT, service charge & POS round-off automatically',
      'Tap any tax, service charge, or offer row in the receipt footer to adjust rules',
      'Unsure how a restaurant taxes service charge? Type the printed total to auto-match it',
    ],
    highlightTip: 'Every account includes 3 free AI Magic Scans each calendar month.',
    icon: Sparkles,
    accentColor: 'text-primary bg-primary/10 border-primary/25',
  },
  {
    kind: 'free-guide',
    badge: 'Step 2 of 4',
    title: 'Add your private @username circle & Saved Squads',
    description:
      'Connect privately by exact @username or Friend QR, save regular groups across devices, and populate any table in one tap.',
    howToBullets: [
      'Zero public directory scraping — only exact @handles or QR invites connect',
      'Saved Squads ("Flatmates", "Friday Crew") sync across web, Android & iOS',
      'Share an Invite QR anytime so friends can tap their own dishes live',
    ],
    highlightTip: 'Solo mode keeps WebSockets off until a linked friend joins or you share QR.',
    icon: Users,
    accentColor: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/25',
  },
  {
    kind: 'free-guide',
    badge: 'Step 3 of 4',
    title: 'Keep Hangouts & Vacations in one shared ledger',
    description:
      'Mix itemized restaurant bills with 5-second quick expenses (cabs, stays, tickets) and settle the whole group in minimum transfers.',
    howToBullets: [
      'Hangouts keep one continuous tab across stops with no midnight split',
      'Vacations organize multi-day getaways day by day with crew auto-fill',
      'Tap names directly on any receipt dish (or tap All / sliders for fractions)',
    ],
    highlightTip: 'Every rupee and paisa is conserved automatically across all splits.',
    icon: Compass,
    accentColor: 'text-amber-500 bg-amber-500/10 border-amber-500/25',
  },
  {
    kind: 'free-guide',
    badge: 'Step 4 of 4',
    title: 'Collect via UPI QR, receipt cards & netted ledger',
    description:
      'Switch to Settle & Collect, pick who paid the cashier, and lock the room to generate instant settlements.',
    howToBullets: [
      'Show an amount-prefilled UPI QR right on your screen for GPay/PhonePe',
      'Share Receipt Cards and 1-on-1 payment nudges directly to WhatsApp',
      'Balances sync to Global Ledger and automatically net out opposing debts',
    ],
    highlightTip: 'Moving from Splitwise? Import your CSV in one tap inside Ledger.',
    icon: Wallet,
    accentColor: 'text-primary bg-primary/10 border-primary/25',
  },
  {
    kind: 'pro-bonus',
    badge: 'Ekwly Pro',
    title: 'Unlimited AI scans & Pro spend intelligence',
    description:
      'Heading on a getaway or dining out often? Unlock unlimited AI receipt scans and deep personal insights.',
    howToBullets: [
      'Unlimited AI Magic Scans for vacations and frequent dinners',
      'Discounts & coupons saved tracker, tax/S.C. overhead % per venue & spending rhythm',
      'Reimbursement-ready PDF & CSV personal spend statements',
    ],
    highlightTip: 'Grab a 7-Day Vacation Pass for ₹49 or Ekwly Pro Monthly for ₹99.',
    icon: Zap,
    accentColor: 'text-amber-500 bg-amber-500/12 border-amber-500/30',
  },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onOpenProPlans?: () => void;
}

export default function SpotlightTour({ isOpen, onClose, onOpenProPlans }: Props) {
  const [mounted, setMounted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setStepIndex(0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        storage.markTourCompleted();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  if (!mounted || typeof document === 'undefined') return null;

  const currentSlide = TOUR_SLIDES[stepIndex];
  const Icon = currentSlide.icon;
  const isWelcome = currentSlide.kind === 'welcome';
  const isLastSlide = stepIndex === TOUR_SLIDES.length - 1;

  const handleComplete = () => {
    utils.haptic('medium');
    storage.markTourCompleted();
    onClose();
  };

  const handleNext = () => {
    utils.haptic('light');
    if (isLastSlide) {
      handleComplete();
    } else {
      setStepIndex((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    utils.haptic('light');
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleComplete}
            aria-hidden="true"
            className="fixed inset-0 bg-black/70"
          />
          <motion.div
            key={stepIndex}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="relative z-10 w-full max-w-md glass-panel rounded-3xl p-6 shadow-2xl flex flex-col gap-4 max-h-[90dvh] overflow-y-auto gpu-layer"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BrandLogo size={24} boxed />
                <span
                  className={`text-xs font-semibold ${
                    currentSlide.kind === 'pro-bonus' ? 'text-amber-500' : 'text-primary'
                  }`}
                >
                  {currentSlide.badge}
                </span>
              </div>
              <button
                type="button"
                onClick={handleComplete}
                className="p-1.5 rounded-full bg-page border border-border text-muted hover:text-main transition-colors"
                aria-label="Close guide"
              >
                <X size={16} />
              </button>
            </div>
            {isWelcome ? (
              <div className="bg-page border border-border rounded-2xl p-5 flex flex-col items-center text-center gap-2.5">
                <BrandWordmark height={40} />
                <span className="text-xs font-medium text-muted">Quick-start guide</span>
              </div>
            ) : (
              <div
                className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${currentSlide.accentColor}`}
              >
                <Icon size={22} />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <h3 id={titleId} className="text-lg font-bold text-main tracking-tight leading-snug">
                {currentSlide.title}
              </h3>
              <p className="text-xs sm:text-sm text-muted leading-relaxed">
                {currentSlide.description}
              </p>
            </div>
            <div className="bg-page border border-border rounded-2xl p-3.5 flex flex-col gap-2">
              {currentSlide.howToBullets.map((bullet, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs text-main">
                  <CheckCircle2
                    size={15}
                    className={`shrink-0 mt-0.5 ${
                      currentSlide.kind === 'pro-bonus' ? 'text-amber-500' : 'text-emerald-500'
                    }`}
                  />
                  <span className="leading-relaxed">{bullet}</span>
                </div>
              ))}
            </div>
            <div className="bg-primary/8 border border-primary/20 rounded-xl px-3.5 py-2.5 text-xs font-medium text-main leading-relaxed flex items-start gap-2">
              <Lightbulb size={15} className="text-primary shrink-0 mt-0.5" />
              <span>{currentSlide.highlightTip}</span>
            </div>
            {currentSlide.kind === 'pro-bonus' && onOpenProPlans && (
              <button
                type="button"
                onClick={() => {
                  handleComplete();
                  onOpenProPlans();
                }}
                className="w-full h-10 px-4 rounded-xl bg-amber-500/12 hover:bg-amber-500/20 text-amber-500 border border-amber-500/30 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Zap size={14} /> View Pro &amp; ₹49 Vacation Pass plans
              </button>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-border/60 gap-2">
              <div className="flex items-center gap-1.5">
                {TOUR_SLIDES.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setStepIndex(idx)}
                    aria-label={`Go to step ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-colors ${
                      idx === stepIndex ? 'w-5 bg-primary' : 'w-1.5 bg-border hover:bg-muted'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                {stepIndex > 0 ? (
                  <button
                    type="button"
                    onClick={handlePrev}
                    className="h-9 px-3 rounded-xl bg-page border border-border text-xs font-semibold text-main hover:bg-subtle flex items-center gap-1"
                  >
                    <ArrowLeft size={13} /> Back
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleComplete}
                    className="h-9 px-3 text-xs font-semibold text-muted hover:text-main"
                  >
                    Skip
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNext}
                  className="h-9 px-4 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-colors"
                >
                  {isWelcome ? (
                    <>
                      Start guide <ArrowRight size={14} />
                    </>
                  ) : isLastSlide ? (
                    <>
                      Done <CheckCircle2 size={14} />
                    </>
                  ) : (
                    <>
                      Next <ArrowRight size={14} />
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
