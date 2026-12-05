const AppError = require("../utils/AppError");

// Usage: router.post("/x", validate(schema), controller)
// schema = a zod schema; source = "body" | "query" | "params"
// Validated (and cleaned) data is available as req.validated
const validate = (schema, source = "body") => (req, res, next) => {
  const result = schema.safeParse(req[source]);

  if (!result.success) {
    const message = result.error.issues
      .map((issue) => {
        const path = issue.path.join(".");
        return path ? `${path}: ${issue.message}` : issue.message;
      })
      .join("; ");
    return next(new AppError(message, 400));
  }

  req.validated = result.data;
  if (source === "body") req.body = result.data;
  next();
};

module.exports = validate;