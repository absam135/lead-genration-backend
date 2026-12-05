const AppError = require("../utils/AppError");

// A problem with an external service (down, bad key, etc.)
class ProviderError extends AppError {
  constructor(provider, message, statusCode = 502) {
    super(`${provider}: ${message}`, statusCode);
    this.provider = provider;
  }
}

// The service has no key / adapter yet
class ProviderNotConfiguredError extends ProviderError {
  constructor(provider, message = "not configured. Add its API key in Settings.") {
    super(provider, message, 400);
  }
}

// The service says we've hit its rate limit
class ProviderRateLimitError extends ProviderError {
  constructor(provider, message = "rate limit reached. Try again later.") {
    super(provider, message, 429);
  }
}

module.exports = { ProviderError, ProviderNotConfiguredError, ProviderRateLimitError };