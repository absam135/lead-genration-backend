// Makes API output clean: _id -> id, removes __v and any extra hidden fields.
const applyToJSON = (schema, hiddenFields = []) => {
  schema.set("toJSON", {
    transform: (doc, ret) => {
      ret.id = ret._id.toString();
      delete ret._id;
      delete ret.__v;
      hiddenFields.forEach((field) => delete ret[field]);
      return ret;
    },
  });
};

module.exports = applyToJSON;