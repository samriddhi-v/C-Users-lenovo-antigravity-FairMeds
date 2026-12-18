# FairMeds Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Pharmacy Ownership**: Every `/pharmacies/{pharmacyId}` document and all its subcollections (`staff`, `medicines`, `batches`, `stockLogs`, `invoices`, `rescueCases`, `supplierOrders`, `poolRequests`) belong strictly to the verified `ownerId` (`pharmacyId == request.auth.uid`), enforced via the Master Gate `get()` on the parent pharmacy document.
2. **Private Demand Privacy**: Individual pharmacy `poolRequests` remain strictly isolated in `/pharmacies/{pharmacyId}/poolRequests/{requestId}` so competing pharmacies cannot inspect another pharmacy's private demand before the 5-pharmacy aggregation threshold.
3. **Immutable Audit Logs**: `stockLogs` cannot be modified or deleted after creation, preserving an honest stock movement trail.
4. **PII Isolation**: `publicAvailability` and `suppliers` contain zero personal owner email addresses or private financial cost prices; private pharmacy settings (`gstin`, `drugLicenceNo`, `phone`, `address`) reside strictly inside `/pharmacies/{pharmacyId}`.
5. **Temporal & Identity Integrity**: All `createdAt` / `updatedAt` timestamps must equal `request.time`, and `ownerId` is immutable after creation.
6. **Terminal State Locking**: Resolved `rescueCases` (`status == 'resolved'`), approved `invoices` (`status == 'approved'`), and delivered/disputed terminal `poolRequests` (`status == 'delivered'`) lock against further state tampering by non-admins.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read of `/pharmacies/pharm_1` -> `PERMISSION_DENIED`
2. Cross-tenant write to `/pharmacies/victim_uid/medicines/med_1` by attacker UID -> `PERMISSION_DENIED`
3. Shadow update injecting `isVerified: true` into `/pharmacies/user_uid/invoices/inv_1` -> `PERMISSION_DENIED`
4. Forged `ownerId` on create (`/pharmacies/user_uid` with `ownerId: "someone_else"`) -> `PERMISSION_DENIED`
5. Oversized string ID injection (200 chars) on `/pharmacies/user_uid/batches/<longId>` -> `PERMISSION_DENIED`
6. Spoofed timestamp (`createdAt: "2020-01-01T00:00:00Z"`) instead of `request.time` -> `PERMISSION_DENIED`
7. Modifying an immutable `stockLogs` record -> `PERMISSION_DENIED`
8. Unverified email user attempting to create a pharmacy -> `PERMISSION_DENIED`
9. Updating a `resolved` rescue case back to `open` -> `PERMISSION_DENIED`
10. Blanket `list` query on `/pharmacies` or `/pharmacies/other/poolRequests` -> `PERMISSION_DENIED`
11. Poisoning `suppliers/{id}` array field `specialties` with > 8 elements -> `PERMISSION_DENIED`
12. Email spoofing admin escalation (`email == adminEmail`, `email_verified == false`) -> `PERMISSION_DENIED`
