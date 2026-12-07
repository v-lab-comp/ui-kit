import { useEffect, useLayoutEffect, type RefObject } from 'react'

// На сервере useLayoutEffect не выполняется (React 18 ещё и предупреждает) — там хватает useEffect
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Атрибуты, которыми компоненты помечают активный элемент: смена любого — пересчёт. */
const ACTIVITY_ATTRIBUTES = ['data-active', 'aria-selected', 'aria-current']

export interface UseActiveIndicatorOptions {
  /** Контейнер, внутри которого ищется активный элемент (за ним следит MutationObserver). */
  containerRef: RefObject<HTMLElement | null>
  /** Элемент-индикатор: получает CSS-переменные геометрии и data-атрибуты состояния. */
  indicatorRef: RefObject<HTMLElement | null>
  /** CSS-селектор активного элемента внутри контейнера: `[role="tab"][aria-selected="true"]`. */
  activeSelector: string
}

type Geometry = { x: number; y: number; w: number; h: number }

const sameGeometry = (a: Geometry | null, b: Geometry) =>
  a !== null && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

/** Геометрия элемента относительно блока, от которого отсчитывается absolute-индикатор. */
const measure = (target: HTMLElement, indicator: HTMLElement): Geometry => {
  const rect = target.getBoundingClientRect()
  const origin = indicator.offsetParent
  if (!(origin instanceof HTMLElement)) {
    return { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
  }
  const base = origin.getBoundingClientRect()
  // Отсчёт — от padding-box; прокрутка учитывается, поэтому индикатор едет вместе с содержимым
  return {
    x: rect.left - base.left - origin.clientLeft + origin.scrollLeft,
    y: rect.top - base.top - origin.clientTop + origin.scrollTop,
    w: rect.width,
    h: rect.height,
  }
}

/**
 * Общий индикатор активного элемента (полоска, подчёркивание), который скин может плавно
 * перевозить между элементами. Хук находит активный элемент и пишет его геометрию на
 * индикатор — без setState и перерендера:
 *
 * - `--vl-indicator-x` / `-y` / `-w` / `-h` — позиция и размер относительно `offsetParent`
 *   индикатора (с учётом прокрутки);
 * - `data-ready` — геометрия записана хотя бы раз;
 * - `data-hidden` — активного элемента нет (или он не отрисован);
 * - `data-instant` — на один кадр: первая расстановка, возврат из `data-hidden` или смена
 *   раскладки (ResizeObserver). Скин по нему отключает transition, чтобы индикатор не
 *   «приезжал» из угла при монтировании и не догонял пункт при сворачивании колонки.
 *
 * Пересчёт: монтирование, MutationObserver контейнера (дети и атрибуты активности),
 * ResizeObserver контейнера и активного элемента (если API есть), загрузка шрифтов.
 * Сам хук стилей не задаёт — вид, transition и reduced-motion определяет скин.
 */
export function useActiveIndicator({
  containerRef,
  indicatorRef,
  activeSelector,
}: UseActiveIndicatorOptions): void {
  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current
    const indicator = indicatorRef.current
    if (!container || !indicator) return

    let last: Geometry | null = null
    let hidden = true
    let observedActive: HTMLElement | null = null
    let frame = 0
    let disposed = false

    const setInstant = () => {
      indicator.setAttribute('data-instant', '')
      // Фиксируем стиль с transition: none сейчас — иначе снятие атрибута в том же кадре
      // запустило бы переход от прежних значений
      void indicator.getBoundingClientRect()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => indicator.removeAttribute('data-instant'))
    }

    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            // Начальное уведомление о только что наблюдаемом элементе совпадает с уже
            // записанной геометрией — тогда ничего не делаем; иначе раскладка сменилась
            update(true)
          })

    const observeActive = (active: HTMLElement | null) => {
      if (active === observedActive || !resizeObserver) return
      if (observedActive) resizeObserver.unobserve(observedActive)
      if (active) resizeObserver.observe(active)
      observedActive = active
    }

    function update(fromResize = false) {
      if (disposed) return
      const active = container!.querySelector<HTMLElement>(activeSelector)
      observeActive(active)

      if (!active || active.getClientRects().length === 0) {
        if (!hidden) indicator!.setAttribute('data-hidden', '')
        hidden = true
        return
      }

      const next = measure(active, indicator!)
      const wasHidden = hidden
      if (!wasHidden && sameGeometry(last, next)) return

      if (wasHidden || fromResize) setInstant()
      indicator!.style.setProperty('--vl-indicator-x', `${next.x}px`)
      indicator!.style.setProperty('--vl-indicator-y', `${next.y}px`)
      indicator!.style.setProperty('--vl-indicator-w', `${next.w}px`)
      indicator!.style.setProperty('--vl-indicator-h', `${next.h}px`)
      indicator!.removeAttribute('data-hidden')
      indicator!.setAttribute('data-ready', '')
      last = next
      hidden = false
    }

    // Первая расстановка: data-hidden до тех пор, пока активный элемент не найден
    indicator.setAttribute('data-hidden', '')
    update()

    const mutationObserver = new MutationObserver(() => update())
    mutationObserver.observe(container, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ACTIVITY_ATTRIBUTES,
    })
    resizeObserver?.observe(container)

    // Шрифт догрузился — ширина вкладок меняется без смены размера контейнера
    document.fonts?.ready.then(() => update(true)).catch(() => {})

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      mutationObserver.disconnect()
      resizeObserver?.disconnect()
    }
  }, [containerRef, indicatorRef, activeSelector])
}
