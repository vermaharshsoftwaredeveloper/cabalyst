import { Prisma } from "@prisma/client";
import { formatValidationErrorMessage } from "../utils/validationErrorFormatter.util.js";

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const WRAPPER_KEYS = new Set(["item", "data", "result", "response", "payload"]);

const unwrapSingleItemPayload = (payload) => {
  let current = payload;

  while (
    isPlainObject(current) &&
    Object.keys(current).length === 1
  ) {
    const key = Object.keys(current)[0];

    if (!WRAPPER_KEYS.has(key)) {
      break;
    }

    current = current[key];
  }

  return current;
};

const normalizeSuccessPayload = (items) => {
  if (items === null || items === undefined) {
    return items;
  }

  const unwrapped = unwrapSingleItemPayload(items);

  if (Array.isArray(unwrapped)) {
    return {
      items: unwrapped,
      summary: {
        totalRows: unwrapped.length,
      },
    };
  }

  if (!isPlainObject(unwrapped)) {
    return unwrapped;
  }

  const normalized = { ...unwrapped };

  if (!normalized.rows && Array.isArray(normalized.documents)) {
    normalized.rows = normalized.documents;
  }

  if (!normalized.rows && Array.isArray(normalized.roles)) {
    normalized.rows = normalized.roles;
  }

  if (!normalized.rows && Array.isArray(normalized.catalog)) {
    normalized.rows = normalized.catalog;
  }

  if (!normalized.rows && Array.isArray(normalized.list)) {
    normalized.rows = normalized.list;
  }

  if (!normalized.rows && Array.isArray(normalized.history)) {
    normalized.rows = normalized.history;
  }

  return normalized;
};

// sucess response

const success = (res, message, items) => {
  sendResponse(res, 200, true, message, "", normalizeSuccessPayload(items));
};

// created

const created = (res, message, items) => {
  sendResponse(res, 201, true, message, "", normalizeSuccessPayload(items));
};

// not found

const notFound = (res, message) => {
  sendResponse(res, 404, false, message, "", {});
};

// bad request

const badRequest = (res, message, error) => {
  const resolvedMessage = formatValidationErrorMessage(message, error);
  sendResponse(res, 400, false, resolvedMessage, error, null);
};

// unauthorized

const unauthorized = (res, message) => {
  sendResponse(res, 401, false, message, "", {});
};

// forbidden

const forbidden = (res, message, error = "", items = {}) => {
  sendResponse(res, 403, false, message, error || "", items || {});
};

//invalid

const invalid = (res, message, items) => {
  const resolvedMessage = formatValidationErrorMessage(message, items);
  sendResponse(res, 422, false, resolvedMessage, "", items);
};

// send validation errors response

const serverValidation = (res, errorArray) => {
  const responseErrors = {};

  if (Array.isArray(errorArray)) {
    errorArray.forEach((err) => {
      const key = (err.path || err.param)?.toUpperCase();
      const value = (err.message || err.msg)?.toUpperCase();
      if (key) responseErrors[key] = value;
    });
  }

  const resolvedMessage = formatValidationErrorMessage("Server Validation Errors", errorArray);

  sendResponse(
    res,
    400,
    false,
    resolvedMessage,
    "ValidationError",
    responseErrors
  );
};

// unknown error

const unknownError = (res, error) => {
  console.error("ERROR =>", error);

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    
    // Unique Constraint
    if (error.code === "P2002") {
      const fields = error.meta?.target || [];
      return sendResponse(
        res,
        400,
        false,
        "Unique Data Required",
        "UniqueConstraintError",
        alreadyExist(fields)
      );
    }

    // Record Not Found
    if (error.code === "P2025") {
      return sendResponse(
        res,
        404,
        false,
        "Record Not Found",
        "RecordNotFound",
        {}
      );
    }

    // Foreign Key Error
    if (error.code === "P2003") {
      return sendResponse(
        res,
        400,
        false,
        "Invalid Reference ID",
        "ForeignKeyError",
        {}
      );
    }

    return sendResponse(res, 400, false, "Database Error", error.message, null);
  }

  // Validation Library Errors (Zod/Joi)
  if (
    error?.name === "ValidationError" ||
    error?.name === "ZodError" ||
    Array.isArray(error?.issues)
  ) {
    const issues = error?.issues || error;
    const resolvedMessage = formatValidationErrorMessage("Validation Error", issues);
    return sendResponse(
      res,
      400,
      false,
      resolvedMessage,
      error?.issues || error.message || "ValidationError",
      null
    );
  }

  return sendResponse(
    res,
    500,
    false,
    "Internal Server Error",
    (typeof error === 'string' ? error : error?.message) || "Something Went Wrong",
    null
  );
};



const validation = (message) => {
  const errors = {};
  const allErrors = message.split(",");

  allErrors.forEach((err) => {
    const [key, value] = err.split(":");
    if (key && value) {
      errors[key.trim().toUpperCase()] = value.trim().toUpperCase();
    }
  });

  return errors;
};

// already exist

const alreadyExist = (fields) => {
  const errors = {};
  fields.forEach((field) => {
    const key = field.toUpperCase();
    errors[key] = `${key} ALREADY EXISTS`;
  });
  return errors;
};

const onError = (res, message, error) => {
  const resolvedMessage = formatValidationErrorMessage(message, error);
  sendResponse(res, 400, false, resolvedMessage, error, null);
};

// conflict - 409 status code
const conflict = (res, message) => {
  sendResponse(res, 409, false, message, "ConflictError", {});
};

// internal error - 500 status code
const internalError = (res, message, error) => {
  sendResponse(res, 500, false, message, error?.message || message, null);
};

// send common response 

const sendResponse = (res, statusCode, status, message, error, items) => {
  const response = {
    status,
    subCode: statusCode,
    message,
    error,
    items,
  };

  if (res.tokenInfo) {
    response.tokenInfo = res.tokenInfo;
  }

  return res.status(statusCode).json(response);
};

const responseHelper = {
  success,
  created,
  notFound,
  badRequest,
  unauthorized,
  forbidden,
  serverValidation,
  unknownError,
  validation,
  alreadyExist,
  sendResponse,
  invalid,
  onError,
  conflict,
  internalError,
};

export {
  success,
  created,
  notFound,
  badRequest,
  unauthorized,
  forbidden,
  serverValidation,
  unknownError,
  validation,
  alreadyExist,
  sendResponse,
  invalid,
  onError,
  conflict,
  internalError,
};

export default responseHelper;
