import { logger } from '../logger';

describe('Logger Utility', () => {
  const originalDEV = __DEV__;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(() => {
    // Restore original value
    (global as any).__DEV__ = originalDEV;
  });

  describe('in development mode', () => {
    beforeEach(() => {
      (global as any).__DEV__ = true;
    });

    it('should log messages', () => {
      logger.log('test message');
      expect(console.log).toHaveBeenCalledWith('test message');
    });

    it('should log errors', () => {
      logger.error('test error');
      expect(console.error).toHaveBeenCalledWith('test error');
    });

    it('should log warnings', () => {
      logger.warn('test warning');
      expect(console.warn).toHaveBeenCalledWith('test warning');
    });
  });

  describe('in production mode', () => {
    beforeEach(() => {
      (global as any).__DEV__ = false;
      jest.clearAllMocks();
    });

    it('should not log messages in production', () => {
      logger.log('test message');
      expect(console.log).not.toHaveBeenCalled();
    });

    it('should not log errors in production', () => {
      logger.error('test error');
      expect(console.error).not.toHaveBeenCalled();
    });
  });
});
