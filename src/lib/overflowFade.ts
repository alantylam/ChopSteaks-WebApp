export interface HorizontalOverflowState {
  canScrollLeft: boolean;
  canScrollRight: boolean;
}

export interface HorizontalOverflowInput {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  epsilon?: number;
}

export function computeHorizontalOverflowState({
  scrollLeft,
  clientWidth,
  scrollWidth,
  epsilon = 2,
}: HorizontalOverflowInput): HorizontalOverflowState {
  if (
    !Number.isFinite(scrollLeft) ||
    !Number.isFinite(clientWidth) ||
    !Number.isFinite(scrollWidth) ||
    clientWidth <= 0 ||
    scrollWidth <= 0
  ) {
    return { canScrollLeft: false, canScrollRight: false };
  }

  const safeEpsilon = Number.isFinite(epsilon) ? Math.max(0, epsilon) : 2;
  const hasOverflow = scrollWidth - clientWidth > safeEpsilon;
  if (!hasOverflow) {
    return { canScrollLeft: false, canScrollRight: false };
  }

  return {
    canScrollLeft: scrollLeft > safeEpsilon,
    canScrollRight: scrollLeft + clientWidth < scrollWidth - safeEpsilon,
  };
}

export interface VerticalBottomOverflowInput {
  contentBottom: number;
  viewportHeight: number;
  bottomInset?: number;
  scrollY?: number;
  scrollHeight?: number;
  epsilon?: number;
}

export function computeVerticalBottomOverflow({
  contentBottom,
  viewportHeight,
  bottomInset = 0,
  scrollY,
  scrollHeight,
  epsilon = 2,
}: VerticalBottomOverflowInput): boolean {
  if (
    !Number.isFinite(contentBottom) ||
    !Number.isFinite(viewportHeight) ||
    viewportHeight <= 0
  ) {
    return false;
  }

  const safeEpsilon = Number.isFinite(epsilon) ? Math.max(0, epsilon) : 2;
  const safeInset = Number.isFinite(bottomInset) ? Math.max(0, bottomInset) : 0;

  if (contentBottom <= viewportHeight - safeInset + safeEpsilon) {
    return false;
  }

  if (
    typeof scrollY === 'number' &&
    typeof scrollHeight === 'number' &&
    Number.isFinite(scrollY) &&
    Number.isFinite(scrollHeight) &&
    scrollY + viewportHeight >= scrollHeight - safeEpsilon
  ) {
    return false;
  }

  return true;
}
