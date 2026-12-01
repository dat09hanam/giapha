'use client';

import {
  ArrowUpDown,
  ChevronRight,
  Heart,
  Info,
  Network,
  RefreshCw,
  UserRound,
  X,
} from 'lucide-react';

import { findKinship, type KinshipGraph } from '@/lib/kinship';
import { displayPersonName } from '@/lib/person-name';
import type { PersonSearchEntry } from '@/lib/person-search';
import { ScrollDialog } from '@/components/ui/scroll-dialog';
import { cn } from '@/lib/utils';

import styles from './kinship-dialog.module.css';

export type KinshipSlot = 'from' | 'to';

const SLOT_LABELS: Record<KinshipSlot, string> = {
  from: 'Người thứ nhất',
  to: 'Người thứ hai',
};

function PersonSlot({
  number,
  label,
  entry,
  onRepick,
}: {
  number: 1 | 2;
  label: string;
  entry: PersonSearchEntry;
  onRepick: () => void;
}) {
  const personName = displayPersonName(entry.person.name);
  return (
    <div className={styles.slot}>
      <span className={styles.slotTab}>
        <UserRound size={14} aria-hidden="true" />
        {label}
      </span>
      <div className={styles.slotCard}>
        <span className={styles.number} aria-hidden="true">
          {number}
        </span>
        <div className="min-w-0">
          <p className={styles.slotName} title={personName}>
            {personName}
          </p>
          <p className={styles.slotMeta}>
            Đời {entry.generation} · {entry.lifespan}
          </p>
        </div>
        <button
          type="button"
          onClick={onRepick}
          aria-label={`Chọn lại ${label.toLowerCase()} trên cây`}
          className={styles.repick}
        >
          Chọn lại
          <RefreshCw size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/**
 * Shown over the tree while "Tính xưng hô" waits for a tap on a person card; the result dialog
 * opens once both people are chosen.
 */
export function KinshipPickBanner({
  slot,
  otherName,
  sameTapped,
  onCancel,
}: {
  slot: KinshipSlot;
  /** The person already in the other slot, if any. */
  otherName: string | null;
  /** The last tap hit the person already in the other slot. */
  sameTapped: boolean;
  onCancel: () => void;
}) {
  const otherLabel = SLOT_LABELS[slot === 'from' ? 'to' : 'from'];
  return (
    <div
      role="status"
      className="absolute left-3 right-16 top-3 z-10 mx-auto flex max-w-md items-center gap-3 rounded-xl bg-white/95 px-3 py-2 shadow-lg ring-1 ring-gold-500/45 backdrop-blur-sm"
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-700 text-sm font-bold text-white"
      >
        {slot === 'from' ? 1 : 2}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-stone-900">
          Chọn {SLOT_LABELS[slot].toLowerCase()}
        </p>
        <p className={cn('line-clamp-2 text-xs', sameTapped ? 'text-brand-700' : 'text-stone-500')}>
          {sameTapped
            ? `Đây là ${otherLabel.toLowerCase()}, hãy chọn người khác.`
            : otherName
              ? `${otherLabel}: ${otherName}`
              : 'Nhấn vào thẻ của một người trên gia phả.'}
        </p>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-stone-600 hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700"
      >
        <X className="size-4" aria-hidden="true" />
        Hủy
      </button>
    </div>
  );
}

/** The result for two people picked on the tree: how each addresses the other, and why. */
export function KinshipDialog({
  graph,
  from,
  to,
  onRepick,
  onSwap,
  onClose,
}: {
  graph: KinshipGraph;
  from: PersonSearchEntry;
  to: PersonSearchEntry;
  onRepick: (slot: KinshipSlot) => void;
  onSwap: () => void;
  onClose: () => void;
}) {
  const forward = findKinship(graph, from.person.id, to.person.id);
  const backward = findKinship(graph, to.person.id, from.person.id);
  const notes = [...new Set([...(forward?.notes ?? []), ...(backward?.notes ?? [])])];
  const name = (id: string): string => {
    const person = graph.byId.get(id);
    return person ? displayPersonName(person.name) : '';
  };

  const rows =
    forward && backward
      ? [
          {
            speaker: from.person.id,
            listener: to.person.id,
            call: forward.term,
            self: backward.term,
          },
          {
            speaker: to.person.id,
            listener: from.person.id,
            call: backward.term,
            self: forward.term,
          },
        ]
      : [];

  return (
    <ScrollDialog
      title={<span className="text-brand-700">Tính xưng hô</span>}
      subtitle="Giữa hai người trong gia phả"
      size="lg"
      onClose={onClose}
    >
      <div className={styles.root}>
        <PersonSlot
          number={1}
          label={SLOT_LABELS.from}
          entry={from}
          onRepick={() => onRepick('from')}
        />
        <div className={styles.swapRow}>
          <button
            type="button"
            onClick={onSwap}
            aria-label="Đổi chỗ hai người"
            title="Đổi chỗ hai người"
            className={styles.swap}
          >
            <ArrowUpDown size={17} aria-hidden="true" />
          </button>
        </div>
        <PersonSlot number={2} label={SLOT_LABELS.to} entry={to} onRepick={() => onRepick('to')} />

        {forward && backward ? (
          <section className={styles.root} aria-live="polite">
            <p className={styles.verdict}>
              <Heart size={22} fill="currentColor" aria-hidden="true" />
              <span>
                <strong>{name(to.person.id)}</strong> là{' '}
                <strong className={styles.relation}>{forward.relation}</strong> của{' '}
                <strong>{name(from.person.id)}</strong>.
              </span>
            </p>

            <dl className={styles.addressGrid}>
              {rows.map((row) => (
                <div key={row.speaker} className={styles.addressCard}>
                  <dt>
                    <UserRound size={15} aria-hidden="true" />
                    <span className="min-w-0">
                      {name(row.speaker)} nói với {name(row.listener)}
                    </span>
                  </dt>
                  <dd>
                    Gọi là <strong>{row.call}</strong>, xưng <strong>{row.self}</strong>
                  </dd>
                </div>
              ))}
            </dl>

            <div className={styles.path}>
              <h3 className={styles.pathTitle}>
                <Network size={17} aria-hidden="true" />
                Đường quan hệ
              </h3>
              <ol className={styles.pathList}>
                {forward.path.map((id, index) => {
                  const ancestor = id === forward.commonAncestorId;
                  return (
                    <li key={id}>
                      {index > 0 ? <ChevronRight size={14} aria-hidden="true" /> : null}
                      <span
                        className={cn(styles.chip, ancestor && styles.ancestor)}
                        title={ancestor ? 'Tổ tiên chung gần nhất' : undefined}
                      >
                        {name(id)}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>

            {forward.commonAncestorId ? (
              <p className={styles.footnote}>
                <Info size={15} aria-hidden="true" />
                Tổ tiên chung gần nhất: {name(forward.commonAncestorId)}
              </p>
            ) : null}

            {notes.map((note) => (
              <p key={note} className={styles.note}>
                <Info size={15} aria-hidden="true" />
                {note}
              </p>
            ))}
          </section>
        ) : (
          <p className={styles.empty}>
            Chưa tìm thấy quan hệ huyết thống hay hôn nhân giữa hai người trên cây gia phả.
          </p>
        )}
      </div>
    </ScrollDialog>
  );
}
