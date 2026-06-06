# Architecture

This document describes the local demo path, Kubernetes deployment model, AWS infrastructure design, and the main security boundaries.

## High-level flow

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

## Kubernetes workload view

```mermaid
flowchart TB
  subgraph Cluster["Kubernetes cluster"]
    Service["Service\nNodePort 30001 / port 80"] --> PodA["csv-processor pod"]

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

## Infrastructure and deployment flow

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

## AWS production design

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

## Security boundaries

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

## Request flow

1. The reviewer opens the service endpoint.
2. Nginx receives the request and serves static assets from the shared `emptyDir` volume.
3. Dynamic requests are proxied from Nginx to the Node.js app on `127.0.0.1:8000`.
4. The app validates the upload, parses non-empty CSV rows, displays the parsed result, calculates a checksum, and stores processing history.
5. If `S3_BUCKET` is configured, the file is uploaded to S3 under `processed-csv/`.
6. If S3 is not configured, the app uses local fallback storage so local demos still work.

## Scaling

- The application starts with one replica for a predictable local demo and scales horizontally through the Kubernetes HPA.
- The cluster scales node capacity through Cluster Autoscaler.
- kOps instance groups include on-demand baseline nodes and a mixed spot group for cost-optimized burst capacity.

## Storage choices

- `emptyDir` is used for shared static files between containers in the same pod.
- `emptyDir` is also used for explicit writable paths when containers use read-only root filesystems.
- S3 is used for durable processed file archival.
- S3 lifecycle transitions processed CSV objects to Glacier Instant Retrieval to reduce long-term storage cost.
