import { useState } from 'react';
import { Info } from 'lucide-react';
import HelpTip from './HelpTip';

interface Props {
  title: string;
  helpText?: string;
}

export default function SectionHeader({ title, helpText }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="flex flex-col px-4 py-2.5 mt-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-muted">{title}</h3>
        {helpText && (
          <button
            type="button"
            aria-label={`More info about ${title}`}
            onClick={() => setIsOpen(!isOpen)}
            className={`p-1 rounded-full transition-colors ${
              isOpen ? 'text-primary bg-primary/10' : 'text-muted hover:text-primary'
            }`}
          >
            <Info size={15} />
          </button>
        )}
      </div>
      {helpText && isOpen && (
        <div className="mt-2.5">
          <HelpTip text={helpText} />
        </div>
      )}
    </div>
  );
}
