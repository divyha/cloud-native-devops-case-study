# Security Notes

## Application controls

- Uploads are limited to 5 MiB by default through `MAX_UPLOAD_BYTES`.
- The upload handler accepts CSV filenames and common CSV content types only.
- Uploaded filenames are normalized before writing to disk.
- Output rendered in the browser is HTML-escaped.
- Each processed file receives a SHA-256 checksum.
- Basic per-IP rate limiting is enabled through `RATE_LIMIT_MAX_REQUESTS` and `RATE_LIMIT_WINDOW_MS`.
- Responses include security headers:
  - `Content-Security-Policy`
  - `X-Content-Type-Options`
  - `X-Frame-Options`
  - `Referrer-Policy`
- Application logs are structured JSON and include request IDs for traceability.

## Kubernetes controls

- The Dockerfile uses a multi-stage build with a distroless Node.js runtime image.
- Pods run as non-root users.
- Containers drop Linux capabilities and disable privilege escalation.
- Root filesystems are read-only.
- Writable paths use explicit `emptyDir` volumes.
- A service account is defined so production deployments can use IRSA or equivalent pod identity.
- NetworkPolicy applies default deny and allows only required ingress, DNS, and HTTPS egress.
- A PodDisruptionBudget keeps at least one replica available during voluntary disruption.
- Readiness and liveness probes are configured.
- CPU and memory requests/limits are set for both containers.

## AWS controls

- S3 public access is blocked.
- S3 versioning is enabled.
- S3 objects are encrypted with SSE-KMS.
- KMS key rotation is enabled.
- Bucket policy denies insecure transport.
- Bucket policy denies uploads that do not use the expected KMS key.
- Lifecycle rules transition processed CSV files to Glacier Instant Retrieval.
- IAM policy grants only the S3 and KMS actions needed by the application.

## Production identity model

The preferred production approach is pod identity, such as IRSA on EKS. Static AWS access keys should not be stored in Kubernetes Secrets. The Helm chart supports service account annotations so the app can assume a scoped IAM role.

Example values:

```yaml
serviceAccount:
  annotations:
    eks.amazonaws.com/role-arn: arn:aws:iam::<account-id>:role/csv-processor-s3-writer
```

## Remaining production improvements

- Add malware scanning for uploaded files if files come from untrusted users.
- Store processing history in a database instead of local pod storage.
- Add OpenTelemetry traces and Prometheus application metrics.
- Use private ingress with AWS WAF and ACM-managed TLS.
- Add image scanning, SBOM generation, and image signing in CI.
