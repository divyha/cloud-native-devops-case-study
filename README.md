# Cloud Native DevOps Case Study

This repository contains a complete DevOps case-study implementation for a CSV processing service. It includes a working web application, local Docker execution, Kubernetes manifests, a reusable Helm chart, Ansible-managed configuration, kOps cluster design, and S3 lifecycle infrastructure for Glacier transition.

## What is included

- Node.js web app to upload and parse SOH-style CSV files.
- Processed file history with S3 upload support and local fallback storage.
- Docker image and Docker Compose setup with Nginx in front of the app.
- Multi-stage Dockerfile with a distroless Node.js runtime image.
- Kubernetes deployment with Nginx and the app running in the same pod.
- Shared static files between containers using `emptyDir`, not NFS.
- Kubernetes Service, HPA, NetworkPolicy, probes, requests, and limits.
- Helm chart for reusable multi-environment deployment.
- Ansible role to render environment-specific Helm values.
- kOps cluster and mixed instance group configuration with spot and on-demand nodes.
- Cluster Autoscaler manifest using AWS ASG tag auto-discovery.
- Terraform S3 bucket with encryption, versioning, public access block, and Glacier lifecycle.
- Architecture and interview notes.
- Security notes and a lightweight threat model.

## Repository structure

```text
cloud-native-devops-case-study/
|-- .github/
|   |-- dependabot.yml              # Dependency update configuration
|   `-- workflows/
|       `-- ci.yml                  # CI pipeline for tests and Docker build
|-- ansible/
|   |-- group_vars/
|   |   `-- all.yml                 # Environment-level deployment variables
|   |-- inventory.ini               # Local Ansible inventory
|   |-- roles/
|   |   `-- csv_processor/          # Role to render Helm values
|   `-- site.yml                    # Main Ansible playbook
|-- src/
|   |-- parser.js                   # CSV parsing logic
|   |-- server.js                   # Node.js upload web application
|   |-- storage.js                  # Upload history, checksum, S3/local storage
|   `-- static/
|       `-- style.css               # Shared public static asset
|-- docker/
|   `-- nginx.conf                  # Local Nginx reverse proxy config
|-- docs/
|   |-- adr.md                      # Architecture decision records
|   |-- architecture.md             # Architecture diagram and flow
|   |-- assessment-checklist.md     # Case-study requirement coverage
|   |-- interview-notes.md          # Talking points for review/interview
|   |-- security.md                 # Security controls and hardening notes
|   `-- threat-model.md             # Lightweight threat model
|-- infra/
|   |-- helm/
|   |   `-- csv-processor/          # Reusable Helm chart
|   |-- kops/                       # kOps cluster, instance groups, autoscaler
|   `-- terraform/                  # S3, KMS, lifecycle, and IAM policy
|-- k8s/                            # Plain Kubernetes manifests for local kind test
|-- tests/                          # Node.js unit tests
|-- docker-compose.yml              # Local app + Nginx run path
|-- Dockerfile                      # Application container image
|-- Makefile                        # Common local commands
|-- package.json                    # Node.js scripts and dependencies
`-- README.md
```

## Local application run

```powershell
$env:APP_DATA_DIR="app-data"
npm start
```

Open `http://localhost:8000`, upload the provided `soh.csv`, and confirm parsed rows appear in the browser.

The app can run locally without installing packages when S3 is not enabled. Run `npm install` when you want live S3 uploads from a local Node process.

## Run tests

```powershell
npm test
```

## CI pipeline

GitHub Actions runs on push and pull requests:

- Node.js unit tests.
- Helm chart linting.
- Helm template rendering.
- Kubernetes manifest dry-run validation.
- Docker image build.
- Trivy container image scan for high and critical findings.

## Docker Compose run

```powershell
docker compose up --build
```

Open `http://localhost:8080`.

## Kubernetes local test with kind

Create a local kind cluster for this project:

