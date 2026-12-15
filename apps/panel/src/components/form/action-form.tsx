"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type Ref,
} from "react";

const PendingContext = createContext(false);

/** true, solange die Action des umgebenden <ActionForm> läuft. */
export function useActionPending(): boolean {
  return useContext(PendingContext);
}

/**
 * Formular für Actions aus useActionState. Anders als `<form action>` setzt React die Felder danach nicht zurück,
 * sodass Eingaben bei Validierungsfehlern erhalten bleiben. Zurücksetzen nach Erfolg erledigt die jeweilige Komponente.
 *
 * Fehlende Pflichtfelder: Verhindert der Browser das Absenden, bekommt das Formular `data-attempted` und alle
 * ungültigen Felder werden rot markiert (globals.css). Meldet die Action Feldfehler, scrollt es zum ersten.
 */
export function ActionForm({
  action,
  children,
  ref,
  ...props
}: Omit<ComponentProps<"form">, "action" | "onSubmit"> & { action: (formData: FormData) => void }) {
  const [pending, startTransition] = useTransition();
  const [attempted, setAttempted] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const wasPending = useRef(false);

  useEffect(() => {
    if (pending) {
      wasPending.current = true;
      return;
    }
    if (!wasPending.current) {
      return;
    }
    wasPending.current = false;
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (first) {
      first.scrollIntoView({ block: "center", behavior: "smooth" });
      first.focus({ preventScroll: true });
    }
  }, [pending]);

  return (
    <PendingContext value={pending}>
      <form
        {...props}
        ref={(node) => {
          formRef.current = node;
          assignRef(ref, node);
        }}
        data-attempted={attempted ? "" : undefined}
        onInvalidCapture={() => {
          setAttempted(true);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null;
          const formData = new FormData(event.currentTarget, submitter);
          startTransition(() => {
            action(formData);
          });
        }}
      >
        {children}
      </form>
    </PendingContext>
  );
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") {
    ref(value);
  } else if (ref) {
    ref.current = value;
  }
}
