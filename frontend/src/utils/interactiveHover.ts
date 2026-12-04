/**
 * Professional Interactive 3D Parallax & Movable Hover Physics Engine
 * 
 * Provides buttery-smooth, hardware-accelerated 3D tilt, subtle translation,
 * and specular lighting reflection across all main sections, cards, and modal views.
 * 
 * Uses requestAnimationFrame throttling, event delegation, and supports
 * prefers-reduced-motion and fine-pointer detection.
 */

// Selectors for sections and cards that participate in movable hover physics
const MOVABLE_SELECTORS = [
  '[data-movable="true"]',
  '.movable-card',
  '.card',
  '[class*="viewCard"]',
  '[class*="categoryHero"]',
  '[class*="viewSlaHighlight"]',
  '[class*="viewSlaCard"]',
  '[class*="defaultSlaBox"]',
  '[class*="requestsPanel"]',
  '[class*="statCard"]',
  '[class*="statBox"]',
  '[class*="metricCard"]',
  '[class*="slaDangerCard"]',
  '[class*="slaWarningCard"]',
  '[class*="slaInfoCard"]',
  '[class*="slaDetailCard"]',
  '[class*="detailSection"]',
].join(', ');

interface ActiveItem {
  element: HTMLElement;
  rafId: number | null;
  targetTiltX: number;
  targetTiltY: number;
  targetMoveX: number;
  targetMoveY: number;
  currentTiltX: number;
  currentTiltY: number;
  currentMoveX: number;
  currentMoveY: number;
  glareX: number;
  glareY: number;
  isHovered: boolean;
  cachedRect: DOMRect | null;
  rectEpoch: number;
}

let activeItems = new WeakMap<HTMLElement, ActiveItem>();
let isInitialized = false;

function supportsHover(): boolean {
  if (typeof window === 'undefined') return false;
  // Disable on devices that do not have a fine pointer (like touch phones)
  const hasFinePointer = window.matchMedia('(pointer: fine)').matches;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return hasFinePointer && !prefersReducedMotion;
}

function getItem(element: HTMLElement): ActiveItem {
  let item = activeItems.get(element);
  if (!item) {
    item = {
      element,
      rafId: null,
      targetTiltX: 0,
      targetTiltY: 0,
      targetMoveX: 0,
      targetMoveY: 0,
      currentTiltX: 0,
      currentTiltY: 0,
      currentMoveX: 0,
      currentMoveY: 0,
      glareX: 50,
      glareY: 50,
      isHovered: false,
      cachedRect: null,
      rectEpoch: -1,
    };
    activeItems.set(element, item);
  }
  return item;
}

function animateItemFrame(item: ActiveItem): boolean {
  // Smooth lerp physics towards target
  const factor = item.isHovered ? 0.18 : 0.22;
  item.currentTiltX += (item.targetTiltX - item.currentTiltX) * factor;
  item.currentTiltY += (item.targetTiltY - item.currentTiltY) * factor;
  item.currentMoveX += (item.targetMoveX - item.currentMoveX) * factor;
  item.currentMoveY += (item.targetMoveY - item.currentMoveY) * factor;

  const dx = Math.abs(item.targetTiltX - item.currentTiltX);
  const dy = Math.abs(item.targetTiltY - item.currentTiltY);
  const dm = Math.abs(item.targetMoveX - item.currentMoveX) + Math.abs(item.targetMoveY - item.currentMoveY);

  if (!item.isHovered && dx < 0.05 && dy < 0.05 && dm < 0.05) {
    // Rest state reached: reset styles cleanly
    item.element.style.transform = '';
    item.element.style.setProperty('--glare-opacity', '0');
    return false;
  }

  const scale = item.isHovered ? 1.018 : 1.0;
  const zLift = item.isHovered ? 8 : 0;

  item.element.style.transform = `perspective(1000px) rotateX(${item.currentTiltX.toFixed(2)}deg) rotateY(${item.currentTiltY.toFixed(2)}deg) translate3d(${item.currentMoveX.toFixed(1)}px, ${item.currentMoveY.toFixed(1)}px, ${zLift}px) scale3d(${scale}, ${scale}, ${scale})`;
  item.element.style.setProperty('--mouse-x', `${item.glareX.toFixed(1)}%`);
  item.element.style.setProperty('--mouse-y', `${item.glareY.toFixed(1)}%`);
  item.element.style.setProperty('--glare-opacity', item.isHovered ? '1' : '0');
  return true;
}

function setupElement(element: HTMLElement) {
  if (element.dataset.movableSetup === 'true') return;
  element.dataset.movableSetup = 'true';
  element.classList.add('movable-interactive');
}

/**
 * Initializes global pointer event delegation for all movable cards and main sections.
 * Uses IntersectionObserver for zero-forced-reflow bounding rect measurement.
 */
