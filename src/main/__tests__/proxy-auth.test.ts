import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ session: {} }))
vi.mock('../ipc/auth', () => ({ resolveProxyCredentials: vi.fn() }))
vi.mock('../ipc/settings', () => ({ resolveApiUrl: vi.fn() }))

import { proxyAuthHeaders } from '../proxy-auth'

const API_URL = 'https://halo.swaff.name/'
const CREDS = { token: 'tok', apiKey: 'key' }
const SIGNED = { Authorization: 'Bearer tok', 'x-api-key': 'key' }

describe('proxyAuthHeaders', () => {
  it('signs a proxy request on the API origin', () => {
    expect(proxyAuthHeaders(`${API_URL}v1/proxy/abc`, API_URL, CREDS)).toEqual(SIGNED)
  })

  it('signs a proxy request when the API URL carries a stage prefix', () => {
    const staged = 'https://abc.execute-api.ap-southeast-2.amazonaws.com/dev/'
    expect(proxyAuthHeaders(`${staged}v1/proxy/abc`, staged, CREDS)).toEqual(SIGNED)
  })

  it('leaves an S3 presigned URL alone', () => {
    const presigned = 'https://bucket.s3.amazonaws.com/v1/proxy/abc?X-Amz-Signature=1'
    expect(proxyAuthHeaders(presigned, API_URL, CREDS)).toBeNull()
  })

  it("leaves another host's proxy path alone", () => {
    expect(proxyAuthHeaders('https://other.example/v1/proxy/abc', API_URL, CREDS)).toBeNull()
  })

  it('leaves a lookalike host alone', () => {
    const lookalike = 'https://halo.swaff.name.evil.com/v1/proxy/x'
    expect(proxyAuthHeaders(lookalike, API_URL, CREDS)).toBeNull()
  })

  it('leaves a non-proxy API path alone', () => {
    expect(proxyAuthHeaders(`${API_URL}v1/record/1`, API_URL, CREDS)).toBeNull()
  })

  it('adds nothing when the user is signed out', () => {
    expect(proxyAuthHeaders(`${API_URL}v1/proxy/abc`, API_URL, null)).toBeNull()
  })
})
