import { useState, type ReactNode } from "react";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { DecisionModal, type DecisionModalProps } from "./DecisionModal";
import { checkReason, REASON_MAX } from "./reason";

type Props<T> = Omit<DecisionModalProps<T>, "check" | "run" | "onInvalid" | "children"> & {
  /** The API's field, its label and helper, and the API's own words when it's too short. */
  field: { name: string; label: string; helper?: ReactNode; tooShort: string };
  run: (text: string) => Promise<T>;
};

/** A decision that needs a few words: why (the person is told), or how Support checked who they are (it's recorded). */
export function ReasonModal<T>({ field, run, ...rest }: Props<T>) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  return (
    <DecisionModal
      {...rest}
      check={() => {
        const problem = checkReason(text, field.tooShort);
        setError(problem);
        return !problem;
      }}
      run={() => run(text.trim())}
      onInvalid={(err) => {
        const message = err.field(field.name);
        if (message) setError(message);
        return message !== undefined;
      }}
    >
      <TextAreaField
        label={field.label}
        helper={field.helper}
        rows={3}
        value={text}
        error={error}
        maxLength={REASON_MAX}
        onChange={(e) => {
          setText(e.target.value);
          setError(undefined);
        }}
      />
    </DecisionModal>
  );
}
