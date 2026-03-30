import React, { forwardRef, useState } from 'react';
import { Input } from './input';
import { cn } from '@/lib/utils';

interface DateInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value?: string;
  onChange?: (value: string) => void;
  className?: string;
}

export const DateInput = forwardRef<HTMLInputElement, DateInputProps>(
  ({ value = '', onChange, className, ...props }, ref) => {
    const [displayValue, setDisplayValue] = useState(formatDateForDisplay(value));

    function formatDateForDisplay(dateString: string): string {
      // Remove any non-digit characters and limit to 8 digits (DDMMYYYY)
      const digitsOnly = dateString.replace(/\D/g, '').slice(0, 8);

      // Format as DD/MM/YYYY
      if (digitsOnly.length >= 1) {
        let formatted = digitsOnly.slice(0, 2);
        if (digitsOnly.length >= 3) {
          formatted += '/' + digitsOnly.slice(2, 4);
        }
        if (digitsOnly.length >= 5) {
          formatted += '/' + digitsOnly.slice(4, 8);
        }
        return formatted;
      }

      return digitsOnly;
    }

    function formatDateForStorage(displayValue: string): string {
      // Convert DD/MM/YYYY to YYYY-MM-DD for storage
      const parts = displayValue.split('/');
      if (parts.length === 3) {
        const [day, month, year] = parts;
        // Pad day and month with leading zeros if needed
        const paddedDay = day.padStart(2, '0');
        const paddedMonth = month.padStart(2, '0');
        const fullYear = year.length === 2 ? `20${year}` : year.padStart(4, '20');

        // Validate the date
        const date = new Date(`${fullYear}-${paddedMonth}-${paddedDay}`);
        if (!isNaN(date.getTime()) &&
            date.getDate() === parseInt(paddedDay) &&
            date.getMonth() + 1 === parseInt(paddedMonth) &&
            date.getFullYear() === parseInt(fullYear)) {
          return `${fullYear}-${paddedMonth}-${paddedDay}`;
        }
      }
      return '';
    }

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const inputValue = e.target.value;
      const formatted = formatDateForDisplay(inputValue);
      setDisplayValue(formatted);

      // Only call onChange with valid date format
      const storageValue = formatDateForStorage(formatted);
      if (onChange) {
        onChange(storageValue);
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      // Allow backspace, delete, tab, escape, enter, and arrow keys
      if (
        e.key === 'Backspace' ||
        e.key === 'Delete' ||
        e.key === 'Tab' ||
        e.key === 'Escape' ||
        e.key === 'Enter' ||
        e.key.startsWith('Arrow')
      ) {
        return;
      }

      // Prevent input of non-numeric characters
      if (!/[0-9]/.test(e.key)) {
        e.preventDefault();
      }
    };

    return (
      <Input
        {...props}
        ref={ref}
        type="text"
        value={displayValue}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        placeholder="JJ/MM/AAAA"
        maxLength={10}
        className={cn('text-center font-mono', className)}
      />
    );
  }
);

DateInput.displayName = 'DateInput';