export function initInteractiveMovable(): () => void {
  if (isInitialized || !supportsHover()) return () => {};
  isInitialized = true;

  let currentTarget: HTMLElement | null = null;
  let layoutEpoch = 0;
  let tickRafId: number | null = null;
  let pendingTarget: HTMLElement | null = null;
  let pendingIsInteractive = false;
  let pendingClientX = 0;
  let pendingClientY = 0;
  let hasPendingPointer = false;
  const runningItems = new Set<ActiveItem>();
  const pendingMeasures = new Set<HTMLElement>();

  const scheduleTick = () => {
    if (tickRafId === null) {
      tickRafId = requestAnimationFrame(runFrame);
    }
  };

  // Measure element bounds asynchronously after the browser's natural layout phase
  // so JS never triggers synchronous forced reflows.
  const rectObserver =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          let updatedActive = false;
          for (const entry of entries) {
            const el = entry.target as HTMLElement;
            pendingMeasures.delete(el);
            rectObserver?.unobserve(el);
            const item = getItem(el);
            item.cachedRect = entry.boundingClientRect;
            item.rectEpoch = layoutEpoch;
            if (el === pendingTarget && el.isConnected) {
              hasPendingPointer = true;
              updatedActive = true;
            }
          }
          if (updatedActive) {
            scheduleTick();
          }
        })
      : null;

  const requestAsyncMeasure = (el: HTMLElement) => {
    if (!rectObserver || pendingMeasures.has(el)) return;
    pendingMeasures.add(el);
    rectObserver.observe(el);
  };

  const invalidateLayoutCache = () => {
    layoutEpoch += 1;
    if (currentTarget && currentTarget.isConnected) {
      requestAsyncMeasure(currentTarget);
    }
  };

  const runFrame = () => {
    tickRafId = null;

    if (hasPendingPointer && pendingTarget && pendingTarget.isConnected) {
      const pointerTarget = pendingTarget;
      const pointerItem = getItem(pointerTarget);

      if (!pointerItem.cachedRect || pointerItem.rectEpoch !== layoutEpoch) {
        requestAsyncMeasure(pointerTarget);
      } else {
        const rect = pointerItem.cachedRect;
        if (rect.width > 0 && rect.height > 0) {
          const relX = (pendingClientX - rect.left) / rect.width - 0.5;
          const relY = (pendingClientY - rect.top) / rect.height - 0.5;

          setupElement(pointerTarget);
          currentTarget = pointerTarget;
          pointerItem.isHovered = true;

          const maxTilt = pointerTarget.dataset.tiltMax ? parseFloat(pointerTarget.dataset.tiltMax) : 5.5;
          const maxMove = pointerTarget.dataset.moveMax ? parseFloat(pointerTarget.dataset.moveMax) : 4.5;
          const multiplier = pendingIsInteractive ? 0.35 : 1.0;

          pointerItem.targetTiltX = -relY * maxTilt * multiplier;
          pointerItem.targetTiltY = relX * maxTilt * multiplier;
          pointerItem.targetMoveX = relX * maxMove * multiplier;
          pointerItem.targetMoveY = relY * maxMove * multiplier;
          pointerItem.glareX = ((pendingClientX - rect.left) / rect.width) * 100;
          pointerItem.glareY = ((pendingClientY - rect.top) / rect.height) * 100;

          runningItems.add(pointerItem);
        }
      }
    }
    hasPendingPointer = false;

    for (const item of Array.from(runningItems)) {
      if (!item.element.isConnected || !animateItemFrame(item)) {
        runningItems.delete(item);
      }
    }

    if (runningItems.size > 0 || hasPendingPointer) {
      scheduleTick();
    }
  };

  const handlePointerMove = (e: PointerEvent) => {
    const rawTarget = e.target as HTMLElement | null;
    const target = rawTarget?.closest<HTMLElement>(MOVABLE_SELECTORS) ?? null;
    if (!target) {
      pendingTarget = null;
      hasPendingPointer = false;
      if (currentTarget) {
        resetTarget(currentTarget);
        currentTarget = null;
      }
      return;
    }

    if (currentTarget && currentTarget !== target) {
      resetTarget(currentTarget);
      currentTarget = null;
    }

    pendingTarget = target;
    pendingIsInteractive = Boolean(rawTarget?.closest('input, textarea, select, a, button'));
    pendingClientX = e.clientX;
    pendingClientY = e.clientY;
    hasPendingPointer = true;
    scheduleTick();
  };

  const resetTarget = (element: HTMLElement) => {
    const item = activeItems.get(element);
    if (!item) return;
    item.isHovered = false;
    item.targetTiltX = 0;
    item.targetTiltY = 0;
    item.targetMoveX = 0;
    item.targetMoveY = 0;
    runningItems.add(item);
    scheduleTick();
  };

  const handlePointerOut = (e: PointerEvent) => {
    const related = e.relatedTarget as HTMLElement | null;
    if (currentTarget && (!related || !currentTarget.contains(related))) {
      resetTarget(currentTarget);
      currentTarget = null;
      pendingTarget = null;
      hasPendingPointer = false;
    }
  };

  document.addEventListener('pointermove', handlePointerMove, { passive: true });
  document.addEventListener('pointerout', handlePointerOut, { passive: true });
  window.addEventListener('resize', invalidateLayoutCache, { passive: true });
  window.addEventListener('scroll', invalidateLayoutCache, { passive: true, capture: true });

  return () => {
    if (tickRafId !== null) cancelAnimationFrame(tickRafId);
    rectObserver?.disconnect();
    pendingMeasures.clear();
    document.removeEventListener('pointermove', handlePointerMove);
    document.removeEventListener('pointerout', handlePointerOut);
    window.removeEventListener('resize', invalidateLayoutCache);
    window.removeEventListener('scroll', invalidateLayoutCache, { capture: true });
    isInitialized = false;
  };
}
