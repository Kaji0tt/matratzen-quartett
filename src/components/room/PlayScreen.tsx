import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** Below this size text becomes hard to read; then the content may be swiped instead. */
const MIN_FIT = 0.62

/**
 * Frame of all play screens: exactly as high as the visible viewport, so nothing scrolls and
 * the layout follows the browser's address bar (dvh). Flexible parts grow and shrink in CSS;
 * only what still does not fit is scaled down as a whole.
 */
export function PlayScreen({ className = '', shellClassName = '', children }: {
  className?: string
  shellClassName?: string
  children: ReactNode
}) {
  const screenRef = useRef<HTMLDivElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const screen = screenRef.current
    const shell = shellRef.current
    if (!screen || !shell) return

    const resize = () => {
      shell.removeAttribute('style')
      shell.classList.remove('play-shell--swipe')
      const width = shell.offsetWidth
      const apply = (fit: number) => {
        shell.style.maxWidth = 'none'
        shell.style.width = `${width / fit}px`
        shell.style.height = `${screen.clientHeight / fit}px`
        shell.style.marginLeft = `${(screen.clientWidth - width) / 2}px`
        shell.style.transform = `scale(${fit})`
      }
      const fits = () => shell.scrollHeight <= shell.clientHeight + 1
      if (fits()) return
      apply(MIN_FIT)
      if (!fits()) {
        shell.classList.add('play-shell--swipe')
        return
      }
      let low = MIN_FIT
      let high = 1
      for (let step = 0; step < 6; step += 1) {
        const middle = (low + high) / 2
        apply(middle)
        if (fits()) low = middle
        else high = middle
      }
      apply(low)
    }

    const sizes = new ResizeObserver(resize)
    const watch = () => {
      sizes.disconnect()
      sizes.observe(screen)
      for (const child of shell.children) sizes.observe(child)
    }
    const parts = new MutationObserver(() => { watch(); resize() })
    parts.observe(shell, { childList: true })
    watch()
    resize()
    return () => {
      sizes.disconnect()
      parts.disconnect()
    }
  }, [])

  return (
    <div ref={screenRef} className={`play-screen ${className}`.trim()}>
      <div ref={shellRef} className={`play-shell ${shellClassName}`.trim()}>{children}</div>
    </div>
  )
}
