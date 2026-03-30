import { WidgetProps } from "@rjsf/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export function ShadcnCheckboxWidget(props: WidgetProps) {
  const { id, value, disabled, readonly, label, schema, onChange, required, rawErrors } = props;
  const description = schema.description;

  const _onChange = (checked: boolean | string) => {
    onChange(checked);
  };

  return (
    <div className="flex items-center space-x-2">
      <Checkbox
        id={id}
        name={id}
        checked={typeof value === "undefined" ? false : value}
        required={required}
        disabled={disabled || readonly}
        onCheckedChange={_onChange}
        aria-describedby={rawErrors?.length ? `${id}-errors` : undefined}
      />
      <Label htmlFor={id} className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
        {label || schema.title}
        {description && <p className="text-xs text-muted-foreground mt-1">{description}</p>}
      </Label>
    </div>
  );
} 