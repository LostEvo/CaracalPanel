import { useTranslations } from "next-intl";
import type { ActionState } from "@/lib/action-state";
import { Notice } from "@/components/ui/notice";

/**
 * Gesamtmeldung einer Action über bzw. unter dem Formular. Hat eine Action nur Feldfehler gemeldet, weist
 * ein allgemeiner Hinweis auf die rot markierten Felder hin.
 */
export function FormStatus<T>({ state, className }: { state: ActionState<T>; className?: string }) {
  const t = useTranslations("common");
  const onlyFields =
    state.status === "error" && !state.message && Object.keys(state.fieldErrors ?? {}).length > 0;
  if (state.status === "idle" || (!state.message && !onlyFields)) {
    return null;
  }
  return (
    <Notice
      tone={state.status === "success" ? "positive" : "negative"}
      title={state.message ?? t("checkFields")}
      className={className}
    />
  );
}

export function fieldError<T>(state: ActionState<T>, field: string): string | undefined {
  return state.status === "error" ? state.fieldErrors?.[field] : undefined;
}
