variable "project" {
  description = "Project prefix used for resource naming."
  type        = string
  default     = "csv-processor"
}

variable "environment" {
  description = "Deployment environment name."
  type        = string
  default     = "dev"
}

variable "aws_region" {
  description = "AWS region for S3 resources."
  type        = string
  default     = "us-east-1"
}

variable "glacier_transition_days" {
  description = "Number of days before processed CSV files transition to Glacier Instant Retrieval."
  type        = number
  default     = 30
}

variable "enable_object_lock" {
  description = "Enable S3 object lock for compliance-oriented deployments."
  type        = bool
  default     = false
}
