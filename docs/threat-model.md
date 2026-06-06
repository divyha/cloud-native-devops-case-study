# Threat Model

## Scope

The service accepts CSV uploads, renders parsed content in the browser, stores processing history, and uploads processed files to S3.

## Key risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Oversized uploads consume memory | Upload size limit through `MAX_UPLOAD_BYTES` |
| Path traversal through filenames | Filename normalization before storage |
| Cross-site scripting through CSV content | HTML escaping before rendering parsed values |
| Brute force or accidental request storms | Per-IP rate limiting |
| Static AWS keys leaked from pods | Service account based AWS identity model |
| Public or unencrypted S3 objects | Public access block, TLS-only bucket policy, SSE-KMS enforcement |
| Container breakout impact | Non-root containers, dropped capabilities, read-only root filesystem |
| Lateral movement from compromised pod | NetworkPolicy default deny with constrained egress |
| Voluntary disruption takes app offline | Multiple replicas and PodDisruptionBudget |

## Trust boundaries

- User browser to Nginx service.
- Nginx sidecar to Node.js app over localhost inside the pod.
- App pod to S3 over HTTPS.
- Kubernetes workload identity to AWS IAM.

## Assumptions

- The CSV payload is not considered highly sensitive in the local demo.
- Production deployments should use private subnets, TLS ingress, centralized logs, and pod identity.
- S3 is the durable storage layer; local file history is suitable only for the assessment demo.
