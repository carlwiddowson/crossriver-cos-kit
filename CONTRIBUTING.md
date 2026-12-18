# Contributing to Cross River COS Kit

We welcome issues, bug fixes, and pull requests that improve developer experience across the TypeScript SDK, Python SDK, and Demo App.

## Guidelines

1. **Maintain Feature Parity**: When adding a new COS resource method or model field, mirror it in both `packages/sdk-ts` and `packages/sdk-py`.
2. **Use Integral Cents**: All monetary amounts must be positive integer cents (`amountCents` / `amount_cents`)—never floating-point dollars.
3. **Run All Checks Before Opening a PR**:
   - TypeScript SDK: `cd packages/sdk-ts && npm run typecheck && npm run build && npm test`
   - Python SDK: `cd packages/sdk-py && .venv/bin/pytest -v`
   - Demo App: `cd apps/demo && npm run typecheck && npm run build`
4. **Never Commit Secrets**: Keep live Cross River `COS_CLIENT_SECRET` and `COS_WEBHOOK_SECRET` values in `.env.local` only.
