"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/form/action-form";
import { Field, fieldAria } from "@/components/form/field";
import { FormStatus, fieldError } from "@/components/form/form-status";
import { SubmitButton } from "@/components/form/submit-button";
import { VariableFields, type VariableFieldValue } from "@/components/servers/variable-fields";
import { buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { idleState } from "@/lib/action-state";
import { changeEggAction } from "../../actions";
import { ImageField } from "../../image-field";
import { FormSection } from "../../server-fields";

/** Vorschau des Wechsels: Image, Startbefehl und Variablen des neuen Eggs, vorbelegt aus dem Server. */
export function EggChangeForm({
  id,
  eggId,
  from,
  to,
  startup,
  image,
  images,
  variables,
}: {
  id: string;
  eggId: string;
  from: string;
  to: string;
  startup: string;
  image: string;
  images: { label: string; image: string }[];
  variables: VariableFieldValue[];
}) {
  const t = useTranslations("admin.servers.form");
  const te = useTranslations("admin.servers.egg");
  const [state, action] = useActionState(changeEggAction, idleState);
  const err = (name: string) => fieldError(state, name);
  return (
    <ActionForm action={action} className="grid gap-5">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="eggId" value={eggId} />
      <FormStatus state={state} />
      <FormSection title={te("changeTitle", { from, to })} description={te("changeDescription")}>
        <ImageField images={images} value={image} error={err("image")} />
        <Field
          name="startup"
          label={t("startup")}
          hint={t("startupHint")}
          error={err("startup")}
          className="sm:col-span-2"
        >
          <Textarea
            {...fieldAria("startup", err("startup"), true)}
            defaultValue={startup}
            maxLength={4096}
            rows={3}
            spellCheck={false}
            className="data"
            required
          />
        </Field>
      </FormSection>
      <FormSection title={t("variables")} description={t("variablesDescription")} columns={false}>
        {variables.length === 0 ? (
          <p className="text-sm text-fg-muted">{t("noVariables")}</p>
        ) : (
          <VariableFields variables={variables} errors={err} showRules />
        )}
      </FormSection>
      <div className="flex items-start gap-2">
        <Checkbox id="reinstall" name="reinstall" className="mt-0.5" />
        <div className="space-y-0.5">
          <Label htmlFor="reinstall">{te("reinstall")}</Label>
          <p className="text-xs text-fg-faint">{te("reinstallHint")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton>{te("submit")}</SubmitButton>
        <Link href={`/admin/servers/${id}/startup` as Route} className={buttonVariants({ variant: "ghost" })}>
          {te("cancel")}
        </Link>
      </div>
    </ActionForm>
  );
}
