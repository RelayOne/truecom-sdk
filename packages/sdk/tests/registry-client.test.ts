import { RegistryClient } from '../src/registry';
import { ValidationError } from '../src/errors';

describe('RegistryClient constructor URL validation', () => {
  it('accepts an http:// baseUrl', () => {
    expect(() => new RegistryClient('http://localhost:8080')).not.toThrow();
  });

  it('accepts an https:// baseUrl', () => {
    expect(() => new RegistryClient('https://registry.trustplane.io')).not.toThrow();
  });

  it('throws ValidationError for empty string', () => {
    let caught: unknown;
    try { new RegistryClient(''); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(ValidationError);
    expect((caught as ValidationError).code).toBe('VALIDATION_ERROR');
  });

  it('throws ValidationError for ftp:// scheme', () => {
    let caught: unknown;
    try { new RegistryClient('ftp://example.com'); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(ValidationError);
    expect((caught as ValidationError).code).toBe('VALIDATION_ERROR');
  });

  it('throws ValidationError for bare hostname', () => {
    let caught: unknown;
    try { new RegistryClient('registry.trustplane.io'); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(ValidationError);
    expect((caught as ValidationError).code).toBe('VALIDATION_ERROR');
  });

  it('throws ValidationError for protocol-relative URL', () => {
    let caught: unknown;
    try { new RegistryClient('//example.com'); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(ValidationError);
    expect((caught as ValidationError).code).toBe('VALIDATION_ERROR');
  });

  it('throws ValidationError for javascript: scheme', () => {
    let caught: unknown;
    try { new RegistryClient('javascript:alert(1)'); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(ValidationError);
    expect((caught as ValidationError).code).toBe('VALIDATION_ERROR');
  });
});
