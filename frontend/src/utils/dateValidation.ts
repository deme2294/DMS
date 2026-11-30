/**
 * Centralized Date Validation Utility (Frontend)
 * Enforces global validation rules for expiration dates across all forms and pickers.
 */

export interface ExpirationValidationOptions {
  required?: boolean;
  fieldName?: string;
  strictCurrentTime?: boolean;
}

export interface ExpirationValidationResult {
  valid: boolean;
  message: string;
}

/**
 * Returns today's date formatted as YYYY-MM-DD in local time.
 * Perfect for `min` attribute on <input type="date" />.
 */
export const getTodayDateString = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Returns current local date & time formatted as YYYY-MM-DDTHH:mm.
 * Perfect for `min` attribute on <input type="datetime-local" />.
 */
export const getNowDateTimeString = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

/**
 * Validates whether an expiration date is valid and not earlier than today.
 *
 * Rules:
 * 1. If date is empty/null/undefined and not required: passes validation.
 * 2. If date is provided: parses into a Date. If invalid, rejects with clear message.
 * 3. Calendar date comparison: The selected date (at 00:00:00 local) must NOT be earlier
 *    than today's start of day (00:00:00 local).
 * 4. If strictCurrentTime is true: The timestamp must NOT be earlier than now.
 *
 * @param dateValue Date string, Date instance, or null/undefined
 * @param options Validation options
 */
export const validateExpirationDate = (
  dateValue: string | Date | null | undefined,
  options: ExpirationValidationOptions = {}
): ExpirationValidationResult => {
  const {
    required = false,
    fieldName = 'Expiration date',
    strictCurrentTime = false,
  } = options;

  if (dateValue === null || dateValue === undefined || (typeof dateValue === 'string' && dateValue.trim() === '')) {
    if (required) {
      return {
        valid: false,
        message: `${fieldName} is required.`,
      };
    }
    return {
      valid: true,
      message: '',
    };
  }

  const selectedDate = new Date(dateValue);

  if (Number.isNaN(selectedDate.getTime())) {
    return {
      valid: false,
      message: `Please enter a valid ${fieldName.toLowerCase()}.`,
    };
  }

  const now = new Date();

  if (strictCurrentTime) {
    if (selectedDate.getTime() < now.getTime()) {
      return {
        valid: false,
        message: `${fieldName} cannot be earlier than current time.`,
      };
    }
  } else {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    // If the input was only a date (or datetime), compare against start of today
    if (selectedDate.getTime() < startOfToday.getTime()) {
      return {
        valid: false,
        message: `${fieldName} cannot be earlier than today.`,
      };
    }
  }

  return {
    valid: true,
    message: '',
  };
};

/**
 * Standard inline validation error styling helper for React styles / CSS modules.
 */
export const dateErrorStyles = {
  inputError: {
    borderColor: '#ef4444',
    boxShadow: '0 0 0 1px #ef4444',
  },
  messageText: {
    color: '#ef4444',
    fontSize: '0.8125rem',
    marginTop: '0.375rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
    fontWeight: 500,
  },
};
