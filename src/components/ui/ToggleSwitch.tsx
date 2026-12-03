import { motion } from 'framer-motion';
import { utils } from '../../lib/utils';

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export default function ToggleSwitch({ checked, onChange }: Props) {
  return (
    <span
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ${
        checked ? 'bg-primary' : 'bg-border'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          utils.haptic('light');
          onChange(e.target.checked);
        }}
        className="absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0"
      />
      <motion.span
        aria-hidden="true"
        animate={{ x: checked ? 20 : 0 }}
        transition={{ type: 'spring', stiffness: 560, damping: 32, mass: 0.7 }}
        className="pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm gpu-layer"
      />
    </span>
  );
}
