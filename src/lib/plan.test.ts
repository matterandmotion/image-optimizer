import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, longSideWidth, planVariants, planWidths, ROLE_WIDTHS } from './plan'

describe('planWidths', () => {
  const content = ROLE_WIDTHS.content // 400, 800, 1200, 1600

  it('keeps every width for large sources', () => {
    expect(planWidths(6000, content)).toEqual([400, 800, 1200, 1600])
  })

  it('never upscales', () => {
    expect(planWidths(1000, content)).toEqual([400, 800, 1000])
    expect(planWidths(300, content)).toEqual([300])
  })

  it('skips the source width when it is close to a kept width', () => {
    expect(planWidths(1300, content)).toEqual([400, 800, 1200]) // 1300 is within 15% of 1200
    expect(planWidths(1600, content)).toEqual([400, 800, 1200, 1600])
  })

  it('sorts and de-duplicates', () => {
    expect(planWidths(5000, [800, 400, 800])).toEqual([400, 800])
  })
})

describe('longSideWidth', () => {
  it('is the limit for landscape and square sources', () => {
    expect(longSideWidth({ width: 6000, height: 4000 }, 2560)).toBe(2560)
    expect(longSideWidth({ width: 3000, height: 3000 }, 2560)).toBe(2560)
  })

  it('is the width at which a tall source is the limit high, never over it', () => {
    expect(longSideWidth({ width: 3024, height: 4032 }, 2560)).toBe(1920) // 1920 × 2560
    expect(longSideWidth({ width: 4000, height: 6000 }, 2560)).toBe(1706) // 1706 × 2559
    expect(longSideWidth({ width: 1000, height: 1_000_000 }, 2560)).toBe(2)
    expect(longSideWidth({ width: 10, height: 1_000_000 }, 2560)).toBe(1)
  })
})

describe('planVariants', () => {
  const photo = { width: 4000, height: 3000, hasAlpha: false }
  const responsive = { ...DEFAULT_SETTINGS, mode: 'responsive' } as const

  it('responsive photo: AVIF + JPEG at each width', () => {
    const v = planVariants(photo, responsive)
    expect(v.map((x) => `${x.width} ${x.format}`)).toEqual([
      '400 avif',
      '400 jpeg',
      '800 avif',
      '800 jpeg',
      '1200 avif',
      '1200 jpeg',
      '1600 avif',
      '1600 jpeg',
    ])
  })

  it('transparent photo falls back to WebP instead of JPEG', () => {
    const v = planVariants(
      { width: 1000, height: 750, hasAlpha: true },
      { ...responsive, role: 'card' },
    )
    expect(v.map((x) => x.format)).toEqual(['avif', 'webp', 'avif', 'webp'])
  })

  it('graphics: lossless WebP + PNG', () => {
    const v = planVariants(
      { width: 2400, height: 1600, hasAlpha: true },
      { ...responsive, role: 'graphic' },
    )
    expect(v).toEqual([
      { width: 800, format: 'webp', quality: 100, lossless: true },
      { width: 800, format: 'png', quality: 100 },
      { width: 1600, format: 'webp', quality: 100, lossless: true },
      { width: 1600, format: 'png', quality: 100 },
    ])
  })

  it('master (the default): one high-quality JPEG capped at the master width', () => {
    expect(planVariants(photo, DEFAULT_SETTINGS)).toEqual([
      { width: 2560, format: 'jpeg', quality: 90 },
    ])
    expect(
      planVariants({ width: 1800, height: 1200, hasAlpha: false }, DEFAULT_SETTINGS)[0].width,
    ).toBe(1800)
  })

  it('master: PNG for transparency', () => {
    expect(planVariants({ width: 900, height: 600, hasAlpha: true }, DEFAULT_SETTINGS)).toEqual([
      { width: 900, format: 'png', quality: 100 },
    ])
  })

  describe('tall photos', () => {
    const portrait = { width: 4000, height: 6000, hasAlpha: false }
    const phone = { width: 3024, height: 4032, hasAlpha: false }
    const widths = (v: { width: number }[]) => [...new Set(v.map((x) => x.width))]

    it('master: limited on the longest side', () => {
      expect(planVariants(phone, DEFAULT_SETTINGS)).toEqual([
        { width: 1920, format: 'jpeg', quality: 90 },
      ])
      expect(planVariants(portrait, { ...DEFAULT_SETTINGS, masterWidth: 3840 })[0].width).toBe(2560)
      // Already within the limit: kept as it is.
      expect(
        planVariants({ width: 1200, height: 1800, hasAlpha: false }, DEFAULT_SETTINGS)[0].width,
      ).toBe(1200)
    })

    it('master: a transparent photo is limited the same way, as PNG', () => {
      expect(planVariants({ ...portrait, hasAlpha: true }, DEFAULT_SETTINGS)).toEqual([
        { width: 1706, format: 'png', quality: 100 },
      ])
    })

    it('master: graphics keep the width limit, so tall screenshots stay readable', () => {
      const graphic = { ...DEFAULT_SETTINGS, role: 'graphic' } as const
      expect(planVariants({ width: 1200, height: 6000, hasAlpha: false }, graphic)[0].width).toBe(
        1200,
      )
      expect(planVariants({ width: 3000, height: 9000, hasAlpha: false }, graphic)[0].width).toBe(
        2560,
      )
    })

    it('hero: widths stop where the height reaches 2560, adding that width', () => {
      const hero = { ...responsive, role: 'hero' } as const
      expect(widths(planVariants(portrait, hero))).toEqual([640, 960, 1280, 1706])
      expect(widths(planVariants(phone, hero))).toEqual([640, 960, 1280, 1920])
      expect(widths(planVariants({ width: 6000, height: 4000, hasAlpha: false }, hero))).toEqual(
        ROLE_WIDTHS.hero,
      )
    })

    it('content, card and graphic: limited by width as before', () => {
      for (const role of ['content', 'card', 'graphic'] as const)
        expect(widths(planVariants(portrait, { ...responsive, role }))).toEqual(ROLE_WIDTHS[role])
    })
  })
})
