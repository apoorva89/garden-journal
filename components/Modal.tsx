'use client'

import { useLayoutEffect, useRef } from 'react'
import type { ComponentPropsWithoutRef, RefObject } from 'react'

function useScrollLock(panel: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = document.documentElement
    const { overflowY } = root.style
    const { scrollX, scrollY } = window
    // Native backdrop gestures can target the dialog itself. Lock the root
    // as well as blocking touches that start outside the scrollable panel.
    root.style.overflowY = 'hidden'
    function prevent(event: TouchEvent) {
      if (!panel.current?.contains(event.target as Node)) event.preventDefault()
    }
    document.addEventListener('touchmove', prevent, { passive: false })
    return () => {
      document.removeEventListener('touchmove', prevent)
      root.style.overflowY = overflowY
      window.scrollTo(scrollX, scrollY)
    }
  }, [panel])
}

type Props =
  | ({ sheet?: false } & ComponentPropsWithoutRef<'dialog'>)
  | ({ sheet: true; backdrop: string; onDismiss: () => void } & ComponentPropsWithoutRef<'div'>)

export default function Modal(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sheetPanel = useRef<HTMLDivElement>(null)
  useScrollLock(props.sheet ? sheetPanel : dialog)

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [props.sheet])

  if (props.sheet) {
    const { sheet, backdrop, onDismiss, ...panel } = props
    return (
      <>
        <div className={`fixed inset-0 ${backdrop}`} onClick={onDismiss} />
        <div {...panel} role="dialog" aria-modal={sheet} ref={sheetPanel} />
      </>
    )
  }
  const { className, ...attributes } = props
  return <dialog {...attributes} ref={dialog} className={`overflow-y-auto overscroll-y-contain ${className ?? ''}`} />
}
