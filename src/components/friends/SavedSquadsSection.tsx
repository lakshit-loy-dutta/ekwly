import { Plus, Trash2, Users } from 'lucide-react';
import type { SavedSquad } from '../../lib/types';

interface Props {
  squads: SavedSquad[];
  onOpenCreate: () => void;
  onRequestDelete: (squad: SavedSquad) => void;
}

export default function SavedSquadsSection({ squads, onOpenCreate, onRequestDelete }: Props) {
  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-2.5 px-0.5">
        <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
          <Users size={13} className="text-primary" /> Saved squads ({squads.length})
        </h2>
        <button
          type="button"
          onClick={onOpenCreate}
          className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
        >
          <Plus size={14} /> New squad
        </button>
      </div>

      {squads.length === 0 ? (
        <div className="surface-card border-dashed rounded-2xl p-5 text-center flex flex-col items-center gap-2">
          <p className="text-xs text-muted max-w-xs leading-relaxed">
            Save regular groups like <strong>Flatmates</strong> or <strong>Friday crew</strong> to
            populate a table in one tap.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="mt-1 h-9 px-3.5 bg-page hover:bg-subtle text-primary border border-border rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-colors"
          >
            <Plus size={14} /> Create squad
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {squads.map((squad) => (
            <div
              key={squad.id}
              className="surface-card rounded-2xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <span className="font-semibold text-main text-sm truncate">{squad.name}</span>
                  <span className="text-xs text-muted tabular-nums">
                    {squad.members.length} {squad.members.length === 1 ? 'person' : 'people'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRequestDelete(squad)}
                  className="p-1.5 text-muted hover:text-danger rounded-lg hover:bg-danger/10 transition-colors"
                  aria-label={`Delete ${squad.name}`}
                >
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {squad.members.map((m, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-lg bg-page border border-border text-xs font-medium text-main truncate max-w-28"
                  >
                    {m.name}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
