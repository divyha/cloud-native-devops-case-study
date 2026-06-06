output "bucket_name" {
  value = aws_s3_bucket.processed_csv.bucket
}

output "csv_processor_s3_policy_arn" {
  value = aws_iam_policy.csv_processor_s3_write.arn
}

output "kms_key_arn" {
  value = aws_kms_key.processed_csv.arn
}
