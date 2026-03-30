import { cn } from "@/lib/utils";
import React from "react";
import { CheckIcon } from "lucide-react";

interface StepsProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number;
  children: React.ReactNode;
}

export function Steps({ value, children, className, ...props }: StepsProps) {
  const childArray = React.Children.toArray(children);

  return (
    <div className={cn("flex flex-row gap-2", className)} {...props}>
      {childArray.map((child, index) => {
        if (React.isValidElement(child)) {
          return React.cloneElement(child as React.ReactElement<StepProps>, {
            completed: index < value,
            current: index === value,
            key: index,
          });
        }
        return child;
      })}
    </div>
  );
}

interface StepProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  description?: string;
  completed?: boolean;
  current?: boolean;
  value: number;
}

export function Step({
  title,
  description,
  completed = false,
  current = false,
  className,
  value, // Needed for child identification, not directly used
  ...props
}: StepProps) {
  return (
    <div
      className={cn(
        "flex-1 flex flex-col relative",
        completed ? "text-primary" : current ? "text-foreground" : "text-muted-foreground",
        className
      )}
      {...props}
    >
      <div className="flex items-center">
        <div
          className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center mr-3 border-2 transition-colors",
            completed
              ? "bg-primary text-primary-foreground border-primary"
              : current
              ? "border-primary text-primary"
              : "border-muted-foreground/30"
          )}
        >
          {completed ? (
            <CheckIcon className="h-5 w-5" />
          ) : (
            <span className="font-medium">{value + 1}</span>
          )}
        </div>
        <div>
          <div className="font-medium text-base">{title}</div>
          {description && (
            <div className="text-xs text-muted-foreground">{description}</div>
          )}
        </div>
      </div>
      {value !== 2 && (
        <div
          className={cn(
            "absolute top-5 left-5 h-px",
            completed ? "bg-primary" : "bg-muted-foreground/20"
          )}
          style={{ 
            width: "calc(100% - 0.5rem)",
            transform: "translateX(2.25rem)" 
          }}
        />
      )}
    </div>
  );
} 