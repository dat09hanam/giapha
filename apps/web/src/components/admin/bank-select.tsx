'use client';

import { Building2, Check, ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { getVietQrBanks } from '@/lib/admin-payments-api';
import { getApiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import type { VietQrBank } from '@/types/payments';

type Option = { value: string; label: string; keywords: string };

/** Lower case without Vietnamese marks, so "dau tu" finds "Đầu tư". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
}

function bankLabel(bank: VietQrBank): string {
  return fold(bank.shortName) === fold(bank.name)
    ? bank.shortName
    : `${bank.shortName} — ${bank.name}`;
}

/** True when a saved value (short name, VietQR code or BIN) names this bank. */
function isBank(bank: VietQrBank, value: string): boolean {
  const wanted = value.trim().toLowerCase();
  return [bank.shortName, bank.code, bank.bin].some((key) => key.toLowerCase() === wanted);
}

/**
 * Searchable picker over the VietQR bank directory. It sends the bank's short name; a saved value
 * that is a VietQR code or BIN is still recognised. The list opens in the flow of the form, so it
 * is never clipped by a scrolling dialog.
 */
export function BankSelect({
  value,
  onChange,
  label = 'Ngân hàng',
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  const id = useId();
  const triggerId = `${id}-trigger`;
  const listId = `${id}-list`;
  const helpId = `${id}-help`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [banks, setBanks] = useState<VietQrBank[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    getVietQrBanks().then(
      (list) => {
        if (!cancelled) setBanks(list);
      },
      (error: unknown) => {
        if (!cancelled) setLoadError(getApiErrorMessage(error, 'tải danh sách ngân hàng'));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const loading = banks === null && loadError === null;
  const selectedBank = banks?.find((bank) => isBank(bank, value)) ?? null;
  const options: Option[] = (banks ?? []).map((bank) => ({
    value: bank.shortName,
    label: bankLabel(bank),
    keywords: fold(`${bank.shortName} ${bank.name} ${bank.code} ${bank.bin}`),
  }));
  // A saved value the directory no longer lists stays visible instead of silently disappearing.
  if (value && banks && !selectedBank) {
    options.unshift({
      value,
      label: `Ngân hàng hiện tại (${value})`,
      keywords: fold(value),
    });
  }
  const selectedValue = selectedBank?.shortName ?? value;
  const needle = fold(query.trim());
  const visible = needle ? options.filter((option) => option.keywords.includes(needle)) : options;
  const selectedIndex = visible.findIndex((option) => option.value === selectedValue);
  const triggerText = loading
    ? 'Đang tải danh sách ngân hàng…'
    : selectedBank
      ? bankLabel(selectedBank)
      : value || 'Chọn ngân hàng';

  useEffect(() => {
    if (!open) return undefined;
    function closeOutside(event: PointerEvent): void {
      if (rootRef.current?.contains(event.target as Node)) return;
      setOpen(false);
      setQuery('');
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function focusOption(index: number): void {
    if (visible.length === 0) return;
    const bounded = (index + visible.length) % visible.length;
    requestAnimationFrame(() => optionRefs.current[bounded]?.focus());
  }

  function openList(): void {
    if (!banks) return;
    setOpen(true);
    requestAnimationFrame(() => {
      optionRefs.current[Math.max(selectedIndex, 0)]?.scrollIntoView({ block: 'nearest' });
      searchRef.current?.focus();
    });
  }

  function close(restoreFocus = false): void {
    setOpen(false);
    setQuery('');
    if (restoreFocus) requestAnimationFrame(() => triggerRef.current?.focus());
  }

  function choose(option: Option): void {
    if (option.value !== value) onChange(option.value);
    close(true);
  }

  /** Escape closes the list only; stopping it here keeps the surrounding dialog open. */
  function escape(event: KeyboardEvent<HTMLElement>, restoreFocus: boolean): void {
    event.preventDefault();
    event.stopPropagation();
    close(restoreFocus);
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!banks) return;
      setOpen(true);
      focusOption(event.key === 'ArrowUp' ? visible.length - 1 : Math.max(selectedIndex, 0));
    } else if (event.key === 'Escape' && open) {
      escape(event, false);
    }
  }

  function onOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const moves: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: visible.length - 1,
    };
    const target = moves[event.key];
    if (target !== undefined) {
      event.preventDefault();
      focusOption(target);
    } else if (event.key === 'Escape') {
      escape(event, true);
    }
  }

  return (
    <div
      ref={rootRef}
      className="grid gap-1.5"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setQuery('');
        }
      }}
    >
      <label className="text-sm font-medium text-brand-950" htmlFor={triggerId}>
        {label}
      </label>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={!banks}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-describedby={loadError ? helpId : undefined}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          'group flex h-11 w-full min-w-0 items-center gap-2.5 rounded-lg border bg-[var(--card)] px-3 text-left text-base outline-none transition focus-visible:border-brand-700 focus-visible:ring-2 focus-visible:ring-brand-700/15 disabled:cursor-not-allowed disabled:opacity-70 sm:text-sm',
          open ? 'border-brand-700 ring-2 ring-brand-700/15' : 'border-gold-700/45',
        )}
      >
        <Building2 className="size-4 shrink-0 text-gold-700" aria-hidden="true" />
        <span
          title={triggerText}
          className={cn(
            'min-w-0 flex-1 truncate',
            selectedBank || (value && !loading) ? 'font-medium text-stone-900' : 'text-stone-400',
          )}
        >
          {triggerText}
        </span>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-stone-400 transition-transform',
            open && 'rotate-180 text-brand-700',
          )}
          aria-hidden="true"
        />
      </button>

      {loadError ? (
        <p id={helpId} className="text-xs text-red-700">
          {loadError}{' '}
          <button
            type="button"
            className="font-semibold underline underline-offset-2"
            onClick={() => {
              setLoadError(null);
              setAttempt((count) => count + 1);
            }}
          >
            Thử lại
          </button>
        </p>
      ) : null}

      {open ? (
        <div className="overflow-hidden rounded-xl border border-gold-700/30 bg-[var(--card)] shadow-lg shadow-brand-950/10">
          <div className="flex items-center justify-between gap-3 border-b border-gold-700/15 bg-gold-50/70 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-brand-950">Chọn ngân hàng</p>
              <p className="mt-0.5 truncate text-[11px] text-stone-500">
                Dùng phím ↑ ↓ để di chuyển
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-[var(--card)] px-2.5 py-1 text-[11px] font-semibold text-stone-600 ring-1 ring-gold-700/20">
              {needle ? `${visible.length}/${options.length}` : options.length} lựa chọn
            </span>
          </div>
          <div className="border-b border-gold-700/15 p-2.5">
            <label className="relative block">
              <span className="sr-only">Tìm ngân hàng</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    focusOption(0);
                  } else if (event.key === 'Enter') {
                    // Enter picks the only match instead of submitting the form.
                    event.preventDefault();
                    if (visible.length === 1 && visible[0]) choose(visible[0]);
                  } else if (event.key === 'Escape') {
                    escape(event, true);
                  }
                }}
                placeholder="Tìm tên ngân hàng, tên viết tắt hoặc BIN…"
                autoComplete="off"
                className="h-10 w-full rounded-lg border border-gold-700/30 bg-white pl-9 pr-9 text-base outline-none transition placeholder:text-stone-400 focus:border-brand-700 focus:ring-2 focus:ring-brand-700/15 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setQuery('');
                    searchRef.current?.focus();
                  }}
                  aria-label="Xoá nội dung tìm kiếm"
                  className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </label>
          </div>
          <div
            id={listId}
            role="listbox"
            aria-labelledby={triggerId}
            className="max-h-64 overflow-y-auto overscroll-contain p-1.5"
          >
            {visible.map((option, index) => {
              const selected = option.value === selectedValue;
              return (
                <button
                  key={option.value}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  // Keeps focus where it is: Safari does not focus a clicked button, so the blur
                  // would close the list before the click lands.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                  onKeyDown={(event) => onOptionKeyDown(event, index)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm leading-5 outline-none transition focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-700/30',
                    selected
                      ? 'bg-brand-800 font-semibold text-white'
                      : 'text-stone-800 hover:bg-gold-50 focus-visible:bg-gold-50',
                  )}
                >
                  <span className="min-w-0 flex-1 break-words">{option.label}</span>
                  {selected ? <Check className="size-4 shrink-0" aria-label="Đã chọn" /> : null}
                </button>
              );
            })}
            {visible.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Search className="mx-auto size-5 text-stone-300" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-stone-600">Không tìm thấy ngân hàng</p>
                <p className="mt-1 text-xs text-stone-400">Thử tên viết tắt hoặc mã BIN.</p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
