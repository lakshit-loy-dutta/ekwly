import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import type { CalculationResult } from '../../lib/types';
import type { DBMember } from '../../lib/useSession';
import CollectionTray from './settlement/CollectionTray';
import DraftBreakdownView from './settlement/DraftBreakdownView';
import type { SessionLedgerRow } from './settlement/UpiQrPaySheet';

interface Props {
  calculationResult: CalculationResult;
  receiptTitle: string;
  setReceiptTitle: (val: string) => void;
  sessionStatus: 'draft' | 'locked' | 'archived';
  ledger: SessionLedgerRow[];
  isHost: boolean;
  currentUserId: string | null;
  members?: DBMember[];
  handleLockSession: () => void;
  handleToggleSettled: (id: string, current: boolean) => void;
  handleExportPDF: (
    mode?: 'download' | 'share',
    upiMap?: Record<string, string>,
    qrSvgMap?: Record<string, SVGElement | null>,
    transferQrSvgMap?: Record<string, SVGElement | null>
  ) => void | Promise<unknown>;
  handleUnlockSession: () => void;
  handleGoHome: () => void;
  venueName: string;
}

export default function DebtMatrix(props: Props) {
  const [upiMap, setUpiMap] = useState<Record<string, string>>({});
  const [verifiedProfileUpiKeys, setVerifiedProfileUpiKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const fetchUpis = async () => {
      if (props.sessionStatus !== 'locked' || props.ledger.length === 0) return;
      const creditorIds = Array.from(
        new Set(props.ledger.map((l) => l.creditor_id).filter((id): id is string => Boolean(id)))
      );
      if (creditorIds.length === 0) return;
      const { data } = await supabase.rpc('get_related_profiles', { p_user_ids: creditorIds });
      const map: Record<string, string> = {};
      const verifiedMap: Record<string, boolean> = {};
      ((data || []) as { id: string; upi_id: string | null }[]).forEach((p) => {
        if (p.upi_id) {
          map[p.id] = p.upi_id;
          verifiedMap[p.id] = true;
        }
      });
      setUpiMap((prev) => ({ ...prev, ...map }));
      setVerifiedProfileUpiKeys((prev) => ({ ...prev, ...verifiedMap }));
    };
    fetchUpis();
  }, [props.sessionStatus, props.ledger]);

  const handleUpiSaved = (creditorKey: string, upi: string, isVerified: boolean) => {
    setUpiMap((prev) => ({ ...prev, [creditorKey]: upi }));
    if (isVerified) {
      setVerifiedProfileUpiKeys((prev) => ({ ...prev, [creditorKey]: true }));
    }
  };

  if (props.sessionStatus === 'locked') {
    return (
      <CollectionTray
        calculationResult={props.calculationResult}
        receiptTitle={props.receiptTitle}
        ledger={props.ledger}
        isHost={props.isHost}
        currentUserId={props.currentUserId}
        members={props.members}
        upiMap={upiMap}
        verifiedProfileUpiKeys={verifiedProfileUpiKeys}
        onUpiSaved={handleUpiSaved}
        handleToggleSettled={props.handleToggleSettled}
        handleExportPDF={props.handleExportPDF}
        handleUnlockSession={props.handleUnlockSession}
        handleGoHome={props.handleGoHome}
        venueName={props.venueName}
      />
    );
  }

  return (
    <DraftBreakdownView
      calculationResult={props.calculationResult}
      receiptTitle={props.receiptTitle}
      setReceiptTitle={props.setReceiptTitle}
      ledger={props.ledger}
      isHost={props.isHost}
      handleLockSession={props.handleLockSession}
      handleExportPDF={props.handleExportPDF}
      venueName={props.venueName}
    />
  );
}
