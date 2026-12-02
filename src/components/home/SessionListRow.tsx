import { motion } from 'framer-motion';
import { Check, Edit2, FileEdit, Lock, Trash2, X } from 'lucide-react';
import type { DatabaseSession } from '../../lib/types';

interface Props {
  session: DatabaseSession;
  title: string;
  isRoomHost: boolean;
  isEditing: boolean;
  editValue: string;
  onEditValueChange: (val: string) => void;
  onStartEdit: () => void;
  onSaveEdit: (e: React.MouseEvent | React.KeyboardEvent) => void;
  onCancelEdit: () => void;
  onDelete: () => void;
  onOpen: () => void;
}

const AVATAR_COLORS = [
  'bg-blue-600/90',
  'bg-emerald-600/90',
  'bg-indigo-600/90',
  'bg-amber-600/90',
  'bg-rose-600/90',
];

function getAvatarColor(title: string): string {
  const code = title.charCodeAt(0) || 0;
  return AVATAR_COLORS[code % AVATAR_COLORS.length];
}

function formatHumanDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear()
  ) {
    return 'Today';
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function SessionListRow({
  session,
  title,
  isRoomHost,
  isEditing,
  editValue,
  onEditValueChange,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onOpen,
}: Props) {
  const isLocked = session.status === 'locked';
  const secondaryLabel =
    session.name &&
    session.venue_name &&
    session.name.trim().toLowerCase() !== session.venue_name.trim().toLowerCase()
      ? session.name.trim()
      : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
      className="surface-card hover:border-primary/40 rounded-2xl p-3.5 flex items-center justify-between gap-2 transition-colors"
    >
      {isEditing ? (
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 font-bold text-sm ${getAvatarColor(title)}`}
          >
            {title.charAt(0).toUpperCase()}
          </div>
          <input
            autoFocus
            type="text"
            value={editValue}
            onChange={(e) => onEditValueChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSaveEdit(e);
              if (e.key === 'Escape') onCancelEdit();
            }}
            className="h-9 flex-1 bg-page border border-primary/50 rounded-lg px-2.5 text-sm font-semibold text-main"
          />
          <button
            type="button"
            onClick={onSaveEdit}
            className="p-2 bg-primary text-white rounded-lg shrink-0"
            aria-label="Save name"
          >
            <Check size={14} />
          </button>
          <button
            type="button"
            onClick={onCancelEdit}
            className="p-2 bg-page text-muted rounded-lg border border-border shrink-0"
            aria-label="Cancel rename"
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={onOpen}
            className="flex items-center gap-3 flex-1 min-w-0 text-left"
          >
            <div
              className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 font-bold text-sm ${getAvatarColor(title)}`}
            >
              {title.charAt(0).toUpperCase()}
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold text-main text-sm truncate">{title}</span>
                {!isRoomHost && (
                  <span className="px-1.5 py-0.5 rounded-md bg-primary/12 text-primary text-[0.65rem] font-semibold shrink-0">
                    Joined
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted truncate mt-0.5">
                <span
                  className={`inline-flex items-center gap-0.5 font-semibold shrink-0 ${
                    isLocked ? 'text-emerald-500' : 'text-amber-500'
                  }`}
                >
                  {isLocked ? <Lock size={10} /> : <FileEdit size={10} />}
                  {isLocked ? 'Locked' : 'Draft'}
                </span>
                <span>·</span>
                <span className="tabular-nums shrink-0">{formatHumanDate(session.created_at)}</span>
                {secondaryLabel && (
                  <>
                    <span>·</span>
                    <span className="truncate">{secondaryLabel}</span>
                  </>
                )}
              </div>
            </div>
          </button>

          {isRoomHost && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onStartEdit}
                className="p-2 text-muted hover:text-primary hover:bg-subtle rounded-xl transition-colors"
                aria-label={`Rename ${title}`}
              >
                <Edit2 size={15} />
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="p-2 text-muted hover:text-danger hover:bg-danger/10 rounded-xl transition-colors"
                aria-label={`Delete ${title}`}
              >
                <Trash2 size={15} />
              </button>
            </div>
          )}
        </>
      )}
    </motion.div>
  );
}
