import { WidgetProps } from "@rjsf/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ShadcnTextWidget(props: WidgetProps) {
  const { id, label, placeholder, value, required, disabled, readonly, onChange, onBlur, onFocus, rawErrors } = props;

  const _onChange = ({ target: { value } }: React.ChangeEvent<HTMLInputElement>) => {
    onChange(value === "" ? undefined : value);
  };
  const _onBlur = ({ target: { value } }: React.FocusEvent<HTMLInputElement>) => {
    onBlur(id, value);
  };
  const _onFocus = ({ target: { value } }: React.FocusEvent<HTMLInputElement>) => {
    onFocus(id, value);
  };

  return (
    <Input
      id={id}
      placeholder={placeholder}
      value={value ?? ""}
      required={required}
      disabled={disabled}
      readOnly={readonly}
      onChange={_onChange}
      onBlur={_onBlur}
      onFocus={_onFocus}
      aria-describedby={rawErrors?.length ? `${id}-errors` : undefined}
    />
  );
} 