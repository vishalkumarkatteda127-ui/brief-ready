# BriefReady Security Specification

## 1. Data Invariants

1. **Single-Owner Workspace**: Every `/users/{userId}` document belongs strictly to `request.auth.uid == userId`. No other user may read or write it.
2. **Brief Ownership**: Every `/briefs/{briefId}` document requires `ownerId == request.auth.uid` on create, read, list, update, and delete. `ownerId` is immutable after creation.
3. **Verified Identity**: Write operations require `request.auth != null` and `request.auth.token.email_verified == true`.
4. **No Shadow Fields**: Creates enforce exact key sets (`hasAll` + `hasOnly`). Updates enforce `affectedKeys().hasOnly(...)` per action branch and call `isValidBrief()` before committing.
5. **Bounded Payloads**: All strings enforce explicit `.size()` limits matching `firebase-blueprint.json`, and all arrays (`confirmed`, `unclear`, `missing`, `questions`, `deliverables`) are strictly bounded in length to prevent resource exhaustion.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on create; `createdAt` is immutable and `updatedAt == request.time` on update.
7. **Path Hardening**: All single-document operations (`get`, `create`, `update`, `delete`) validate document IDs with `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
8. **Secure Queries**: `allow list` on `/briefs` enforces `resource.data.ownerId == request.auth.uid` directly in the rule.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Create**: Create `/briefs/b1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Create**: Create `/briefs/b1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Owner Spoofing**: Authenticated user `alice` creates `/briefs/b1` with `ownerId: "bob"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Create `/briefs/b1` with valid fields plus `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Invalid Document ID**: Create `/briefs/bad$id/..` or a 200-char ID -> `PERMISSION_DENIED`.
6. **Oversized Request Text**: Create `/briefs/b1` with `originalRequest` of 20,000 chars -> `PERMISSION_DENIED`.
7. **Unbounded Array Attack**: Create `/briefs/b1` with 100 items in `confirmed` -> `PERMISSION_DENIED`.
8. **Client-Forged Timestamp**: Create `/briefs/b1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Owner Tampering**: Update `/briefs/b1` changing `ownerId` from `alice` to `bob` -> `PERMISSION_DENIED`.
10. **Cross-User Read / Delete**: `bob` tries `get` or `delete` on `alice`'s `/briefs/b1` -> `PERMISSION_DENIED`.
11. **Blanket List Query**: `bob` runs an unscoped `list` on `/briefs` without `where('ownerId', '==', 'bob')` -> `PERMISSION_DENIED`.
12. **Value Poisoning on Update**: Update `/briefs/b1` setting `title: 12345` or `analysisMode: "fake"` -> `PERMISSION_DENIED`.
