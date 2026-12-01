'use client';
import { createContext, useCallback, useContext, useState } from 'react';
import * as Toast from '@radix-ui/react-toast';
const NotificationContext = createContext<(message: string) => void>(() => {});
export const useNotify = () => useContext(NotificationContext);
export function Notifications({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(false);
  const announce = useCallback((value: string) => {
    setMessage(value);
    setOpen(true);
  }, []);
  return (
    <NotificationContext.Provider value={announce}>
      <Toast.Provider duration={6000} swipeDirection="right">
        {children}
        <Toast.Root className="toast" open={open} onOpenChange={setOpen}>
          <Toast.Description>{message}</Toast.Description>
          <Toast.Close className="icon-button" aria-label="Dismiss notification">
            ×
          </Toast.Close>
        </Toast.Root>
        <Toast.Viewport className="toast-viewport" />
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {message}
        </div>
      </Toast.Provider>
    </NotificationContext.Provider>
  );
}
