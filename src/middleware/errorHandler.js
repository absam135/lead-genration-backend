const AppError = require("../utils/AppError");
const { nodeEnv } = require("../config/env");

// Runs when no route matched
const notFound = (req, res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
};

// Turns known library errors into clean AppErrors
const normalizeError = (err) => {
  // Malformed JSON in the request body
  if (err.type === "entity.parse.failed") {
    return new AppError("Invalid JSON in request body.", 400);
  }
    // Request body limit se bari
  if (err.type === "entity.too.large") {
    return new AppError("Request is too large.", 413);
  }

  // Mongoose: bad ObjectId, e.g. /leads/abc
  if (err.name === "CastError") {
    return new AppError(`Invalid ${err.path}: ${err.value}`, 400);
  }

  // Mongoose: schema validation failed
  if (err.name === "ValidationError" && err.errors) {
    const messages = Object.values(err.errors).map((e) => e.message);
    return new AppError(messages.join(" "), 400);
  }

  // MongoDB: unique index violated (e.g. duplicate lead)
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || "value";
    return new AppError(`Duplicate ${field}. This record already exists.`, 409);
  }

  return err;
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const error = normalizeError(err);
  const statusCode = error.statusCode || 500;

  // Unexpected errors: log fully, but don't leak details to the client
  if (!error.isOperational) {
    console.error("UNEXPECTED ERROR:", err);
  }

  const message = error.isOperational
    ? error.message
    : "Something went wrong on the server.";

  res.status(statusCode).json({
    message,
    ...(nodeEnv === "development" && { stack: err.stack }),
  });
};

module.exports = { notFound, errorHandler };