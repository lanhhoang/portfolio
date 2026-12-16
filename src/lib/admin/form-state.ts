/** What a page needs from the result of a form action it just ran. */
export interface FormErrors {
  errors: Record<string, string>;
  values: Record<string, string>;
}

type Outcome = { data?: unknown; error?: { code?: string; message: string } } | undefined | null;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

/** The failure to re-render, or null when the action did not run or succeeded. */
export function formErrors(result: Outcome): FormErrors | null {
  if (!result) return null;
  if (result.error) {
    const message =
      result.error.code === "UNAUTHORIZED"
        ? "Your session ended. Sign in again."
        : result.error.code === "CONTENT_TOO_LARGE"
          ? "The upload is too large (images 5 MB, PDFs 10 MB)."
          : "Something went wrong. Try again.";
    return { errors: { form: message }, values: {} };
  }
  const data = asRecord(result.data);
  if (data && data.ok === false) {
    return data as unknown as FormErrors;
  }
  return null;
}

export function wasOk(result: Outcome): boolean {
  return asRecord(result?.data)?.ok === true;
}

/** `data.id` of a successful create action. */
export function createdId(result: Outcome): number | null {
  const id = asRecord(asRecord(asRecord(result?.data)?.data))?.id;
  return typeof id === "number" ? id : null;
}

/** `?_action=name` plus extra query parameters, for `<form action>` that must keep the locale tab. */
export function actionUrl(
  action: { toString(): string },
  query: Record<string, string | undefined> = {},
): string {
  const extra = new URLSearchParams(
    Object.entries(query).filter((e): e is [string, string] => e[1] !== undefined),
  ).toString();
  return extra ? `${action}&${extra}` : `${action}`;
}

/** Where to go after a successful save: this page without `_action`, plus `saved=1`. */
export function afterSave(url: URL, overrides: Record<string, string> = {}): string {
  const params = new URLSearchParams(url.search);
  params.delete("_action");
  params.delete("saved");
  for (const [key, value] of Object.entries(overrides)) params.set(key, value);
  params.set("saved", "1");
  return `${url.pathname}?${params}`;
}
