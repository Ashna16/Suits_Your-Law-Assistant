# Retention Policy Matrix — Governance

## Overview

Every governed artifact in Sentinel must have an explicit retention policy before it can be stored. The retention matrix defines how long each artifact class is kept, how it is deleted, and whether it supports legal holds, exports, and audit trails.

## Retention Classes

| Artifact Class | Owner | Retention | Deletion Mode | Export | Legal Hold | Audit |
|---|---|---|---|---|---|---|
| `case_record` | case-management | 7 years | soft_delete | Yes | Yes | Yes |
| `redaction_map` | privacy-gateway | 1 year | hard_delete | No | Yes | Yes |
| `provider_payload_audit` | privacy-gateway | 90 days | archive_then_delete | No | Yes | Yes |
| `verdict_audit_log` | audit-service | 7 years | archive_then_delete | Yes | Yes | Yes |
| `source_snapshot` | source-verification | 5 years | archive_then_delete | Yes | No | Yes |
| `review_decision` | review-workflow | 7 years | soft_delete | Yes | Yes | Yes |
| `operational_telemetry` | observability | 30 days | hard_delete | No | No | No |

## Deletion Modes

- **hard_delete**: Permanently removed from all storage.
- **soft_delete**: Marked as deleted but recoverable within a grace period.
- **archive_then_delete**: Moved to cold storage, then permanently deleted after the archive retention period.

## Legal Hold Behavior

When a legal hold is active on an artifact, the retention timer is paused. The artifact cannot be deleted or expired until the legal hold is released. This applies to redaction maps — even if a map's `expiresAt` has passed, it must be retained while a legal hold is active.

## GDPR Support

The retention matrix supports future GDPR workflows:
- **Access**: Export-eligible artifacts can be included in data access requests.
- **Correction**: Case records support soft-delete + re-creation for corrections.
- **Deletion**: All classes have a defined deletion mode for erasure requests.
- **Portability**: Export-eligible artifacts can be packaged for data portability.

## Adding New Artifact Classes

Any new artifact class must be added to `config/retention-policies.json` with all required fields before the artifact can be stored. The `findMissingRetentionClasses` helper will detect missing entries.
