'use client'

import * as React from "react"
import { Check, ChevronsUpDown, PlusCircle } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"

export interface ComboboxOption {
  value: string;      // The unique ID
  label: string;      // What the user sees
  email?: string;     // Optional extra data
  phone?: string;     // Optional extra data
}

interface ComboboxProps {
  options: ComboboxOption[];
  value?: string; // The label of the currently selected option or typed value
  onChange: (value: string, selectedOption?: ComboboxOption | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  notFoundMessage?: string;
  isLoading?: boolean;
  allowCustomValue?: boolean;
  className?: string;
}

const Combobox: React.FC<ComboboxProps> = ({
  options,
  value: externalValue, // Rename prop to avoid confusion with internal state
  onChange,
  placeholder = "Select option...",
  searchPlaceholder = "Search option...",
  notFoundMessage = "No option found.",
  isLoading = false,
  allowCustomValue = false,
  className
}) => {
  const [open, setOpen] = React.useState(false);
  // State to hold the *label* being displayed or typed
  const [displayValue, setDisplayValue] = React.useState(externalValue || "");
  // State to hold the value typed into the search input for filtering
  const [searchValue, setSearchValue] = React.useState("");

  // Sync display value if external value changes
  React.useEffect(() => {
    setDisplayValue(externalValue || "");
  }, [externalValue]);

  // Reset search value when dropdown closes
  React.useEffect(() => {
    if (!open) {
      setSearchValue("");
    }
  }, [open]);

  const handleSelect = (selectedValue: string) => {
    // selectedValue from onSelect is NOW the CommandItem's value prop (the ID or custom typed string)
    console.log(`--- Combobox: handleSelect called with value:`, selectedValue); 
    
    const selectedOption = options.find(
      (option) => option.value === selectedValue // Find by ID
    );
    console.log(`--- Combobox: Found selectedOption by ID:`, selectedOption);
    
    if (selectedOption) {
      // User selected an existing option via its ID
      console.log("--- Combobox: Handling existing option selection by ID");
      setDisplayValue(selectedOption.label);
      onChange(selectedOption.label, selectedOption); // Pass LABEL and full option back
    } else if (allowCustomValue && !options.some(opt => opt.value === selectedValue)) {
      // If allowCustomValue is true AND the selectedValue wasn't an existing option ID,
      // it must be the custom value typed by the user (passed from the "Create" item).
      console.log("--- Combobox: Handling custom value selection (likely from Create item)");
      setDisplayValue(selectedValue); // Display the typed value
      onChange(selectedValue, null); // Pass typed value, null option
    } else {
        // Fallback: ID didn't match, custom not allowed or value was somehow invalid
        console.log("--- Combobox: Handling fallback (no option ID match, no custom)");
        setDisplayValue("");
        onChange("", null);
    }
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("w-full justify-between font-normal", className)} // Ensure font-normal
        >
          {displayValue || <span className="text-muted-foreground">{placeholder}</span>}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] max-h-[--radix-popover-content-available-height] p-0">
        <Command shouldFilter={true} filter={(itemValue, search) => {
           // itemValue is the CommandItem's value (ID), search is the typed input
           console.log(`--- Combobox Filtering: ItemValue=${itemValue}, Search=${search}`);
           const optionLabel = options.find(opt => opt.value === itemValue)?.label || '';
           if (optionLabel.toLowerCase().includes(search.toLowerCase())) {
               console.log(`--- Combobox Filtering: Match found for label: ${optionLabel}`);
               return 1;
           }
           // Also allow filtering for the custom "Create" item if its value matches
           if (allowCustomValue && itemValue === search && !options.some(opt => opt.value === itemValue)) { 
               console.log(`--- Combobox Filtering: Match found for custom value: ${itemValue}`);
               return 1;
           }
           return 0;
        }}>
          <CommandInput 
             placeholder={searchPlaceholder} 
             value={searchValue}
             onValueChange={(currentSearchValue) => {
                 console.log(`--- Combobox: onValueChange triggered with:`, currentSearchValue);
                 setSearchValue(currentSearchValue);
             }} 
          />
          <CommandList>
            {isLoading && (
                 <div className="py-6 text-center text-sm">Chargement...</div>
            )}
            {!isLoading && (
                <>
                    <CommandEmpty>
                      {/* Display message only if no options and no search term allowing creation */}
                      {!(allowCustomValue && searchValue) && notFoundMessage}
                      {/* "Create" option moved below into CommandGroup */}
                    </CommandEmpty>
                    <CommandGroup>
                      {options.map((option) => (
                        <CommandItem
                          key={option.value} 
                          value={option.value} 
                          onSelect={handleSelect} // Keep existing onSelect for now
                          // Add a direct onClick for debugging
                          onClick={() => {
                            console.log(`--- Combobox: Direct onClick triggered for item:`, option.label);
                          }} 
                          // Ensure pointer events are allowed
                          style={{ pointerEvents: 'auto' }} 
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              displayValue === option.label ? "opacity-100" : "opacity-0"
                            )}
                          />
                          {option.label} 
                        </CommandItem>
                      ))}
                      {/* "Create" item now uses the typed searchValue as its value */}
                      {allowCustomValue && searchValue && !options.some(opt => opt.label.toLowerCase() === searchValue.toLowerCase()) && (
                        <CommandItem
                          key={searchValue} 
                          value={searchValue} // Use the typed value as the value
                          onSelect={handleSelect} // Pass the typed value on select
                          className="text-muted-foreground"
                        >
                          <PlusCircle className="mr-2 h-4 w-4" />
                          Créer "{searchValue}"
                        </CommandItem>
                      )}
                    </CommandGroup>
                </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export default Combobox; 