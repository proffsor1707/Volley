export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function asyncRoute(handler) {
  return (request, response, next) => {
    Promise.resolve(handler(request, response, next)).catch(next);
  };
}

export function requireText(value, label, maxLength = 80) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HttpError(400, `${label} is required.`);
  }
  const clean = value.trim();
  if (clean.length > maxLength) {
    throw new HttpError(400, `${label} must be ${maxLength} characters or fewer.`);
  }
  return clean;
}

export function requireInteger(value, label, minimum, maximum) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < minimum || number > maximum) {
    throw new HttpError(400, `${label} must be a whole number between ${minimum} and ${maximum}.`);
  }
  return number;
}

export function optionalNames(value, label) {
  if (value === undefined || value === null || value === '') return [];
  if (!Array.isArray(value) || value.length > 30) {
    throw new HttpError(400, `${label} must be a list of up to 30 names.`);
  }
  return value.map((name, index) => requireText(name, `${label} item ${index + 1}`, 60));
}
