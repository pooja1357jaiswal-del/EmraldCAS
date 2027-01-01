# OAuth & Credential Security

- **AES-256-GCM Encryption**: `encryptCredentialPayload()` / `decryptCredentialPayload()` encrypts any persisted provider token blobs server-side using `INTEGRATION_ENCRYPTION_KEY`.
- **PKCE & Signed State**: `createPkcePair()` and `signOAuthState()` / `verifyOAuthState()` protect OAuth callbacks against CSRF and authorization-code interception.
- **Zero Frontend Secret Exposure**: `GET /api/integrations` never returns `encrypted_credentials`, API keys, or webhook secrets.
