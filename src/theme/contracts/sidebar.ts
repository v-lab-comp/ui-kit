import { defineContract } from '../contract'

/**
 * Корень рендерит data-collapsed="true" | "false" (исторически), поэтому вне states.
 * Часть indicator — общий индикатор активного пункта внутри `SidebarContent` (`useActiveIndicator`):
 * CSS-переменные `--vl-indicator-x|y|w|h`, атрибуты data-ready / data-hidden / data-instant.
 */
export const sidebarContract = defineContract({
  name: 'sidebar',
  attributes: {},
  parts: ['indicator'],
})

export const sidebarContentContract = defineContract({
  name: 'sidebar-content',
  attributes: {},
})

export const sidebarSectionContract = defineContract({
  name: 'sidebar-section',
  attributes: {},
  parts: ['label', 'items'],
})

/** Часть icon получает data-collapsed. */
export const sidebarTriggerContract = defineContract({
  name: 'sidebar-trigger',
  attributes: {},
  parts: ['icon'],
})

export const sidebarLayoutContract = defineContract({
  name: 'sidebar-layout',
  attributes: {},
})

export const sidebarMainContract = defineContract({
  name: 'sidebar-main',
  attributes: {},
  states: ['collapsed'],
})
