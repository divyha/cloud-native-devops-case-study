# Architecture Decisions

## Node.js for the web app

Node.js keeps the CSV processor small and familiar while still supporting upload handling, health checks, and testable parsing logic.

## Distroless instead of scratch for the runtime image

The final Docker image uses a distroless Node.js runtime. A true `scratch` image is not practical for a Node.js service because Node requires a runtime binary and supporting files. Distroless keeps the same security intent by removing the shell, package manager, and unnecessary OS tools while still supporting the Node process.

## Helm for Kubernetes reuse

The raw Kubernetes manifests are useful for quick local testing, while Helm provides reusable environment-specific rendering for real deployments.

## `emptyDir` for shared static files

The Nginx and app containers only need to share public static assets inside the same pod. `emptyDir` satisfies the non-NFS requirement without introducing unnecessary external storage.

## S3 for durable file archival

Processed CSV files should outlive pods and local nodes. S3 provides durable object storage, and lifecycle rules transition old objects to Glacier Instant Retrieval for cost control.

## Mixed instance groups in kOps

The cluster uses on-demand nodes for baseline reliability and mixed spot nodes for cost-efficient burst capacity. Cluster Autoscaler discovers all node groups through AWS tags.
