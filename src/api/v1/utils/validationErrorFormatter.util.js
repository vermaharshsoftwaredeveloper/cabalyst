/**
 * Universal Validation Error Formatter Utility
 * Converts raw Zod issues, express-validator errors, and generic validation messages
 * into human-friendly, specific messages indicating WHICH field failed and WHY.
 */

const GENERIC_MESSAGES = new Set([
  'validation failed',
  'validation failed.',
  'validation error',
  'validation errors',
  'validationerror',
  'server validation errors',
  'server validation error',
  'invalid booking payload',
  'invalid payload',
  'invalid coordinates',
  'invalid search payload',
  'invalid web booking payload',
  'invalid cancel payload',
  'invalid pause payload',
  'invalid resume payload',
  'invalid contact details',
  'invalid share payload',
  'invalid query parameters',
  'invalid request',
  'invalid request body',
  'invalid body',
  'required',
  'bad request',
]);

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const isGenericMessage = (msg) => {
  if (!msg || typeof msg !== 'string') return true;
  const trimmed = msg.trim().toLowerCase();
  if (GENERIC_MESSAGES.has(trimmed)) return true;
  if (trimmed.startsWith('invalid input: expected')) return true;
  if (trimmed.startsWith('invalid_type')) return true;
  return false;
};

/**
 * Formats a single issue (Zod or express-validator) into a clear human-readable string.
 * @param {object} issue 
 * @returns {string}
 */
export const formatSingleIssue = (issue) => {
  if (!issue || typeof issue !== 'object') return String(issue || '');

  // 1. Resolve field path
  let path = '';
  if (Array.isArray(issue.path)) {
    path = issue.path.filter((p) => typeof p === 'string' || typeof p === 'number').join('.');
  } else if (typeof issue.path === 'string') {
    path = issue.path;
  } else if (typeof issue.param === 'string') {
    path = issue.param;
  }

  // 2. Resolve raw message
  let msg = (issue.message || issue.msg || '').trim();

  // 3. Transform Zod's generic 'Required' / 'invalid_type' messages
  if (
    msg.toLowerCase() === 'required' ||
    (issue.code === 'invalid_type' && (issue.received === 'undefined' || msg.includes('received undefined')))
  ) {
    return path ? `${path} is required` : 'Required field missing';
  }

  // 4. Handle enum / options validation
  if (issue.code === 'invalid_enum_value' && Array.isArray(issue.options)) {
    const received = issue.received !== undefined ? `'${issue.received}'` : 'provided value';
    const allowed = issue.options.join(', ');
    return path
      ? `${path}: Invalid value ${received}. Allowed: ${allowed}`
      : `Invalid value ${received}. Allowed: ${allowed}`;
  }

  // 5. Handle expected vs received type mismatches
  if (issue.code === 'invalid_type' && issue.expected && issue.received) {
    return path
      ? `${path}: expected ${issue.expected}, received ${issue.received}`
      : `expected ${issue.expected}, received ${issue.received}`;
  }

  // 6. Handle Zod's "Invalid input: expected X, received Y"
  if (msg.startsWith('Invalid input: expected')) {
    const simplified = msg.replace('Invalid input: ', '');
    return path ? `${path}: ${simplified}` : simplified;
  }

  // 7. Handle string length / range constraints
  if (issue.code === 'too_small') {
    if (issue.type === 'string' && issue.minimum === 1) {
      return path ? `${path} cannot be empty` : 'Field cannot be empty';
    }
    if (issue.minimum !== undefined) {
      return path
        ? `${path} must be at least ${issue.minimum}${issue.type === 'string' ? ' characters' : ''}`
        : `Must be at least ${issue.minimum}`;
    }
  }

  if (issue.code === 'too_big') {
    if (issue.maximum !== undefined) {
      return path
        ? `${path} must be at most ${issue.maximum}${issue.type === 'string' ? ' characters' : ''}`
        : `Must be at most ${issue.maximum}`;
    }
  }

  // 8. Handle unrecognized keys
  if (issue.code === 'unrecognized_keys' && Array.isArray(issue.keys)) {
    const keysStr = issue.keys.join(', ');
    return path ? `${path}: Unrecognized field(s): ${keysStr}` : `Unrecognized field(s): ${keysStr}`;
  }

  // 9. Handle custom or descriptive messages
  if (path) {
    // Check if the message already includes the field path as a standalone token
    const wordRegex = new RegExp(`(^|[^a-zA-Z0-9_])${escapeRegex(path)}([^a-zA-Z0-9_]|$)`, 'i');
    if (wordRegex.test(msg) || msg.toLowerCase().startsWith(path.toLowerCase())) {
      return msg;
    }
    return `${path}: ${msg}`;
  }

  return msg || 'Invalid value';
};

/**
 * Universal Formatter: Inspects message and error payload, resolving a human-readable, specific error message.
 * @param {string} message - Original controller or helper message
 * @param {any} error - Error payload (Zod issues array, express-validator array, object, or string)
 * @returns {string} Formatted, field-specific message
 */
export const formatValidationErrorMessage = (message, error) => {
  // If error has a list of issues (Zod, express-validator, or custom array)
  const issues = Array.isArray(error)
    ? error
    : (Array.isArray(error?.issues)
      ? error.issues
      : (Array.isArray(error?.errors) ? error.errors : null));

  if (issues && issues.length > 0) {
    const formattedList = [];
    const seen = new Set();

    for (const issue of issues) {
      const formatted = formatSingleIssue(issue);
      if (formatted && !seen.has(formatted)) {
        seen.add(formatted);
        formattedList.push(formatted);
      }
    }

    if (formattedList.length === 1) {
      return formattedList[0];
    }

    if (formattedList.length === 2 || formattedList.length === 3) {
      return formattedList.join('; ');
    }

    if (formattedList.length > 3) {
      const remainingCount = formattedList.length - 2;
      return `${formattedList[0]}; ${formattedList[1]} (and ${remainingCount} other validation error${remainingCount > 1 ? 's' : ''})`;
    }
  }

  // If message is generic and error is an object of { field: message } (e.g. from serverValidation)
  if (isGenericMessage(message) && error && typeof error === 'object' && !Array.isArray(error)) {
    const entries = Object.entries(error).filter(([k, v]) => typeof v === 'string' && k !== 'code' && k !== 'name');
    if (entries.length > 0) {
      const parts = entries.map(([field, msg]) => `${field}: ${msg}`);
      if (parts.length <= 3) return parts.join('; ');
      return `${parts[0]}; ${parts[1]} (and ${parts.length - 2} other error${parts.length - 2 > 1 ? 's' : ''})`;
    }
  }

  // If message is generic and error is a non-empty string, use error
  if (isGenericMessage(message) && typeof error === 'string' && error.trim() && !isGenericMessage(error)) {
    return error.trim();
  }

  // If message is already specific and informative, keep it
  if (!isGenericMessage(message)) {
    return message;
  }

  return 'Validation failed: Please verify all required fields.';
};

export default {
  isGenericMessage,
  formatSingleIssue,
  formatValidationErrorMessage,
};
