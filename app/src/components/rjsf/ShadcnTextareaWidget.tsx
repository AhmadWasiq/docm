import { WidgetProps } from "@rjsf/utils";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

export function ShadcnTextareaWidget(props: WidgetProps) {
  const { id, label, placeholder, value, required, disabled, readonly, onChange, onBlur, onFocus, rawErrors } = props;

  const _onChange = ({ target: { value } }: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(value === "" ? undefined : value);
  };
  const _onBlur = ({ target: { value } }: React.FocusEvent<HTMLTextAreaElement>) => {
    onBlur(id, value);
  };
  const _onFocus = ({ target: { value } }: React.FocusEvent<HTMLTextAreaElement>) => {
    onFocus(id, value);
  };

  // RJSF passes rows option in ui:options
  const rows = props.options?.rows as number | undefined; 

  return (
    <Textarea
      id={id}
      placeholder={placeholder}
      value={value ?? ""}
      required={required}
      disabled={disabled}
      readOnly={readonly}
      rows={rows}
      onChange={_onChange}
      onBlur={_onBlur}
      onFocus={_onFocus}
      aria-describedby={rawErrors?.length ? `${id}-errors` : undefined}
    />
  );
} 