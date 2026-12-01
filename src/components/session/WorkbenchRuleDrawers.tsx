import ServiceChargeSheet from './rules/ServiceChargeSheet';
import DiscountsSheet from './rules/DiscountsSheet';
import TaxBracketsSheet from './rules/TaxBracketsSheet';
import RoundOffSheet from './rules/RoundOffSheet';

interface Props {
  activeSheet: 'sc' | 'discount' | 'taxes' | 'roundoff' | null;
  onClose: () => void;
}

export default function WorkbenchRuleDrawers({ activeSheet, onClose }: Props) {
  return (
    <>
      <ServiceChargeSheet isOpen={activeSheet === 'sc'} onClose={onClose} />
      <DiscountsSheet isOpen={activeSheet === 'discount'} onClose={onClose} />
      <TaxBracketsSheet isOpen={activeSheet === 'taxes'} onClose={onClose} />
      <RoundOffSheet isOpen={activeSheet === 'roundoff'} onClose={onClose} />
    </>
  );
}
