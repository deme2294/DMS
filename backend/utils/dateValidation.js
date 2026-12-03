/**
 * Centralized Date Validation Utility (Backend)
 * Enforces global business rules for expiration dates and scheduled timestamps.
 */

/**
 * Validates whether an expiration date is valid and not earlier than today.
 *
 * Rules:
 * 1. If date is optional (null, undefined, or empty string), it is valid unless required is specified.
 * 2. If a date is provided, it must parse into a valid Date object.
 * 3. The date cannot be earlier than today (start of day: 00:00:00.000 in local server timezone / UTC day boundary comparison).
 * 4. For datetime comparisons, if allowTodayTimePast is false, times earlier than current minute today can also be flagged or strictly compared to start of day.
 *    For standard expiration dates, setting the date to today (any time today or end of today) or future is valid.
 *
 * @param {string|Date|number|null|undefined} dateValue
 * @param {Object} [options]
 * @param {boolean} [options.required=false] - If true, null/empty values are rejected.
 * @param {string} [options.fieldName='Expiration date'] - Name for error messaging.
 * @param {boolean} [options.strictCurrentTime=false] - If true, requires date to be >= current timestamp (now), not just >= start of today.
 * @returns {{ valid: boolean, error: string | null }}
 */
export function validateExpirationDate(dateValue, options = {}) {
  const {
    required = false,
    fieldName = 'Expiration date',
    strictCurrentTime = false,
  } = options;

  if (dateValue === null || dateValue === undefined || dateValue === '') {
    if (required) {
      return {
        valid: false,
        error: `${fieldName} is required.`,
      };
    }
    return {
      valid: true,
      error: null,
    };
  }

  const selectedDate = new Date(dateValue);

  if (Number.isNaN(selectedDate.getTime())) {
    return {
      valid: false,
      error: `Please enter a valid ${fieldName.toLowerCase()}.`,
    };
  }

  const now = new Date();

  if (strictCurrentTime) {
    // Cannot be earlier than current minute/second
    if (selectedDate.getTime() < now.getTime()) {
      return {
        valid: false,
        error: `${fieldName} cannot be earlier than current time.`,
      };
    }
  } else {
    // Normal calendar day check: cannot be earlier than today's 00:00:00.000
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    if (selectedDate.getTime() < startOfToday.getTime()) {
      return {
        valid: false,
        error: `${fieldName} cannot be earlier than today.`,
      };
    }
  }

  return {
    valid: true,
    error: null,
  };
}

/**
 * Express-validator custom validator for expiration dates.
 * Throws an Error with standard message if validation fails.
 *
 * @param {string|Date} value
 * @param {import('express-validator').Meta} meta
 * @returns {boolean}
 */


export function isNotPastExpirationDate(value, meta) {
  // If optional and not provided, pass
  if (value === null || value === undefined || value === '') {
    return true;
  }


  const fieldName = meta?.path || 'Expiration date';
  const label = fieldName.toLowerCase().includes('expire') || fieldName.toLowerCase().includes('expiry')
    ? 'Expiration date'
    : 'Date';


  const result = validateExpirationDate(value, {
    required: false,
    fieldName: label,
    strictCurrentTime: false,
  });

  if (!result.valid) {
    throw new Error(result.error || `${label} cannot be earlier than today.`);
  }

  return true;
}

/**
 * Normalizes query start/end date bounds into inclusive SQL datetime boundaries.
 * Converts YYYY-MM-DD inputs into 'YYYY-MM-DD 00:00:00' / 'YYYY-MM-DD 23:59:59'
 * and swaps bounds if startDate is after endDate.
 *
 * @param {string|undefined|null} startDate
 * @param {string|undefined|null} endDate
 * @returns {{ start?: string, end?: string }}
 */
export function normalizeDateRangeBounds(startDate, endDate) {
  let rawStart = typeof startDate === 'string' ? startDate.trim() : '';
  let rawEnd = typeof endDate === 'string' ? endDate.trim() : '';

  if (rawStart && rawEnd && rawStart.slice(0, 10) > rawEnd.slice(0, 10)) {
    [rawStart, rawEnd] = [rawEnd, rawStart];
  }

  return {
    start: rawStart ? (rawStart.length === 10 ? `${rawStart} 00:00:00` : rawStart) : undefined,
    end: rawEnd ? (rawEnd.length === 10 ? `${rawEnd} 23:59:59` : rawEnd) : undefined,
  };
}

export default {
  validateExpirationDate,
  isNotPastExpirationDate,
  normalizeDateRangeBounds,
};
