import { validateVariableValue } from "@gsp/shared";

/**
 * Vorbelegung beim Wechsel auf ein anderes Egg: Variablen mit gleichem Umgebungsnamen behalten ihren Wert,
 * wenn er die Regeln des neuen Eggs erfüllt; alle anderen bekommen den Standardwert des neuen Eggs.
 */
export function carryOverVariables(
  current: readonly { envName: string; value: string }[],
  target: readonly { envName: string; defaultValue: string; rules: string }[],
): Record<string, string> {
  const values = new Map(current.map((variable) => [variable.envName, variable.value]));
  return Object.fromEntries(
    target.map((variable) => {
      const kept = values.get(variable.envName);
      const usable = kept !== undefined && validateVariableValue(kept, variable.rules) === null;
      return [variable.envName, usable ? kept : variable.defaultValue];
    }),
  );
}
