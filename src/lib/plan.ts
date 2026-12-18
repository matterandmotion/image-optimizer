import type { VariantSpec } from '../engine/types'

/** What the image is for. Each role sets widths and formats. */
export type Role = 'hero' | 'content' | 'card' | 'graphic'

/**
 * `responsive`: several widths and formats plus markup, for hand-built sites.
 * `master`: one right-sized, high-quality file for a CMS or site builder that makes its own renditions.
 */
export type Mode = 'responsive' | 'master'

export type QualityLevel = 'small' | 'balanced' | 'high'

export interface PlanSettings {
  mode: Mode
  role: Role
  quality: QualityLevel
  /**
   * Size limit for `master` mode: the longest side of a photo, the width of a graphic.
   * (Named for the width it limited first; it stays so saved settings keep working.)
   */
  masterWidth: number
}

export const DEFAULT_SETTINGS: PlanSettings = {
  mode: 'master',
  role: 'content',
  quality: 'balanced',
  masterWidth: 2560,
}

export const ROLE_WIDTHS: Record<Role, readonly number[]> = {
  hero: [640, 960, 1280, 1920, 2560],
  content: [400, 800, 1200, 1600],
  card: [400, 800],
  graphic: [800, 1600],
}

/** Encoder quality per level. Will be replaced by perceptual auto-quality in v0.2. */
export const QUALITY: Record<QualityLevel, { jpeg: number; webp: number; avif: number }> = {
  small: { jpeg: 70, webp: 70, avif: 45 },
  balanced: { jpeg: 80, webp: 80, avif: 58 },
  high: { jpeg: 88, webp: 88, avif: 70 },
}

/** Deliberately high: CMSs re-encode their renditions, so the master needs headroom. */
export const MASTER_QUALITY = { jpeg: 90 }

/**
 * The width at which a photo's longest side is `limit`, or `limit` for a landscape or square one.
 * A page has to fit a tall photo within the screen's height, so it's usually shown much narrower
 * than a wide one: limiting its width alone would make sizes that are never used.
 */
export function longSideWidth(source: { width: number; height: number }, limit: number): number {
  if (source.height <= source.width) return limit
  // Rounded down, so the height never goes over the limit. The epsilon absorbs float error.
  return Math.max(1, Math.floor((limit * source.width) / source.height + 1e-9))
}

/**
 * Widths to produce for a source, never upscaling. If the source falls between two widths,
 * its own width is added, unless it is within 15% of the largest kept width.
 */
export function planWidths(sourceWidth: number, widths: readonly number[]): number[] {
  const sorted = [...new Set(widths)].sort((a, b) => a - b)
  const kept = sorted.filter((w) => w <= sourceWidth)
  if (kept.length === 0) return [sourceWidth]
  const top = kept[kept.length - 1]
  const largest = sorted[sorted.length - 1]
  if (sourceWidth < largest && (sourceWidth - top) / sourceWidth > 0.15) kept.push(sourceWidth)
  return kept
}

/**
 * The files to make for a source. Photos in a CMS master or a hero set are limited on their
 * longest side ({@link longSideWidth}). Content and card photos sit in columns and grids, where the
 * column sets the width, and graphics need their width to keep text readable, so those are
 * limited by width alone.
 */
export function planVariants(
  source: { width: number; height: number; hasAlpha: boolean },
  s: PlanSettings,
): VariantSpec[] {
  if (s.mode === 'master') {
    const limit = s.role === 'graphic' ? s.masterWidth : longSideWidth(source, s.masterWidth)
    const width = Math.min(source.width, limit)
    // PNG keeps transparency and every CMS accepts it; photos go to high-quality JPEG.
    return source.hasAlpha || s.role === 'graphic'
      ? [{ width, format: 'png', quality: 100 }]
      : [{ width, format: 'jpeg', quality: MASTER_QUALITY.jpeg }]
  }

  const q = QUALITY[s.quality]
  const widths = ROLE_WIDTHS[s.role]
  const largest = s.role === 'hero' ? longSideWidth(source, Math.max(...widths)) : Infinity
  return planWidths(Math.min(source.width, largest), widths).flatMap((width): VariantSpec[] => {
    if (s.role === 'graphic')
      return [
        { width, format: 'webp', quality: 100, lossless: true },
        { width, format: 'png', quality: 100 },
      ]
    // JPEG can't hold transparency, so transparent photos fall back to WebP.
    return [
      { width, format: 'avif', quality: q.avif },
      source.hasAlpha
        ? { width, format: 'webp', quality: q.webp }
        : { width, format: 'jpeg', quality: q.jpeg },
    ]
  })
}
