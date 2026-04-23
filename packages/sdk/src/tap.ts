/**
 * @trustplane/sdk — Visa Trusted Agent Protocol (TAP) client
 *
 * Provides HTTP message signing and verification per RFC 9421,
 * as specified by the Visa Trusted Agent Protocol:
 * - signRequest(): sign an outgoing HTTP request with TAP credentials
 * - verifySignature(): verify a TAP-signed request
 */

import { TrustplaneError, ServerError, validateBaseUrl } from './errors.js';
import type { AgentCredential } from './identity.js';

export interface TapSignatureParams {
  method: string;
  url: string;
  body?: string;
  agentKeyId: string;
}

export interface TapSignedRequest {
  signature: string;
  signatureInput: string;
  keyId: string;
  signedAt: Date;
}

export class TapClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    validateBaseUrl(baseUrl, 'TapClient');
    this.baseUrl = baseUrl;
  }

  /** Sign an HTTP request with TAP credentials (RFC 9421). */
  async signRequest(params: TapSignatureParams, credential?: AgentCredential): Promise<TapSignedRequest> {
    const url = `${this.baseUrl}/v1/tap/sign`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (credential) {
      const proof = await credential.dpopManager.generateProof('POST', url, credential.accessToken);
      headers['Authorization'] = `DPoP ${credential.accessToken}`;
      headers['DPoP'] = proof;
    }
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        method: params.method,
        url: params.url,
        body: params.body,
        agent_key_id: params.agentKeyId,
      }),
    });

    if (!res.ok) throw new TrustplaneError('TAP_SIGN_FAILED', `TAP signing failed: ${res.status}`);

    const raw = await res.json();
    if (!raw || typeof raw !== 'object') {
      throw new ServerError('Invalid TAP sign response: not an object');
    }
    const data = raw as Record<string, unknown>;
    if (typeof data.signature !== 'string' || typeof data.signature_input !== 'string') {
      throw new TrustplaneError('TAP_SIGN_FAILED', 'Invalid TAP sign response: missing signature or signature_input');
    }
    return {
      signature: data.signature,
      signatureInput: data.signature_input,
      keyId: typeof data.key_id === 'string' ? data.key_id : '',
      signedAt: new Date(typeof data.signed_at === 'string' ? data.signed_at : new Date().toISOString()),
    };
  }

  /** Verify a TAP-signed request. */
  async verifySignature(
    signature: string,
    signatureInput: string,
    method: string,
    url: string,
    body?: string,
    credential?: AgentCredential,
  ): Promise<boolean> {
    const verifyUrl = `${this.baseUrl}/v1/tap/verify`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (credential) {
      const proof = await credential.dpopManager.generateProof('POST', verifyUrl, credential.accessToken);
      headers['Authorization'] = `DPoP ${credential.accessToken}`;
      headers['DPoP'] = proof;
    }
    const res = await fetch(verifyUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ signature, signature_input: signatureInput, method, url, body }),
    });

    if (!res.ok) return false;
    const raw = await res.json();
    if (!raw || typeof raw !== 'object') return false;
    const data = raw as Record<string, unknown>;
    return data.valid === true;
  }
}
