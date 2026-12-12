import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ session: {} }))
vi.mock('../ipc/auth', () => ({ resolveProxyCredentials: vi.fn() }))
vi.mock('../ipc/settings', () => ({ resolveApiUrl: vi.fn() }))

import { isProxyRequest, proxyAuthHeaders } from '../proxy-auth'

const API_URL = 'https://halo.swaff.name/'

describe('isProxyRequest', () => {
  it('matches a proxy request on the API origin', () => {
    expect(isProxyRequest(`${API_URL}v1/proxy/abc`, API_URL)).toBe(true)
  })

  it('matches when the API URL carries a stage prefix', () => {
    const staged = 'https://abc.execute-api.ap-southeast-2.amazonaws.com/dev/'
    expect(isProxyRequest(`${staged}v1/proxy/abc`, staged)).toBe(true)
  })

  it('matches a mixed-case host', () => {
    expect(isProxyRequest('https://HALO.Swaff.Name/v1/proxy/abc', API_URL)).toBe(true)
  })

  it('matches an explicit default port', () => {
    expect(isProxyRequest('https://halo.swaff.name:443/v1/proxy/abc', API_URL)).toBe(true)
  })

  it('matches an API URL with no trailing slash', () => {
    expect(isProxyRequest(`${API_URL}v1/proxy/abc`, 'https://halo.swaff.name')).toBe(true)
  })

  it('does not match a host that only continues the API URL without a slash', () => {
    expect(isProxyRequest('https://halo.swaff.namev1/proxy/x', 'https://halo.swaff.name')).toBe(
      false
    )
  })

  it('does not match a sibling of the stage prefix', () => {
    const staged = 'https://abc.example/dev/'
    expect(isProxyRequest('https://abc.example/devx/v1/proxy/abc', staged)).toBe(false)
  })

  it('leaves an S3 presigned URL alone', () => {
    const presigned = 'https://bucket.s3.amazonaws.com/v1/proxy/abc?X-Amz-Signature=1'
    expect(isProxyRequest(presigned, API_URL)).toBe(false)
  })

  it("leaves another host's proxy path alone", () => {
    expect(isProxyRequest('https://other.example/v1/proxy/abc', API_URL)).toBe(false)
  })

  it('leaves a lookalike host alone', () => {
    expect(isProxyRequest('https://halo.swaff.name.evil.com/v1/proxy/x', API_URL)).toBe(false)
  })

  it('leaves a non-proxy API path alone', () => {
    expect(isProxyRequest(`${API_URL}v1/record/1`, API_URL)).toBe(false)
  })

  it('returns false for an unparseable API URL', () => {
    expect(isProxyRequest(`${API_URL}v1/proxy/abc`, 'not a url')).toBe(false)
  })

  it('returns false for an unparseable request URL', () => {
    expect(isProxyRequest('not a url', API_URL)).toBe(false)
  })
})

describe('proxyAuthHeaders', () => {
  it('carries the bearer token and api key', () => {
    expect(proxyAuthHeaders({ token: 'tok', apiKey: 'key' })).toEqual({
      Authorization: 'Bearer tok',
      'x-api-key': 'key'
    })
  })
})
