import { useSyncExternalStore } from 'react'

// Upright phones get the bottom menu. Tablets, computers and phones held sideways get the sidebar.
const WIDE = matchMedia('(min-width: 768px), (orientation: landscape) and (max-height: 500px)')

export function useIsMobile() {
  return useSyncExternalStore((fn) => {
    WIDE.addEventListener('change', fn)
    return () => WIDE.removeEventListener('change', fn)
  }, () => !WIDE.matches)
}
