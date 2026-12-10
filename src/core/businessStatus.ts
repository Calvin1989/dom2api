/**
 * Many APIs answer HTTP 200 and report failure inside the body
 * (`{ code: 7, message: "登录状态已失效" }`). Detect that envelope so the
 * request list can show it as failed instead of as a normal 200.
 */
export interface BusinessError {
  code: string | number;
  message?: string;
}

const CODE_KEYS = ['code', 'errcode', 'errCode', 'errno', 'ret'];
const MESSAGE_KEYS = ['message', 'msg', 'errmsg', 'errMsg', 'error'];
const SUCCESS_CODES = new Set(['0', '200']);

export function detectBusinessError(data: unknown): BusinessError | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;

  const messageKey = MESSAGE_KEYS.find((k) => typeof obj[k] === 'string');
  const message = messageKey ? (obj[messageKey] as string) : undefined;

  if (obj.success === false) {
    return { code: 'success=false', message };
  }

  // Without a message field, a numeric `code` is more likely data (e.g. a city code) than a status.
  if (!messageKey) return null;
  const codeKey = CODE_KEYS.find((k) => typeof obj[k] === 'number' || (typeof obj[k] === 'string' && /^-?\d+$/.test(obj[k] as string)));
  if (!codeKey) return null;
  const code = obj[codeKey] as string | number;
  return SUCCESS_CODES.has(String(code)) ? null : { code, message };
}
