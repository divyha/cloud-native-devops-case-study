terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

locals {
  bucket_name = "${var.project}-${var.environment}-processed-csv"
}

resource "aws_s3_bucket" "processed_csv" {
  bucket              = local.bucket_name
  object_lock_enabled = var.enable_object_lock
}

resource "aws_kms_key" "processed_csv" {
  description             = "KMS key for processed CSV objects"
  deletion_window_in_days = 30
  enable_key_rotation     = true
}

resource "aws_kms_alias" "processed_csv" {
  name          = "alias/${var.project}-${var.environment}-processed-csv"
  target_key_id = aws_kms_key.processed_csv.key_id
}

resource "aws_s3_bucket_public_access_block" "processed_csv" {
  bucket                  = aws_s3_bucket.processed_csv.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "processed_csv" {
  bucket = aws_s3_bucket.processed_csv.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "processed_csv" {
  bucket = aws_s3_bucket.processed_csv.id

  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = aws_kms_key.processed_csv.arn
      sse_algorithm     = "aws:kms"
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_policy" "processed_csv" {
  bucket = aws_s3_bucket.processed_csv.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource = [
          aws_s3_bucket.processed_csv.arn,
          "${aws_s3_bucket.processed_csv.arn}/*"
        ]
        Condition = {
          Bool = {
            "aws:SecureTransport" = "false"
          }
        }
      },
      {
        Sid       = "DenyIncorrectEncryptionHeader"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.processed_csv.arn}/processed-csv/*"
        Condition = {
          StringNotEquals = {
            "s3:x-amz-server-side-encryption" = "aws:kms"
          }
        }
      },
      {
        Sid       = "DenyWrongKmsKey"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.processed_csv.arn}/processed-csv/*"
        Condition = {
          StringNotEquals = {
            "s3:x-amz-server-side-encryption-aws-kms-key-id" = aws_kms_key.processed_csv.arn
          }
        }
      }
    ]
  })
}

resource "aws_s3_bucket_lifecycle_configuration" "processed_csv" {
  bucket = aws_s3_bucket.processed_csv.id

  rule {
    id     = "transition-processed-csv-to-glacier"
    status = "Enabled"

    filter {
      prefix = "processed-csv/"
    }

    transition {
      days          = var.glacier_transition_days
      storage_class = "GLACIER_IR"
    }

    noncurrent_version_transition {
      noncurrent_days = var.glacier_transition_days
      storage_class   = "GLACIER_IR"
    }
  }
}

resource "aws_iam_policy" "csv_processor_s3_write" {
  name        = "${var.project}-${var.environment}-s3-write"
  description = "Least-privilege policy for uploading processed CSV files."

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:PutObject",
          "s3:AbortMultipartUpload"
        ]
        Resource = "${aws_s3_bucket.processed_csv.arn}/processed-csv/*"
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Encrypt",
          "kms:GenerateDataKey"
        ]
        Resource = aws_kms_key.processed_csv.arn
      }
    ]
  })
}