```powershell
kind create cluster --name case-study --config infra/kind/config.yaml
```

Build, load, and deploy the image:

```powershell
docker build -t cloud-native-csv-processor:local .
kind load docker-image cloud-native-csv-processor:local --name case-study
helm upgrade --install csv-processor ./infra/helm/csv-processor `
  --namespace csv-processor --create-namespace `
  --set image.repository=cloud-native-csv-processor `
  --set image.tag=local `
  --set image.pullPolicy=IfNotPresent `
  --set service.type=NodePort `
  --set service.nodePort=30003
```

Open `http://localhost:30003`.

Clean up:

```powershell
helm uninstall csv-processor -n csv-processor
kind delete cluster --name case-study
```

## Helm deployment

After Helm is installed:

```powershell
helm upgrade --install csv-processor ./infra/helm/csv-processor --namespace csv-processor --create-namespace
```

To use an S3 bucket:

```powershell
helm upgrade --install csv-processor ./infra/helm/csv-processor `
  --namespace csv-processor --create-namespace `
  --set config.s3Bucket=<bucket-name>
```

## Ansible configuration

Ansible renders environment-specific Helm values:

```powershell
ansible-playbook -i ansible/inventory.ini ansible/site.yml
helm upgrade --install csv-processor ./infra/helm/csv-processor `
  --namespace csv-processor --create-namespace `
  -f rendered/csv-processor-values.yaml
```

## Infrastructure

- `infra/kops/cluster.yaml`: kOps cluster configuration.
- `infra/kops/instancegroups.yaml`: control-plane, on-demand, and mixed spot node groups.
- `infra/kops/cluster-autoscaler.yaml`: Cluster Autoscaler with ASG tag discovery.
- `infra/terraform`: S3 bucket, encryption, versioning, IAM write policy, and Glacier lifecycle.

## Architecture

This document describes the local demo path, Kubernetes deployment model, AWS infrastructure design, and the main security boundaries.

### High-level flow

```mermaid
flowchart LR
  Reviewer["Reviewer / User"] --> Endpoint["Service endpoint\nlocalhost, NodePort, or ingress"]
  Endpoint --> Nginx["Nginx sidecar\nstatic assets and reverse proxy"]
  Nginx --> App["Node.js CSV processor\nupload, parse, history"]
  App --> LocalFallback["Local fallback storage\nfor demo without AWS"]
  App --> S3["S3 bucket\nprocessed-csv prefix"]
  S3 --> Glacier["Lifecycle transition\nGlacier Instant Retrieval"]

  App --> Logs["Structured JSON logs\nrequest ID, rows, checksum"]
```

### Kubernetes workload view

```mermaid
flowchart TB
  subgraph Cluster["Kubernetes cluster"]
    Service["Service\nNodePort 30003 for local / port 80"] --> PodA["csv-processor pod"]

    subgraph PodA["Pod: app + Nginx"]
      Init["Init container\ncopies static files"] --> StaticVolume["emptyDir\nshared static files"]
      StaticVolume --> Nginx["Nginx container\nport 8080"]
      Nginx --> NodeApp["Node.js app container\nport 8000"]
      NodeApp --> DataVolume["emptyDir\napp writable data"]
      NodeApp --> TempVolume["emptyDir\n/tmp"]
      Nginx --> NginxCache["emptyDir\nNginx cache/run"]
    end

    HPA["HorizontalPodAutoscaler\nCPU target 70 percent"] --> PodA
    PDB["PodDisruptionBudget\nminAvailable 1"] --> PodA
    NP["NetworkPolicy\ndefault deny + controlled egress"] --> PodA
    SA["ServiceAccount\nIRSA / pod identity ready"] --> PodA
  end
```

### Infrastructure and deployment flow

