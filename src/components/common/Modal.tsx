import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function Modal({ label, onDismiss, children, className = '' }: {
  label: string;
  onDismiss: () => void;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const root = document.getElementById('root');
    const overflow = root?.style.overflowY;
    if (root) root.style.overflowY = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      if (root) root.style.overflowY = overflow ?? '';
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`fixed inset-0 m-0 h-full max-h-none w-full max-w-none items-end justify-center bg-transparent text-inherit backdrop:bg-black/45 backdrop:backdrop-blur-sm open:flex sm:items-center print:hidden ${className}`}
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onDismiss(); }}
    >
      {children}
    </dialog>
  );
}
