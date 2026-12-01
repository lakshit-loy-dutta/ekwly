import { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { useSessionContext } from '../../../lib/SessionContext';
import { utils, showToast } from '../../../lib/utils';
import BottomSheet from '../../ui/BottomSheet';
import ToggleSwitch from '../../ui/ToggleSwitch';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const COMMON_TAX_TEMPLATES = [
  { name: 'Food GST', rate: 5, split: true, desc: '2.5% CGST + 2.5% SGST (restaurant food)' },
  { name: 'Alcohol VAT', rate: 10, split: false, desc: 'State liquor VAT / excise' },
  { name: 'Liquor VAT (Assam/KA)', rate: 6, split: false, desc: '6% state bar VAT' },
  { name: 'Aerated / Sin GST', rate: 28, split: true, desc: '14% CGST + 14% SGST' },
  { name: 'Tobacco GST', rate: 40, split: true, desc: '20% CGST + 20% SGST' },
  { name: 'Exempt / MRP', rate: 0, split: false, desc: '0% tax (bottled water / MRP)' },
];

export default function TaxBracketsSheet({ isOpen, onClose }: Props) {
  const { isHost, taxPresets, actions } = useSessionContext();

  const [newTaxName, setNewTaxName] = useState('');
  const [newTaxRate, setNewTaxRate] = useState('');
  const [newTaxSplit, setNewTaxSplit] = useState(true);

  const handleAddTaxPreset = () => {
    const rate = parseFloat(newTaxRate);
    if (!newTaxName.trim() || isNaN(rate) || rate < 0 || rate > 100) {
      return showToast('Enter a valid tax name and rate (0–100%).', 'error');
    }
    utils.haptic('light');
    actions.addTaxPresetToDB({
      id: utils.generateId(),
      name: newTaxName.trim(),
      rate,
      split: newTaxSplit,
    });
    setNewTaxName('');
    setNewTaxRate('');
    setNewTaxSplit(true);
    showToast('Tax bracket added.', 'success');
  };

  const handleToggleQuickTaxTemplate = (tpl: (typeof COMMON_TAX_TEMPLATES)[number]) => {
    utils.haptic('light');
    const existing = taxPresets.find(
      (t) => t.name.toLowerCase() === tpl.name.toLowerCase() && t.rate === tpl.rate
    );
    if (existing) {
      if (taxPresets.length <= 1) {
        return showToast('At least one tax bracket must stay active.', 'default');
      }
      actions.removeTaxPresetFromDB(existing.id);
    } else {
      actions.addTaxPresetToDB({
        id: utils.generateId(),
        name: tpl.name,
        rate: tpl.rate,
        split: tpl.split,
      });
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Tax brackets">
      <div className="flex flex-col gap-5 pb-4">
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted leading-relaxed">
            Toggle the taxes printed on your bill so Food GST and Liquor VAT route strictly to the
            people who ordered those items.
          </p>
          <div className="flex flex-col gap-2 pt-1">
            {COMMON_TAX_TEMPLATES.map((tpl) => {
              const isActive = taxPresets.some(
                (t) => t.name.toLowerCase() === tpl.name.toLowerCase() && t.rate === tpl.rate
              );
              return (
                <button
                  key={`${tpl.name}-${tpl.rate}`}
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleToggleQuickTaxTemplate(tpl)}
                  className={`p-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                    isActive
                      ? 'bg-primary/8 border-primary/40 text-main'
                      : 'bg-page border-border text-muted hover:text-main'
                  }`}
                >
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-xs text-main">{tpl.name}</span>
                      <span className="text-xs font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded tabular-nums">
                        {tpl.rate}%
                      </span>
                    </div>
                    <span className="text-xs text-muted truncate mt-0.5">{tpl.desc}</span>
                  </div>
                  <div
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                      isActive
                        ? 'bg-primary border-primary text-white'
                        : 'border-border bg-surface text-muted'
                    }`}
                  >
                    {isActive ? <Check size={14} /> : <Plus size={14} />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {isHost && (
          <div className="bg-page border border-border rounded-2xl p-3.5 flex flex-col gap-3">
            <span className="text-xs font-semibold text-muted">Add custom tax rate</span>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTaxName}
                onChange={(e) => setNewTaxName(e.target.value)}
                placeholder="Name (e.g. Wine VAT)"
                className="flex-1 h-10 bg-surface border border-border rounded-xl px-3 text-xs font-semibold"
              />
              <input
                type="number"
                inputMode="decimal"
                value={newTaxRate}
                onChange={(e) => setNewTaxRate(e.target.value)}
                placeholder="Rate %"
                className="w-24 h-10 bg-surface border border-border rounded-xl px-2 text-center text-xs font-bold tabular-nums"
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <ToggleSwitch checked={newTaxSplit} onChange={setNewTaxSplit} />
                <span className="text-xs font-medium text-main">Split 50/50 (CGST &amp; SGST)</span>
              </label>
              <button
                type="button"
                onClick={handleAddTaxPreset}
                className="h-9 px-3.5 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-muted">
            Active on this bill ({taxPresets.length})
          </span>
          <div className="bg-page border border-border rounded-2xl divide-y divide-border">
            {taxPresets.map((t) => (
              <div key={t.id} className="flex items-center justify-between px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-xs text-main">{t.name}</span>
                  <span className="text-xs font-bold text-primary bg-surface px-1.5 py-0.5 rounded border border-border tabular-nums">
                    {t.rate}%
                  </span>
                  {t.split && <span className="text-[0.68rem] text-muted">CGST/SGST</span>}
                </div>
                {isHost && taxPresets.length > 1 && (
                  <button
                    type="button"
                    onClick={() => actions.removeTaxPresetFromDB(t.id)}
                    aria-label={`Remove ${t.name}`}
                    className="p-1.5 text-muted hover:text-danger"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm transition-colors"
        >
          Done
        </button>
      </div>
    </BottomSheet>
  );
}
