# Assessment Checklist

This checklist maps the case-study requirements to the files in this repository.

| Requirement | Status | Implementation |
| --- | --- | --- |
| kOps cluster creation config | Complete | `infra/kops/cluster.yaml` |
| Multiple instance groups | Complete | `infra/kops/instancegroups.yaml` includes control-plane, on-demand, and spot groups |
| Mixed instance group | Complete | `nodes-spot-mixed` uses `mixedInstancesPolicy` |
| Spot and on-demand lifecycle | Complete | `nodes-on-demand` and `nodes-spot-mixed` instance groups |
| Cluster Autoscaler for instance groups | Complete | `infra/kops/cluster-autoscaler.yaml` with ASG tag auto-discovery |
| Deployment with Nginx and web app in same pod | Complete | `k8s/deployment.yaml` and Helm deployment template |
| Shared public files without NFS | Complete | `emptyDir` shared static volume between app and Nginx |
| Service object to expose app | Complete | `k8s/service.yaml` and Helm service template |
| Deployment autoscaling | Complete | `k8s/hpa.yaml` and Helm HPA template |
| Basic Ansible configuration management | Complete | `ansible/site.yml`, `group_vars/all.yml`, and role template |
| Helm reusable Kubernetes objects | Complete | `infra/helm/csv-processor` chart |
| Basic web app in Node.js | Complete | `src/server.js` |
| CSV upload interface | Complete | Upload form rendered by the Node.js app |
| Parse/process attached CSV format | Complete | `src/parser.js`, covered by `tests/parser.test.js` |
| Show processed CSV content in browser | Complete | Upload result page in `src/server.js` |
| Show previously processed files | Complete | History storage in `src/storage.js` and `/files` endpoint |
| Upload processed file to S3 | Complete | `uploadToS3OrLocal` in `src/storage.js` |
| S3 Glacier transition config | Complete | `infra/terraform/main.tf` lifecycle rule |
| Documentation | Complete | `README.md`, `docs/architecture.md`, `docs/interview-notes.md`, `docs/security.md` |
| Architecture diagram | Complete | Mermaid diagram in `docs/architecture.md` |

## Additional production-readiness items

- Dockerfile and Docker Compose local run path.
- Plain Kubernetes manifests for local `kind` testing.
- Security hardening: non-root containers, read-only root filesystems, dropped capabilities, NetworkPolicy, PodDisruptionBudget.
- S3 SSE-KMS encryption, KMS rotation, TLS-only bucket policy, and least-privilege IAM policy.
- Dependabot and GitHub Actions CI.
