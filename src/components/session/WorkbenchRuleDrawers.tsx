import ServiceChargeSheet from './rules/ServiceChargeSheet';
import DiscountsSheet from './rules/DiscountsSheet';
import TaxBracketsSheet from './rules/TaxBracketsSheet';

interface Props {
  activeSheet: 'sc' | 'discount' | 'taxes' | null;
  onClose: () => void;
}

export default function WorkbenchRuleDrawers({ activeSheet, onClose }: Props) {
  return (
    <>
      <ServiceChargeSheet isOpen={activeSheet === 'sc'} onClose={onClose} />
      <DiscountsSheet isOpen={activeSheet === 'discount'} onClose={onClose} />
      <TaxBracketsSheet isOpen={activeSheet === 'taxes'} onClose={onClose} />
    </>
  );
}
