{{- define "csv-processor.name" -}}
csv-processor
{{- end -}}

{{- define "csv-processor.fullname" -}}
{{ include "csv-processor.name" . }}
{{- end -}}

{{- define "csv-processor.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "csv-processor.fullname" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{- define "csv-processor.labels" -}}
app.kubernetes.io/name: {{ include "csv-processor.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version | replace "+" "_" }}
{{- end -}}
