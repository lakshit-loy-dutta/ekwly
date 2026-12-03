import { useState, useEffect } from 'react';
import { Check, FileText, PieChart, ShieldCheck, Store, Tag, Zap } from 'lucide-react';
import BottomSheet from './BottomSheet';
import { EKWLY_PLANS, launchProCheckout, type EkwlyPlanId } from '../../lib/razorpay';
import { utils } from '../../lib/utils';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  reasonTitle?: string;
  defaultPlan?: EkwlyPlanId;
  onActivated?: () => void;
}

export default function ProUpgradeSheet({
  isOpen,
  onClose,
  userId,
  userEmail,
  userName,
  reasonTitle = 'Upgrade to Ekwly Pro',
  defaultPlan = 'pro_monthly',
  onActivated,
}: Props) {
  const [selectedPlan, setSelectedPlan] = useState<EkwlyPlanId>(defaultPlan);
  const [isLaunching, setIsLaunching] = useState(false);

  useEffect(() => {
    if (isOpen) setSelectedPlan(defaultPlan);
  }, [isOpen, defaultPlan]);

  const activeSpec = EKWLY_PLANS.find((p) => p.id === selectedPlan) || EKWLY_PLANS[1];

  const handleCheckout = async () => {
    utils.haptic('medium');
    setIsLaunching(true);
    try {
      await launchProCheckout({
        planId: selectedPlan,
        userId,
        userEmail,
        userName,
        onSuccess: () => {
          onClose();
          if (onActivated) onActivated();
        },
      });
    } finally {
      setIsLaunching(false);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title={reasonTitle}>
      <div className="flex flex-col gap-4 pb-4">
        <div className="flex items-center gap-3 bg-page border border-border rounded-2xl p-3.5">
          <div className="w-9 h-9 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
            <Zap size={18} />
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-main">
              Unlimited AI scans &amp; Pro spend intelligence
            </span>
            <span className="text-xs text-muted leading-relaxed">
              Instant activation via UPI, cards, or net banking.
            </span>
          </div>
        </div>

        {/* 3-TIER PLAN SELECTOR */}
        <div className="flex flex-col gap-2.5">
          {EKWLY_PLANS.map((plan) => {
            const isSelected = selectedPlan === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => {
                  utils.haptic('light');
                  setSelectedPlan(plan.id);
                }}
                className={`p-3.5 rounded-2xl border text-left flex items-start justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-primary/10 border-primary shadow-2xs'
                    : 'bg-page border-border hover:border-primary/40'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                      isSelected ? 'bg-primary border-primary text-white' : 'border-border'
                    }`}
                  >
                    {isSelected && <Check size={12} />}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-sm text-main">{plan.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[0.65rem] font-semibold">
                        {plan.badge}
                      </span>
                    </div>
                    <span className="text-[0.7rem] text-muted leading-relaxed mt-0.5">
                      {plan.description}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-end shrink-0">
                  <span className="text-lg font-extrabold text-main tabular-nums">
                    ₹{plan.priceInr}
                  </span>
                  <span className="text-[0.62rem] font-bold text-muted">{plan.periodLabel}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* PRO BENEFITS CHECKLIST (Synced to Stage 7E Insights Suite) */}
        <div className="bg-page border border-border rounded-2xl p-3.5 grid grid-cols-2 gap-2.5 text-xs font-semibold text-main">
          <div className="flex items-center gap-1.5">
            <Zap size={14} className="text-primary shrink-0" /> Unlimited AI Bill Scans
          </div>
          <div className="flex items-center gap-1.5">
            <Tag size={14} className="text-emerald-500 shrink-0" /> Discounts &amp; Coupons Saved
          </div>
          <div className="flex items-center gap-1.5">
            <Store size={14} className="text-amber-500 shrink-0" /> Venue Surcharge %
          </div>
          <div className="flex items-center gap-1.5">
            <PieChart size={14} className="text-primary shrink-0" /> Personal Tax &amp; S.C. Audit
          </div>
          <div className="flex items-center gap-1.5 col-span-2">
            <FileText size={14} className="text-emerald-500 shrink-0" /> PDF &amp; CSV Personal
            Spend Statements + Spending Rhythm
          </div>
        </div>

        <button
          type="button"
          disabled={isLaunching}
          onClick={handleCheckout}
          className="w-full h-12 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition-colors disabled:opacity-60"
        >
          Unlock {activeSpec.name} — ₹{activeSpec.priceInr}
        </button>

        <div className="flex items-center justify-center gap-1.5 text-[0.68rem] text-muted font-medium text-center">
          <ShieldCheck size={13} className="text-emerald-500 shrink-0" />
          <span>100% Secure UPI &amp; Card Checkout • Instant Digital Activation</span>
        </div>
      </div>
    </BottomSheet>
  );
}
