import { useState, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Layers,
  Lightbulb,
  Receipt,
  Sparkles,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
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
    title: 'Split bills to the exact paisa in seconds',
    description:
      'Ekwly routes Indian Food GST, Liquor VAT, service charges, and multi-layer discounts strictly to the people who ordered each item.',
    howToBullets: [
      'Free forever for unlimited rooms, items, taxes, and UPI QR links',
      'Non-drinkers never subsidize bar VAT or alcohol service charges',
      'Works solo on one phone or live multiplayer via table QR',
    ],
    highlightTip: 'Take a 20-second tour to see the full workflow.',
    icon: Receipt,
    accentColor: 'text-primary bg-primary/10 border-primary/25',
  },
  {
    kind: 'free-guide',
    badge: 'Step 1 of 4',
    title: 'Scan the bill or add items right onto the receipt',
    description:
      'Tap New Split to open a live receipt immediately. Use AI Magic Scan to capture a paper bill, or add dishes manually.',
    howToBullets: [
      'Type a restaurant name to auto-load community tax brackets & menu prices',
      'Tap any tax, service charge, or offer row in the receipt footer to adjust rules',
      'Unsure how service charge is taxed? Enter the printed total to auto-match it',
    ],
    highlightTip: 'Every account includes 3 free AI Magic Scans each calendar month.',
    icon: Sparkles,
    accentColor: 'text-primary bg-primary/10 border-primary/25',
  },
  {
    kind: 'free-guide',
    badge: 'Step 2 of 4',
    title: 'Populate your table in one tap',
    description:
      'Add everyone dining with you from the People strip — solo on your phone, or live by sharing your Invite QR.',
    howToBullets: [
      'Save regular groups ("Flatmates", "Friday Crew") in the Friends tab',
      'Tap a squad chip on the dashboard to launch a pre-filled room',
      'Friends can scan your Invite QR to claim their own dishes live',
    ],
    highlightTip: 'Solo mode keeps WebSockets dormant until you invite others.',
    icon: Users,
    accentColor: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/25',
  },
  {
    kind: 'free-guide',
    badge: 'Step 3 of 4',
    title: 'Tap names directly on each receipt item',
    description: 'Assign shares right inside the thermal receipt without switching screens.',
    howToBullets: [
      'Tap All to split a shared starter or pitcher evenly',
      'Tap individual names to split strictly among the people who had it',
      'Tap the sliders button on any row for uneven fractions like 1/3 or 1/2',
    ],
    highlightTip: 'Totals recalculate immediately while conserving the exact paisa.',
    icon: Layers,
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
      'Share receipt cards and 1-on-1 payment nudges directly to WhatsApp',
      'Balances sync to Global Ledger and automatically net out opposing debts',
    ],
    highlightTip: 'Moving from Splitwise? Import your CSV in one tap inside Ledger.',
    icon: Wallet,
    accentColor: 'text-primary bg-primary/10 border-primary/25',
  },
  {
    kind: 'pro-bonus',
    badge: 'Ekwly Pro',
    title: 'Unlimited AI scans & tax spend audits',
    description:
      'Heading out on a group trip? Unlock unlimited AI receipt scans and detailed category analytics.',
    howToBullets: [
      'Unlimited AI Magic Scans for long trips and frequent dining',
      'Food vs. Liquor vs. GST/VAT spend breakdown in Insights',
      'One-tap CSV expense exports for your records',
    ],
    highlightTip: 'Grab a 7-day Trip Pass for ₹49 or Ekwly Pro Monthly for ₹99.',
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
        localStorage.setItem('ekwly_tour_completed_v1', 'true');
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
    localStorage.setItem('ekwly_tour_completed_v1', 'true');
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
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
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
            className="relative z-10 w-full max-w-md surface-card rounded-3xl p-6 shadow-2xl flex flex-col gap-4 max-h-[90dvh] overflow-y-auto"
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
                <Zap size={14} /> View Pro &amp; ₹49 Trip Pass plans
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
                    className={`h-1.5 rounded-full transition-all ${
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
