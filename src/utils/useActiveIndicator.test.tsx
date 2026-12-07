import { useRef, useState } from 'react'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useActiveIndicator } from './useActiveIndicator'

type Rect = { x: number; y: number; w: number; h: number }

// jsdom без раскладки: геометрию элемента задаём через data-rect="x,y,w,h"
const parseRect = (el: Element): Rect | null => {
  const raw = el.getAttribute('data-rect')
  if (!raw) return null
  const [x, y, w, h] = raw.split(',').map(Number)
  return { x, y, w, h }
}

const toDomRect = ({ x, y, w, h }: Rect) =>
  ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h }) as DOMRect

let frames: FrameRequestCallback[] = []
const flushFrames = () => {
  const pending = frames
  frames = []
  act(() => pending.forEach((cb) => cb(0)))
}

beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    return toDomRect(parseRect(this) ?? { x: 0, y: 0, w: 0, h: 0 })
  })
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (
    this: HTMLElement
  ) {
    return (parseRect(this) ? [toDomRect(parseRect(this)!)] : []) as unknown as DOMRectList
  })
  // Индикатор отсчитывается от контейнера (в скине он position: relative)
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return this.parentElement
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const ITEMS: Record<string, string> = { a: '10,20,100,40', b: '10,64,100,40', c: '10,108,120,40' }

function Harness({ initial }: { initial: string | null }) {
  const [active, setActive] = useState<string | null>(initial)
  const containerRef = useRef<HTMLDivElement>(null)
  const indicatorRef = useRef<HTMLSpanElement>(null)
  useActiveIndicator({ containerRef, indicatorRef, activeSelector: '[data-active]' })
  return (
    <>
      <div ref={containerRef} data-rect="0,0,200,400">
        {Object.entries(ITEMS).map(([id, rect]) => (
          <button
            key={id}
            type="button"
            data-rect={rect}
            data-active={active === id || undefined}
            onClick={() => setActive(id)}
          >
            {id}
          </button>
        ))}
        <span ref={indicatorRef} data-testid="indicator" aria-hidden="true" />
      </div>
      <button type="button" onClick={() => setActive(null)}>
        none
      </button>
    </>
  )
}

const indicator = () => screen.getByTestId('indicator')
const vars = () => {
  const style = indicator().style
  return ['x', 'y', 'w', 'h'].map((k) => style.getPropertyValue(`--vl-indicator-${k}`))
}

describe('useActiveIndicator', () => {
  it('ставит индикатор на активный элемент при монтировании без анимации', () => {
    render(<Harness initial="a" />)
    expect(vars()).toEqual(['10px', '20px', '100px', '40px'])
    expect(indicator()).toHaveAttribute('data-ready')
    expect(indicator()).not.toHaveAttribute('data-hidden')
    expect(indicator()).toHaveAttribute('data-instant')
    flushFrames()
    expect(indicator()).not.toHaveAttribute('data-instant')
  })

  it('при смене активного элемента переносит геометрию — с анимацией (без data-instant)', async () => {
    render(<Harness initial="a" />)
    flushFrames()
    await act(async () => screen.getByRole('button', { name: 'c' }).click())
    expect(vars()).toEqual(['10px', '108px', '120px', '40px'])
    expect(indicator()).not.toHaveAttribute('data-instant')
  })

  it('без активного элемента — data-hidden; возврат — снова без анимации', async () => {
    render(<Harness initial={null} />)
    expect(indicator()).toHaveAttribute('data-hidden')
    expect(indicator()).not.toHaveAttribute('data-ready')

    await act(async () => screen.getByRole('button', { name: 'b' }).click())
    expect(indicator()).not.toHaveAttribute('data-hidden')
    expect(indicator()).toHaveAttribute('data-instant')
    expect(vars()).toEqual(['10px', '64px', '100px', '40px'])
    flushFrames()

    await act(async () => screen.getByRole('button', { name: 'none' }).click())
    expect(indicator()).toHaveAttribute('data-hidden')
    // Последняя позиция сохраняется — скин просто гасит индикатор
    expect(vars()).toEqual(['10px', '64px', '100px', '40px'])

    await act(async () => screen.getByRole('button', { name: 'a' }).click())
    expect(indicator()).not.toHaveAttribute('data-hidden')
    expect(indicator()).toHaveAttribute('data-instant')
  })

  it('учитывает прокрутку контейнера', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockReturnValue(30)
    render(<Harness initial="b" />)
    expect(vars()[1]).toBe('94px')
  })

  it('смена раскладки (ResizeObserver) переставляет индикатор без анимации; observers снимаются', () => {
    const callbacks: ResizeObserverCallback[] = []
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          callbacks.push(cb)
        }
        observe() {}
        unobserve() {}
        disconnect = disconnect
      }
    )
    const { unmount } = render(<Harness initial="a" />)
    flushFrames()
    expect(indicator()).not.toHaveAttribute('data-instant')

    // Та же геометрия (начальное уведомление) — ничего не меняется
    act(() => callbacks[0]([], {} as ResizeObserver))
    expect(indicator()).not.toHaveAttribute('data-instant')

    // Пункт сместился (например, свернули колонку) — переставляем сразу
    screen.getByRole('button', { name: 'a' }).setAttribute('data-rect', '20,20,40,40')
    act(() => callbacks[0]([], {} as ResizeObserver))
    expect(vars()).toEqual(['20px', '20px', '40px', '40px'])
    expect(indicator()).toHaveAttribute('data-instant')

    unmount()
    expect(disconnect).toHaveBeenCalled()
  })
})
