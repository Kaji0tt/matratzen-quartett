import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

/** The frame of all account dialogs. They open above Home and lead back there. */
export function AuthDialog({ title, description, error, children }: {
  title: string
  description: string
  error?: string | null
  children: ReactNode
}) {
  const navigate = useNavigate()
  return (
    <Dialog open onOpenChange={(open) => { if (!open) navigate('/', { replace: true }) }}>
      <DialogContent
        className="auth-dialog"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          window.requestAnimationFrame(() => {
            if (window.location.pathname === '/') document.getElementById('account-menu-trigger')?.focus()
          })
        }}
      >
        <header className="auth-dialog__header">
          <span className="home-brush-label auth-dialog__badge">DEIN ACCOUNT</span>
          <DialogTitle className="auth-dialog__title">{title}</DialogTitle>
          <DialogDescription className="auth-dialog__description">{description}</DialogDescription>
        </header>
        <div className="auth-dialog__body">
          {error && <p role="alert" className="auth-dialog__error">{error}</p>}
          {children}
        </div>
      </DialogContent>
    </Dialog>
  )
}
