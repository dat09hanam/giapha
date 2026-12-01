'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnimationEvent,
  type CSSProperties,
  type RefObject,
} from 'react';
import { preload } from 'react-dom';
import {
  getViewportForBounds,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore,
  type CoordinateExtent,
  type NodeTypes,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  HandHeart,
  Images,
  Maximize2,
  Minimize2,
  Newspaper,
  Printer,
  RotateCw,
  UsersRound,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';

import { PlanCrown } from '@/components/pricing/plan-crown';
import {
  LOCKED_FEATURE_TITLE,
  PlanLimitDialog,
  lockedFeatureMessage,
} from '@/components/pricing/plan-limit-dialog';
import { familyEdgeTypes } from '@/components/tree/family-link-edge';
import {
  KinshipDialog,
  KinshipPickBanner,
  type KinshipSlot,
} from '@/components/tree/kinship-dialog';
import { PersonDetailsDialog } from '@/components/tree/person-details-dialog';
import {
  HighlightedPersonContext,
  KinshipPickContext,
  PersonNode,
  type KinshipPicks,
} from '@/components/tree/person-node';
import { PersonSearch } from '@/components/tree/person-search';
import { PosterFrame } from '@/components/tree/poster-nodes';
import { Presence } from '@/components/ui/presence';
import { useIsPortrait, useRotatedPanZoom } from '@/components/tree/rotated-pan-zoom';
import { useViewportLayer } from '@/components/tree/viewport-layer';
import { buildKinshipGraph } from '@/lib/kinship';
import { displayPersonName } from '@/lib/person-name';
import type { PersonSearchEntry } from '@/lib/person-search';
import { FLOW_ARIA_LABELS } from '@/lib/flow-aria-labels';
import { toPosterElements } from '@/lib/tree-layout';
import { cn } from '@/lib/utils';
import { decorationImageSrc, type FamilyPoster } from '@/lib/poster-decorations';
import type { FamilyFeature, FamilyFeatures, FamilyTreeResponse } from '@/types/family-tree';
import { useBodyScrollLock } from '@/lib/use-body-scroll-lock';

const nodeTypes = {
  person: PersonNode,
  posterFrame: PosterFrame,
} satisfies NodeTypes;

const toolbarButtonClass =
  'inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-white/10 px-3 text-sm font-medium text-white ring-1 ring-inset ring-gold-300/35 transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:bg-[var(--card)] sm:text-brand-800 sm:ring-gold-700/45 sm:hover:bg-gold-50 sm:focus-visible:ring-brand-700';

const FOCUS_PERSON_OPTIONS = { padding: 1.5, maxZoom: 1.2, duration: 700 };
const MIN_ZOOM = 0.02;
const MAX_ZOOM = 2;

type Rect = { x: number; y: number; width: number; height: number };
type LandscapeMode = 'off' | 'on' | 'leaving';

/** "Tính xưng hô": the two people are picked by tapping their cards on the tree. */
type KinshipPick = {
  fromId: string | null;
  toId: string | null;
  /** The slot the next tap fills; null once both are chosen and the result is showing. */
  picking: KinshipSlot | null;
  /** The last tap hit the person already in the other slot. */
  sameTapped: boolean;
};

const START_KINSHIP: KinshipPick = { fromId: null, toId: null, picking: 'from', sameTapped: false };

/** Puts the tapped person in the slot being picked; the result opens once both are filled. */
function pickKinshipPerson(current: KinshipPick, personId: string): KinshipPick {
  const slot = current.picking;
  if (!slot) return current;
  const other = slot === 'from' ? current.toId : current.fromId;
  if (personId === other) return { ...current, sameTapped: true };
  const fromId = slot === 'from' ? personId : current.fromId;
  const toId = slot === 'to' ? personId : current.toId;
  return { fromId, toId, picking: !fromId ? 'from' : !toId ? 'to' : null, sameTapped: false };
}

function viewportForPoster(poster: Rect, width: number, height: number): Viewport {
  return getViewportForBounds(poster, width, height, MIN_ZOOM, MAX_ZOOM, 0.01);
}

const BACKGROUND_WAIT_MS = 4000;

/**
 * Holds the tree back until the poster background has downloaded and decoded, so the cards
 * never show on bare paper with the background painting in after them. A slow or broken image
 * stops holding it back after a few seconds.
 */
function useImageReady(src: string | null): boolean {
  const [readySrc, setReadySrc] = useState<string | null>(null);
  useEffect(() => {
    if (!src) return;
    let cancelled = false;
    const done = (): void => {
      if (!cancelled) setReadySrc(src);
    };
    const image = new Image();
    image.src = src;
    image.decode().then(done, done);
    const timer = window.setTimeout(done, BACKGROUND_WAIT_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [src]);
  return !src || readySrc === src;
}

function useShowPoster(surface: RefObject<HTMLDivElement | null>, poster: Rect | null) {
  const { setViewport } = useReactFlow();
  const panZoomReady = useStore((state) => state.panZoom !== null);
  const [shown, setShown] = useState(false);

  const showPoster = useCallback(
    (duration?: number): boolean => {
      const element = surface.current;
      if (!element || !poster || !element.offsetWidth || !element.offsetHeight) return false;
      void setViewport(viewportForPoster(poster, element.offsetWidth, element.offsetHeight), {
        duration,
      });
      return true;
    },
    [poster, setViewport, surface],
  );

  useEffect(() => {
    const element = surface.current;
    if (!element || !panZoomReady) return;
    let shownAtWidth = 0;
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth === shownAtWidth || !showPoster()) return;
      shownAtWidth = element.offsetWidth;
      setShown(true);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [panZoomReady, showPoster, surface]);

  return { showPoster, shown: shown || !poster };
}

type FamilyTreeProps = {
  tree: FamilyTreeResponse;
  family: {
    name: string;
    poster: FamilyPoster;
    features: FamilyFeatures;
    /** Sections the plan leaves out that this viewer would otherwise use: shown with a crown. */
    lockedFeatures?: readonly FamilyFeature[];
  };
  familySlug: string;
  showToolbar?: boolean;
};

export function FamilyTree(props: FamilyTreeProps) {
  return (
    <ReactFlowProvider>
      <FamilyTreeView {...props} />
    </ReactFlowProvider>
  );
}

const QUICK_SECTIONS = [
  { feature: 'feed', label: 'Bảng tin', path: 'bang-tin', icon: Newspaper },
  { feature: 'fund', label: 'Quỹ họ', path: 'quy-ho', icon: Wallet },
  { feature: 'merit', label: 'Công đức', path: 'cong-duc', icon: HandHeart },
  { feature: 'library', label: 'Album', path: 'tu-lieu', icon: Images },
] as const;

function ShortcutCard({
  icon: Icon,
  title,
  hint,
}: {
  icon: typeof Maximize2;
  title: string;
  hint: string;
}) {
  return (
    <>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gold-100 text-brand-700 ring-1 ring-inset ring-gold-500/30">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 text-left">
        <span className="block font-semibold text-brand-800">{title}</span>
        <span className="block truncate text-xs text-stone-500">{hint}</span>
      </span>
    </>
  );
}

function DesktopShortcuts({
  familySlug,
  features,
  printLocked,
  onPrintLocked,
  onFullScreen,
}: {
  familySlug: string;
  features: FamilyFeatures;
  printLocked: boolean;
  onPrintLocked: () => void;
  onFullScreen: () => void;
}) {
  const base = `/${encodeURIComponent(familySlug)}`;
  const cardClass =
    'surface flex items-center gap-3 px-4 py-3.5 transition hover:border-brand-200 hover:shadow-md';
  const sections = QUICK_SECTIONS.filter((section) => features[section.feature]);
  return (
    <div className="hidden w-full max-w-[var(--poster-width)] gap-4 pb-4 lg:grid">
      <div className="grid grid-cols-2 gap-4">
        <button type="button" onClick={onFullScreen} className={cardClass}>
          <ShortcutCard
            icon={Maximize2}
            title="Xem toàn màn hình"
            hint="Xem gia phả đầy đủ, chi tiết"
          />
        </button>
        {features.printBook ? (
          <Link href={`${base}/in-gia-pha`} className={cardClass}>
            <ShortcutCard icon={Printer} title="In gia phả" hint="Tải file hoặc in trực tiếp" />
          </Link>
        ) : printLocked ? (
          <button
            type="button"
            onClick={onPrintLocked}
            aria-label="In gia phả (cần nâng cấp gói)"
            className={cn(cardClass, 'relative')}
          >
            <ShortcutCard icon={Printer} title="In gia phả" hint="Cần nâng cấp gói để sử dụng" />
            <PlanCrown className="right-3 top-3 size-6" />
          </button>
        ) : null}
      </div>
      {sections.length > 0 ? (
        <section aria-labelledby="quick-sections-title" className="grid gap-3">
          <h2 id="quick-sections-title" className="font-display text-lg font-bold text-brand-800">
            Tính năng nhanh
          </h2>
          <div className="grid grid-cols-4 gap-4">
            {sections.map(({ label, path, icon: Icon }) => (
              <Link
                key={path}
                href={`${base}/${path}`}
                className="surface grid justify-items-center gap-2 px-3 py-5 text-sm font-semibold text-brand-800 transition hover:border-brand-200 hover:shadow-md"
              >
                <Icon className="size-7 text-brand-700" aria-hidden="true" />
                {label}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function FamilyTreeView({ tree, family, familySlug, showToolbar = true }: FamilyTreeProps) {
  const { fitView } = useReactFlow();
  const { nodes, edges } = useMemo(
    () => toPosterElements(tree, family, familySlug),
    [family, familySlug, tree],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const closeDetails = useCallback(() => setSelectedId(null), []);
  const [kinship, setKinship] = useState<KinshipPick | null>(null);
  const kinshipPicking = kinship?.picking ?? null;
  const closeKinship = useCallback(() => setKinship(null), []);
  // Cancelling a re-pick goes back to the result; cancelling the first picks leaves the mode.
  const cancelKinshipPick = useCallback(
    () =>
      setKinship((current) =>
        current?.fromId && current.toId ? { ...current, picking: null, sameTapped: false } : null,
      ),
    [],
  );
  const repickKinship = useCallback(
    (slot: KinshipSlot) =>
      setKinship((current) => current && { ...current, picking: slot, sameTapped: false }),
    [],
  );
  const swapKinship = useCallback(
    () =>
      setKinship(
        (current) => current && { ...current, fromId: current.toId, toId: current.fromId },
      ),
    [],
  );
  const printLocked = family.lockedFeatures?.includes('printBook') ?? false;
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const closeLocked = useCallback(() => setLockedMessage(null), []);
  const showPrintLocked = useCallback(
    () => setLockedMessage(lockedFeatureMessage('In gia phả')),
    [],
  );
  const openKinshipFrom = useCallback((personId: string) => {
    setSelectedId(null);
    setKinship({ fromId: personId, toId: null, picking: 'to', sameTapped: false });
  }, []);
  const kinshipGraph = useMemo(
    () => buildKinshipGraph(tree.people, tree.relationships),
    [tree.people, tree.relationships],
  );

  const generations = useMemo(
    () =>
      new Map(
        nodes.flatMap((node) =>
          node.type === 'person' && 'generation' in node.data
            ? [[node.id, node.data.generation as number] as const]
            : [],
        ),
      ),
    [nodes],
  );
  const searchEntries = useMemo<PersonSearchEntry[]>(() => {
    const peopleById = new Map(tree.people.map((person) => [person.id, person]));
    return nodes.flatMap((node) => {
      const person = peopleById.get(node.id);
      if (node.type !== 'person' || !person) return [];
      return [
        {
          person,
          generation: node.data.generation,
          lifespan: node.data.lifespan,
          fatherName: person.fatherId ? (peopleById.get(person.fatherId)?.name ?? null) : null,
        },
      ];
    });
  }, [nodes, tree.people]);
  const selectedPerson = selectedId
    ? tree.people.find((person) => person.id === selectedId)
    : undefined;
  const entriesById = useMemo(
    () => new Map(searchEntries.map((entry) => [entry.person.id, entry])),
    [searchEntries],
  );
  const kinshipFrom = kinship?.fromId ? entriesById.get(kinship.fromId) : undefined;
  const kinshipTo = kinship?.toId ? entriesById.get(kinship.toId) : undefined;
  const kinshipPicks = useMemo<KinshipPicks | null>(() => {
    if (!kinship) return null;
    const order = new Map<string, 1 | 2>();
    if (kinship.fromId) order.set(kinship.fromId, 1);
    if (kinship.toId) order.set(kinship.toId, 2);
    return { picking: kinship.picking !== null, order };
  }, [kinship]);
  const kinshipOther =
    kinshipPicking === 'from' ? kinshipTo : kinshipPicking === 'to' ? kinshipFrom : undefined;

  // Escape leaves the picking, as it closes the dialogs.
  useEffect(() => {
    if (!kinshipPicking) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') cancelKinshipPick();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelKinshipPick, kinshipPicking]);

  const poster = useMemo<Rect | null>(() => {
    const frame = nodes.find((node) => node.type === 'posterFrame');
    return frame ? { ...frame.position, width: frame.data.width, height: frame.data.height } : null;
  }, [nodes]);
  const translateExtent = useMemo<CoordinateExtent | undefined>(
    () =>
      poster
        ? [
            [poster.x, poster.y],
            [poster.x + poster.width, poster.y + poster.height],
          ]
        : undefined,
    [poster],
  );
  const surfaceRef = useRef<HTMLDivElement>(null);
  const { showPoster, shown: placed } = useShowPoster(surfaceRef, poster);
  const backgroundSrc = family.poster.background
    ? decorationImageSrc(family.poster.background)
    : null;
  // Starts the download with the page's HTML instead of once the tree has rendered.
  if (backgroundSrc) preload(backgroundSrc, { as: 'image' });
  const backgroundReady = useImageReady(backgroundSrc);
  const shown = placed && backgroundReady;

  const [landscapeMode, setLandscapeMode] = useState<LandscapeMode>('off');
  const landscape = landscapeMode !== 'off';
  useBodyScrollLock(landscape);
  const leaving = landscapeMode === 'leaving';
  const isPortrait = useIsPortrait();
  const turned = landscape && isPortrait;
  const viewportLayer = useViewportLayer(surfaceRef);
  const rotatedGestures = useRotatedPanZoom(turned, poster, viewportLayer.hold);
  const exitLandscape = useCallback(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setLandscapeMode(reducedMotion ? 'off' : 'leaving');
  }, []);
  const finishLeaving = useCallback((event: AnimationEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      setLandscapeMode((mode) => (mode === 'leaving' ? 'off' : mode));
    }
  }, []);

  const focusPerson = useCallback(
    (personId: string) => {
      setHighlightedId(personId);
      void fitView({ ...FOCUS_PERSON_OPTIONS, nodes: [{ id: personId }] });
    },
    [fitView],
  );
  const clearFocus = useCallback(() => {
    setHighlightedId(null);
    showPoster(500);
  }, [showPoster]);

  if (nodes.length === 0) {
    return (
      <div className="grid min-h-[calc(100vh-4rem)] place-items-center p-8 text-center">
        <p className="text-lg font-medium text-stone-700">Cây gia phả đang được thiết kế</p>
      </div>
    );
  }

  const layoutVars = {
    '--poster-width': 'min(100%, calc((100vh - 4rem - 2rem - 3.25rem) * 16 / 9))',
  } as CSSProperties;

  return (
    <div
      className="box-border flex h-[calc(100dvh-4rem-env(safe-area-inset-bottom))] flex-col items-center bg-paper sm:h-auto sm:min-h-[calc(100vh-4rem)] sm:justify-center sm:gap-3 sm:p-4"
      style={layoutVars}
    >
      {showToolbar ? (
        <div className="heritage-hero flex w-full shrink-0 items-center justify-center gap-2 rounded-none border-x-0 px-3 py-2.5 sm:max-w-[var(--poster-width)] sm:border-0 sm:bg-none sm:p-0 sm:shadow-none">
          <h1 className="sr-only shrink-0 font-display text-2xl font-bold text-brand-800 sm:not-sr-only sm:mr-auto">
            Gia phả
          </h1>
          <PersonSearch entries={searchEntries} onSelect={focusPerson} onClear={clearFocus} />
          <button
            type="button"
            onClick={() => setKinship(kinshipPicking ? null : START_KINSHIP)}
            aria-pressed={kinshipPicking !== null}
            className={cn(
              toolbarButtonClass,
              kinshipPicking && 'bg-white/25 ring-white/70 sm:bg-gold-100 sm:ring-brand-700',
            )}
          >
            <UsersRound className="size-4" aria-hidden="true" />
            Xưng hô
          </button>
          {family.features.printBook ? (
            <Link
              href={`/${encodeURIComponent(familySlug)}/in-gia-pha`}
              aria-label="In gia phả"
              className={toolbarButtonClass}
            >
              <Printer className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">In gia phả</span>
            </Link>
          ) : printLocked ? (
            <button
              type="button"
              onClick={showPrintLocked}
              aria-label="In gia phả (cần nâng cấp gói)"
              className={cn(toolbarButtonClass, 'relative')}
            >
              <Printer className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">In gia phả</span>
              <PlanCrown />
            </button>
          ) : null}
        </div>
      ) : null}
      {landscape ? (
        <div
          aria-hidden="true"
          className={cn(
            'fixed inset-0 z-[60] bg-paper motion-reduce:animate-none',
            leaving
              ? 'animate-[tree-fade-out_350ms_ease-in_forwards]'
              : 'animate-[tree-fade-in_350ms_ease-out]',
          )}
        />
      ) : null}
      <div
        className={cn(
          'overflow-hidden',
          turned
            ? // Centred and turned a quarter round, so it swings about the middle of the screen.
              'fixed left-1/2 top-1/2 z-[60] h-[100dvw] w-[100dvh] -translate-x-1/2 -translate-y-1/2 rotate-90 bg-paper'
            : landscape
              ? 'fixed inset-0 z-[60] bg-paper'
              : 'relative min-h-0 w-full flex-1 sm:aspect-video sm:w-[var(--poster-width)] sm:flex-none sm:rounded-lg sm:shadow-2xl',
          landscape &&
            (leaving
              ? turned
                ? 'animate-[tree-turn-out_350ms_ease-in_forwards]'
                : 'animate-[tree-fade-out_350ms_ease-in_forwards]'
              : turned
                ? 'animate-[tree-turn-in_350ms_ease-out]'
                : 'animate-[tree-fade-in_350ms_ease-out]'),
          'motion-reduce:animate-none',
        )}
        onAnimationEnd={finishLeaving}
        aria-label="Phả đồ cây gia phả"
        data-nosnippet
      >
        <div
          ref={surfaceRef}
          className={cn(
            'size-full transition-opacity duration-300',
            shown ? 'opacity-100' : 'opacity-0',
            turned && 'touch-none',
          )}
          {...rotatedGestures}
        >
          <HighlightedPersonContext.Provider value={highlightedId}>
            <KinshipPickContext.Provider value={kinshipPicks}>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                edgeTypes={familyEdgeTypes}
                minZoom={MIN_ZOOM}
                maxZoom={MAX_ZOOM}
                translateExtent={translateExtent}
                panOnDrag={!turned}
                zoomOnPinch={!turned}
                zoomOnDoubleClick={!turned}
                onMoveStart={viewportLayer.onMoveStart}
                onMoveEnd={viewportLayer.onMoveEnd}
                onNodeClick={(_, node) => {
                  if (node.type !== 'person') return;
                  if (kinshipPicking) {
                    setKinship((current) => current && pickKinshipPerson(current, node.id));
                  } else {
                    setSelectedId(node.id);
                  }
                }}
                nodesDraggable={false}
                nodesConnectable={false}
                elementsSelectable={false}
                proOptions={{ hideAttribution: true }}
                ariaLabelConfig={FLOW_ARIA_LABELS}
                style={{ background: 'var(--color-paper)' }}
              ></ReactFlow>
            </KinshipPickContext.Provider>
          </HighlightedPersonContext.Provider>
        </div>
        {kinshipPicking ? (
          <KinshipPickBanner
            slot={kinshipPicking}
            otherName={kinshipOther ? displayPersonName(kinshipOther.person.name) : null}
            sameTapped={kinship?.sameTapped ?? false}
            onCancel={cancelKinshipPick}
          />
        ) : null}
        {landscape ? (
          <button
            type="button"
            onClick={exitLandscape}
            disabled={leaving}
            aria-label="Thoát xem ngang"
            className="absolute right-3 top-3 z-10 grid size-11 place-items-center rounded-full bg-paper/90 text-brand-800 shadow-lg ring-1 ring-gold-500/40 hover:bg-white"
          >
            <Minimize2 className="size-5" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setLandscapeMode('on')}
            aria-label="Xoay ngang gia phả"
            className="absolute right-3 top-3 z-10 hidden size-11 place-items-center rounded-full bg-paper/90 text-brand-800 shadow-lg ring-1 ring-gold-500/40 hover:bg-white portrait:grid"
          >
            <RotateCw className="size-5" aria-hidden="true" />
          </button>
        )}
        {/* Without the toolbar (the sample tree), "Tính xưng hô" floats on the tree itself. */}
        {!showToolbar && !kinshipPicking ? (
          <button
            type="button"
            onClick={() => setKinship(START_KINSHIP)}
            className="absolute left-3 top-3 z-10 inline-flex h-11 items-center gap-2 rounded-full bg-brand-700 px-4 text-sm font-semibold text-white shadow-lg ring-2 ring-gold-300/80 transition hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-300"
          >
            <UsersRound className="size-4" aria-hidden="true" />
            Tính xưng hô
          </button>
        ) : null}
        <Presence>
          {selectedPerson ? (
            <PersonDetailsDialog
              person={selectedPerson}
              generation={generations.get(selectedPerson.id) ?? selectedPerson.generation}
              people={tree.people}
              relationships={tree.relationships}
              familySlug={familySlug}
              canSuggestEdits={family.features.editSuggestions}
              onSelectPerson={setSelectedId}
              onFindKinship={openKinshipFrom}
              onClose={closeDetails}
            />
          ) : null}
        </Presence>
        <Presence>
          {kinship && !kinshipPicking && kinshipFrom && kinshipTo ? (
            <KinshipDialog
              graph={kinshipGraph}
              from={kinshipFrom}
              to={kinshipTo}
              onRepick={repickKinship}
              onSwap={swapKinship}
              onClose={closeKinship}
            />
          ) : null}
        </Presence>
      </div>
      {landscape ? null : (
        <DesktopShortcuts
          familySlug={familySlug}
          features={family.features}
          printLocked={printLocked}
          onPrintLocked={showPrintLocked}
          onFullScreen={() => setLandscapeMode('on')}
        />
      )}
      <PlanLimitDialog title={LOCKED_FEATURE_TITLE} message={lockedMessage} onClose={closeLocked} />
    </div>
  );
}
