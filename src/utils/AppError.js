// An error we throw on purpose, with an HTTP status code.
// Example: throw new AppError("Lead not found", 404);
class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true; // safe to show the message to the client
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;