export class HttpError extends Error {
  constructor(status, message, options = {}) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = options.code || codeForStatus(status);
    this.errors = options.errors;
    this.retryAfter = options.retryAfter;
  }
}

const DB_UNAVAILABLE = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "ETIMEDOUT",
  "57P01",
  "08001",
  "08004",
  "08006",
  "53300",
]);

function codeForStatus(status) {
  if (status === 400) return "BAD_REQUEST";
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 413) return "PAYLOAD_TOO_LARGE";
  if (status === 429) return "RATE_LIMITED";
  if (status === 500) return "INTERNAL_ERROR";
  if (status === 503) return "SERVICE_UNAVAILABLE";
  return "ERROR";
}

export function describeError(error) {
  if (error instanceof HttpError) {
    return {
      status: error.status,
      message: error.message,
      code: error.code,
      errors: error.errors,
      retryAfter: error.retryAfter,
      unexpected: error.status >= 500,
    };
  }

  if (error?.type === "entity.too.large" || error?.status === 413) {
    return {
      status: 413,
      message: "Тело запроса слишком большое",
      code: "PAYLOAD_TOO_LARGE",
      unexpected: false,
    };
  }

  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return {
      status: 400,
      message: "Некорректный JSON",
      code: "INVALID_JSON",
      errors: [{ field: "body", message: "Тело запроса должно быть валидным JSON" }],
      unexpected: false,
    };
  }

  if (error?.code === "23505") {
    return {
      status: 409,
      message: "Такая запись уже существует",
      code: "CONFLICT",
      unexpected: false,
    };
  }

  if (DB_UNAVAILABLE.has(error?.code)) {
    return {
      status: 503,
      message: "Сервис временно недоступен",
      code: "SERVICE_UNAVAILABLE",
      unexpected: true,
    };
  }

  return {
    status: 500,
    message: "Внутренняя ошибка сервера",
    code: "INTERNAL_ERROR",
    unexpected: true,
  };
}