```mermaid
flowchart LR
  subgraph Repo["Repository"]
    Src["src/\nNode.js application"]
    Dockerfile["Dockerfile"]
    K8s["k8s/\nplain manifests"]
    Helm["infra/helm/csv-processor\nreusable chart"]
    Ansible["ansible/\nrenders Helm values"]
    Kops["infra/kops\ncluster and instance groups"]
    Terraform["infra/terraform\nS3, KMS, IAM, lifecycle"]
  end

  Src --> Dockerfile
  Dockerfile --> Image["Container image"]
  Image --> Kind["Local kind test"]
  K8s --> Kind

  Ansible --> Values["rendered values file"]
  Values --> Helm
  Helm --> Kubernetes["Kubernetes deployment"]

  Kops --> AWSCluster["AWS Kubernetes cluster design\nprivate topology"]
  Terraform --> AWSStorage["S3 + KMS + Glacier lifecycle"]
  Kubernetes --> AWSStorage
```

### AWS production design

```mermaid
flowchart TB
  subgraph AWS["AWS account"]
    subgraph VPC["VPC"]
      Public["Public utility subnets\nload balancer / NAT"]
      Private["Private subnets\ncontrol plane and worker nodes"]
    end

    subgraph Nodes["kOps instance groups"]
      ControlPlane["Multi-AZ control plane"]
      OnDemand["On-demand node group\nbaseline capacity"]
      Spot["Mixed spot node group\ncost-optimized burst"]
    end

    CA["Cluster Autoscaler\nASG tag auto-discovery"] --> OnDemand
    CA --> Spot

    Workload["CSV processor workload"] --> IAM["Service account identity\nleast-privilege IAM"]
    IAM --> S3["S3 processed CSV bucket"]
    S3 --> KMS["KMS key\nrotation enabled"]
    S3 --> Lifecycle["Lifecycle policy\nGlacier Instant Retrieval"]
  end

  Public --> Private
  Private --> Nodes
```

### Security boundaries

```mermaid
flowchart LR
  Browser["Browser"] -->|HTTP local demo / HTTPS production| Edge["Service or ingress"]
  Edge -->|Port 8080| Nginx["Nginx sidecar"]
  Nginx -->|localhost:8000| App["Node.js app"]
  App -->|TLS 443| S3["S3"]

  UploadControls["Upload controls\nCSV only, size limit, safe filename"] --> App
  PodControls["Pod controls\nnon-root, read-only rootfs, dropped caps"] --> App
  NetworkControls["NetworkPolicy\ndefault deny, DNS + HTTPS egress"] --> App
  StorageControls["S3 controls\nKMS, TLS-only, public access block"] --> S3
```

### Request flow

1. The reviewer opens the service endpoint.
2. Nginx receives the request and serves static assets from the shared `emptyDir` volume.
3. Dynamic requests are proxied from Nginx to the Node.js app on `127.0.0.1:8000`.
4. The app validates the upload, parses non-empty CSV rows, displays the parsed result, calculates a checksum, and stores processing history.
5. If `S3_BUCKET` is configured, the file is uploaded to S3 under `processed-csv/`.
6. If S3 is not configured, the app uses local fallback storage so local demos still work.

### Scaling

- The application starts with one replica for a predictable local demo and scales horizontally through the Kubernetes HPA.
- The cluster scales node capacity through Cluster Autoscaler.
- kOps instance groups include on-demand baseline nodes and a mixed spot group for cost-optimized burst capacity.

### Storage choices

- `emptyDir` is used for shared static files between containers in the same pod.
- `emptyDir` is also used for explicit writable paths when containers use read-only root filesystems.
- S3 is used for durable processed file archival.
- S3 lifecycle transitions processed CSV objects to Glacier Instant Retrieval to reduce long-term storage cost.

The same content is also available in [docs/architecture.md](docs/architecture.md).

## Requirement coverage

See [docs/assessment-checklist.md](docs/assessment-checklist.md).

## Security

See [docs/security.md](docs/security.md) and [docs/threat-model.md](docs/threat-model.md).
