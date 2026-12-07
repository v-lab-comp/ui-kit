import { defineContract } from '../contract'

export const tabsContract = defineContract({
  name: 'tabs',
  attributes: {},
  /** active — на части `tab` */
  states: ['active'],
  /**
   * indicator — общий индикатор активной вкладки внутри `list` (`useActiveIndicator`):
   * CSS-переменные `--vl-indicator-x|y|w|h`, атрибуты data-ready / data-hidden / data-instant.
   */
  parts: ['list', 'tab', 'separator', 'indicator'],
})
