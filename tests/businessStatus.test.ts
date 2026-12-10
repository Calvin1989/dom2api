import { describe, expect, it } from 'vitest';
import { detectBusinessError } from '../src/core/businessStatus';

describe('detectBusinessError', () => {
  it('flags HTTP-200 responses whose business code reports a failure', () => {
    expect(detectBusinessError({ code: 7, message: '当前登录状态已失效', zpData: {} })).toEqual({
      code: 7,
      message: '当前登录状态已失效',
    });
    expect(detectBusinessError({ errcode: '40001', errmsg: 'invalid token' })).toEqual({
      code: '40001',
      message: 'invalid token',
    });
    expect(detectBusinessError({ success: false, msg: '参数错误' })).toEqual({ code: 'success=false', message: '参数错误' });
  });

  it('treats the usual success codes and unrelated payloads as fine', () => {
    expect(detectBusinessError({ code: 0, message: 'Success' })).toBeNull();
    expect(detectBusinessError({ code: 200, msg: 'ok' })).toBeNull();
    expect(detectBusinessError({ code: 100103, name: 'PHP' })).toBeNull(); // no message field: not a status envelope
    expect(detectBusinessError([{ code: 1, message: 'x' }])).toBeNull();
    expect(detectBusinessError({ data: { list: [] } })).toBeNull();
  });
});
